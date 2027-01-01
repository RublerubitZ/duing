package com.duing.domain.notice.broadcast.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.notice.broadcast.entity.NoticeBroadcast;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastRepository;
import com.duing.domain.notice.entity.Notice;
import com.duing.domain.notice.entity.NoticeCategory;
import com.duing.domain.notice.entity.NoticeClubScopeRole;
import com.duing.domain.notice.entity.NoticeContentFormat;
import com.duing.domain.notice.entity.NoticeVisibility;
import com.duing.domain.notice.exception.NoticeException;
import com.duing.domain.notice.repository.NoticeRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import jakarta.persistence.EntityManager;
import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@Transactional
class NoticeBroadcasterTest extends IntegrationTestBase {

    @Autowired NoticeBroadcaster broadcaster;
    @Autowired NoticeRepository noticeRepository;
    @Autowired NoticeBroadcastRepository broadcastRepository;
    @Autowired NotificationRepository notificationRepository;
    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @Test
    @DisplayName("PUBLIC + notifyOnPublish=true 발행 시 notice_broadcast 1건이 생성된다")
    void publicNotifyOnCreatesBroadcast() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Notice notice = persistNotice(authorId, NoticeVisibility.PUBLIC, true);

        broadcaster.publish(notice, List.of());

        assertThat(broadcastRepository.findAll())
                .extracting(NoticeBroadcast::getNoticeId)
                .contains(notice.getId());
        assertThat(notificationRepository.findAll())
                .extracting(Notification::getType)
                .doesNotContain(NotificationType.NOTICE_TARGETED);
    }

    @Test
    @DisplayName("PUBLIC + notifyOnPublish=false 발행 시 broadcast 도 notification 도 생성되지 않는다")
    void publicNotifyOffSilent() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Notice notice = persistNotice(authorId, NoticeVisibility.PUBLIC, false);

        broadcaster.publish(notice, List.of());

        assertThat(broadcastRepository.findAll())
                .extracting(NoticeBroadcast::getNoticeId)
                .doesNotContain(notice.getId());
    }

    @Test
    @DisplayName("OFFICERS_ALL 발행 시 모든 LEADER/OFFICER 사용자에게 notification 이 fan-out 된다")
    void officersAllFansOut() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club club = saveClub();
        User leader = saveUser(UserRole.STUDENT);
        User officer = saveUser(UserRole.STUDENT);
        User regularMember = saveUser(UserRole.STUDENT);
        clubMemberRepository.save(ClubMember.of(club, leader, ClubMemberRole.LEADER));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        clubMemberRepository.save(ClubMember.of(club, regularMember, ClubMemberRole.MEMBER));

        Notice notice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);
        broadcaster.publish(notice, List.of());

        List<Long> targetedUserIds = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.NOTICE_TARGETED)
                .map(Notification::getUserId)
                .toList();
        assertThat(targetedUserIds).contains(leader.getId(), officer.getId());
        assertThat(targetedUserIds).doesNotContain(regularMember.getId());
    }

    @Test
    @DisplayName("승인 대기·운영 중단 동아리 소속 운영진은 OFFICERS_ALL 알림을 받지 않는다")
    void nonActiveClubOfficersAreExcludedFromFanout() {
        // 정책(2026-08-18): 알림 수신 자격은 조회 가시성과 같은 스코프다 — 비 ACTIVE 동아리
        // 소속자는 공지를 열람할 수 없으므로 알림도 도달하지 않아야 한다.
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club activeClub = saveClubWithStatus(ClubStatus.ACTIVE);
        Club pendingClub = saveClubWithStatus(ClubStatus.PENDING_APPROVAL);
        Club inactiveClub = saveClubWithStatus(ClubStatus.INACTIVE);
        User activeLeader = saveUser(UserRole.STUDENT);
        User pendingLeader = saveUser(UserRole.STUDENT);
        User inactiveOfficer = saveUser(UserRole.STUDENT);
        clubMemberRepository.save(ClubMember.of(activeClub, activeLeader, ClubMemberRole.LEADER));
        clubMemberRepository.save(ClubMember.of(pendingClub, pendingLeader, ClubMemberRole.LEADER));
        clubMemberRepository.save(ClubMember.of(inactiveClub, inactiveOfficer, ClubMemberRole.OFFICER));

        Notice notice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);
        broadcaster.publish(notice, List.of());

        List<Long> targetedUserIds = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.NOTICE_TARGETED)
                .map(Notification::getUserId)
                .toList();
        assertThat(targetedUserIds).contains(activeLeader.getId());
        assertThat(targetedUserIds).doesNotContain(pendingLeader.getId(), inactiveOfficer.getId());
    }

    @Test
    @DisplayName("대상 동아리 지정(CLUB_SCOPED) 알림도 그 동아리가 비 ACTIVE 면 회원에게 도달하지 않는다")
    void nonActiveTargetClubMembersAreExcludedFromFanout() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club inactiveClub = saveClubWithStatus(ClubStatus.INACTIVE);
        User memberOfInactive = saveUser(UserRole.STUDENT);
        clubMemberRepository.save(ClubMember.of(inactiveClub, memberOfInactive, ClubMemberRole.MEMBER));

        Notice notice = persistClubNotice(authorId, "공지", "요약");
        broadcaster.publish(notice, List.of(inactiveClub.getId()));

        List<Long> targetedUserIds = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.NOTICE_TARGETED)
                .map(Notification::getUserId)
                .toList();
        assertThat(targetedUserIds).doesNotContain(memberOfInactive.getId());
    }

    @Test
    @DisplayName("수신자 수가 2000명을 초과하면 RecipientLimitExceededException 이 발생하고 트랜잭션이 롤백된다")
    void exceedRecipientLimitRollsBack() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club club = saveClub();
        for (int i = 0; i < 2001; i++) {
            User user = saveUser(UserRole.STUDENT);
            clubMemberRepository.save(ClubMember.of(club, user, ClubMemberRole.OFFICER));
        }
        Notice notice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);

        long beforeCount = notificationRepository.count();

        assertThatThrownBy(() -> broadcaster.publish(notice, List.of()))
                .isInstanceOf(NoticeException.RecipientLimitExceededException.class);

        long afterCount = notificationRepository.count();
        assertThat(afterCount).isEqualTo(beforeCount);
    }

    @Test
    @DisplayName("수신자가 상한인 2000명이면 모두에게 하나씩 저장된다")
    void deliversToEveryRecipientAtTheLimit() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club club = saveClub();
        jdbcTemplate.update("""
                WITH officer AS (
                    INSERT INTO users (student_id, name, password_hash, role, grade, college, major, phone, terms_agreed_at)
                    SELECT 'limit' || n, '임원' || n, 'h', 'STUDENT', 'FRESHMAN', 'IT_ENGINEERING', '미설정', '010-0000-0000', NOW()
                    FROM generate_series(1, 2000) n
                    RETURNING id)
                INSERT INTO club_member (club_id, user_id, role) SELECT ?, id, 'OFFICER' FROM officer
                """, club.getId());
        Notice notice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);

        broadcaster.publish(notice, List.of());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(DISTINCT user_id) FROM notification WHERE dedup_key = ?",
                Long.class, "notice:" + notice.getId())).isEqualTo(2000);
    }

    @Test
    @DisplayName("받을 부원이 없는 동아리 공지는 알림 없이 발행된다")
    void publishesWithoutNotificationWhenNobodyReceives() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Notice notice = persistClubNotice(authorId, "공지", "요약");

        broadcaster.publish(notice, List.of(saveClub().getId()));

        assertThat(notificationRepository.count()).isZero();
    }

    @Test
    @DisplayName("공지 알림은 한 건씩 저장한 알림과 종류·제목·본문·링크·payload·중복 키·읽음 상태가 같고 만든 시각도 같은 시계를 쓴다")
    void targetedNotificationEqualsSingleRow() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club club = saveClub();
        Long memberId = saveUser(UserRole.STUDENT).getId();
        clubMemberRepository.save(ClubMember.of(club, userRepository.getReferenceById(memberId), ClubMemberRole.MEMBER));
        Long singleRowUserId = saveUser(UserRole.STUDENT).getId();
        Notice notice = persistClubNotice(authorId, "\"제목\" 'x' \\ ? :title <b> 🎉", "본".repeat(300));
        notificationRepository.saveAndFlush(Notification.create(singleRowUserId, NotificationType.NOTICE_TARGETED,
                notice.getTitle(), notice.getSummary(), "/notices/" + notice.getId(),
                Map.of("noticeId", notice.getId(), "visibility", "CLUB_SCOPED"), "notice:" + notice.getId()));

        broadcaster.publish(notice, List.of(club.getId()));

        assertThat(storedNotification(memberId)).isEqualTo(storedNotification(singleRowUserId));
        assertThat(jdbcTemplate.queryForObject("SELECT created_at FROM notification WHERE user_id = ?",
                LocalDateTime.class, memberId)).isCloseTo(LocalDateTime.now(), within(1, ChronoUnit.MINUTES));
    }

    @Test
    @DisplayName("회수는 그 공지의 개인 알림만 지우고 다른 공지·다른 종류·키 앞부분만 같은 알림은 남긴다")
    void retractRemovesOnlyThatNoticesTargetedNotifications() {
        Long authorId = saveUser(UserRole.ADMIN).getId();
        Club club = saveClub();
        User officer = saveUser(UserRole.STUDENT);
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        Notice retractedNotice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);
        Notice keptNotice = persistNotice(authorId, NoticeVisibility.OFFICERS_ALL, true);
        broadcaster.publish(retractedNotice, List.of());
        broadcaster.publish(keptNotice, List.of());
        String retractedKey = "notice:" + retractedNotice.getId();
        // 테스트마다 RESTART IDENTITY 로 공지 id 가 1·2 라, 앞부분만 같은 키(notice:10)를 따로 둬야 LIKE 비교로의 회귀가 잡힌다.
        notificationRepository.save(Notification.create(saveUser(UserRole.STUDENT).getId(),
                NotificationType.RECRUITMENT_OPENED, "다른 종류", "본문", null, null, retractedKey));
        notificationRepository.save(Notification.create(saveUser(UserRole.STUDENT).getId(),
                NotificationType.NOTICE_TARGETED, "앞부분만 같은 키", "본문", null, null, retractedKey + "0"));
        // 운영 경로(요청마다 새 영속성 컨텍스트)와 같게 — 남은 알림 엔티티가 회수 뒤 자동 flush 로 지워진 행을 UPDATE 하지 않게 한다.
        entityManager.flush();
        entityManager.clear();

        broadcaster.retract(retractedNotice.getId());

        assertThat(countNotifications(NotificationType.NOTICE_TARGETED, retractedKey)).isZero();
        assertThat(countNotifications(NotificationType.NOTICE_TARGETED, "notice:" + keptNotice.getId())).isEqualTo(1);
        assertThat(countNotifications(NotificationType.RECRUITMENT_OPENED, retractedKey)).isEqualTo(1);
        assertThat(countNotifications(NotificationType.NOTICE_TARGETED, retractedKey + "0")).isEqualTo(1);
    }

    // ---- fixture helpers ----

    private User saveUser(UserRole role) {
        long seq = sequence.incrementAndGet();
        return userRepository.save(User.create(
                "20" + seq, "테스터" + seq,
                "hashed", role, Grade.FRESHMAN, College.IT_ENGINEERING,
                "미설정", "010-0000-0000", LocalDateTime.now()));
    }

    private Club saveClub() {
        return saveClubWithStatus(ClubStatus.ACTIVE);
    }

    private Club saveClubWithStatus(ClubStatus status) {
        long seq = sequence.incrementAndGet();
        Club club = Club.create("동아리" + seq, ClubCategory.ACADEMIC, "분과", "설명", null);
        try {
            Field statusField = Club.class.getDeclaredField("status");
            statusField.setAccessible(true);
            statusField.set(club, status);
        } catch (ReflectiveOperationException reflectionFailure) {
            throw new IllegalStateException(reflectionFailure);
        }
        return clubRepository.save(club);
    }

    private Notice persistNotice(Long authorId, NoticeVisibility visibility, boolean notifyOnPublish) {
        return noticeRepository.save(Notice.create(
                "공지", "요약", "본문", "https://example.com/cover.png", null,
                NoticeCategory.GENERAL, List.of(),
                visibility, null, false, null, notifyOnPublish,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
    }

    private Notice persistClubNotice(Long authorId, String title, String summary) {
        return noticeRepository.save(Notice.create(
                title, summary, "본문", "https://example.com/cover.png", null,
                NoticeCategory.GENERAL, List.of(),
                NoticeVisibility.CLUB_SCOPED, NoticeClubScopeRole.ALL_MEMBERS, false, null, true,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
    }

    private Map<String, Object> storedNotification(Long userId) {
        return jdbcTemplate.queryForMap("SELECT type, title, body, link_url, payload::text AS payload, dedup_key, read_at"
                + " FROM notification WHERE user_id = ?", userId);
    }

    private long countNotifications(NotificationType type, String dedupKey) {
        // findAll 은 DB 조회라 일괄 삭제로 사라진 행은 돌아오지 않는다 — 회수 전에 컨텍스트를 비워 두었으므로 자동 flush 도 없다.
        return notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == type && notification.getDedupKey().equals(dedupKey))
                .count();
    }
}
