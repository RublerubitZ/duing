package com.duing.domain.club.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import com.duing.global.file.repository.UploadedObjectRepository;
import com.duing.global.monitoring.event.ClubClosedEvent;
import java.lang.reflect.Field;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

/** 등록 신청 취소 전용 진입점(스펙 §7-3). 테스트 스레드에서 서비스를 불러 발행 이벤트까지 본다(ApplicationEvents 는 스레드 로컬). */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@RecordApplicationEvents
class ClubRegistrationCancelClosureTest extends IntegrationTestBase {

    private static final String STUB_PREFIX = "/files/stub/";

    @Autowired ClubClosureService clubClosureService;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationEvents applicationEvents;

    @Test
    @DisplayName("승인 대기 동아리의 등록 신청을 취소하면 동아리·회원 행이 지워지고 로고가 해제되며 감사 행위자는 신청자다")
    void cancelRegistrationClosesPendingClub() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        String logoKey = seedActiveLogo(requester.getId());
        Club club = saveClubWithLeader(ClubStatus.PENDING_APPROVAL, STUB_PREFIX + logoKey, requester);

        clubClosureService.cancelRegistration(club.getId(), requester.getId());

        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, club.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE club_id = ? AND deleted_at IS NULL",
                Integer.class, club.getId())).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member_history WHERE club_id = ? AND event_type = 'REMOVED'",
                Integer.class, club.getId())).isEqualTo(1);
        Map<String, Object> audit = jdbcTemplate.queryForMap(
                "SELECT actor_user_id, reason FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                club.getId());
        assertThat(audit.get("actor_user_id")).isEqualTo(requester.getId());
        assertThat(audit.get("reason")).isEqualTo("등록 신청 취소");
        assertThat(uploadedObjectRepository.findByStorageKey(logoKey).orElseThrow().getStatus())
                .isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(applicationEvents.stream(ClubClosedEvent.class))
                .as("학생 취소는 Slack 폐쇄 알림을 보내지 않는다").isEmpty();
    }

    @Test
    @DisplayName("반려된 동아리의 등록 신청도 취소할 수 있다")
    void cancelRegistrationClosesRejectedClub() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClubWithLeader(ClubStatus.REJECTED, null, requester);

        clubClosureService.cancelRegistration(club.getId(), requester.getId());

        assertThat(clubRepository.findById(club.getId())).isEmpty();
    }

    @Test
    @DisplayName("승인된 동아리는 등록 신청 취소로 닫히지 않는다")
    void activeClubIsNotCancelled() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClubWithLeader(ClubStatus.ACTIVE, null, requester);

        assertThatThrownBy(() -> clubClosureService.cancelRegistration(club.getId(), requester.getId()))
                .isInstanceOf(IllegalStateException.class);
        assertThat(clubRepository.findById(club.getId())).isPresent();
    }

    @Test
    @DisplayName("운영 중단된 동아리도 승인된 동아리처럼 등록 신청 취소로 닫히지 않는다")
    void inactiveClubIsNotCancelled() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClubWithLeader(ClubStatus.INACTIVE, null, requester);

        assertThatThrownBy(() -> clubClosureService.cancelRegistration(club.getId(), requester.getId()))
                .isInstanceOf(IllegalStateException.class);
        assertThat(clubRepository.findById(club.getId())).isPresent();
    }

    @Test
    @DisplayName("이미 취소돼 지워진 동아리를 다시 취소하면 동아리를 찾지 못한다")
    void cancelledClubCannotBeCancelledAgain() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClubWithLeader(ClubStatus.PENDING_APPROVAL, null, requester);
        clubClosureService.cancelRegistration(club.getId(), requester.getId());

        assertThatThrownBy(() -> clubClosureService.cancelRegistration(club.getId(), requester.getId()))
                .isInstanceOf(ClubException.ClubNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, club.getId())).isEqualTo(1);
    }

    @Test
    @DisplayName("총동연 폐쇄는 여전히 승인 대기 동아리를 닫지 못하고, Slack 폐쇄 알림은 총동연 폐쇄에서만 나간다")
    void adminCloseStillRejectsPendingClub() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        Club pending = saveClubWithLeader(ClubStatus.PENDING_APPROVAL, null, userRepository.save(UserFixture.unique()));

        assertThatThrownBy(() -> clubClosureService.close(new CloseClubCommand(pending.getId(), admin.getId(), "정리")))
                .isInstanceOf(ClubException.ClubNotClosableException.class);

        Club rejected = saveClubWithLeader(ClubStatus.REJECTED, null, userRepository.save(UserFixture.unique()));
        clubClosureService.close(new CloseClubCommand(rejected.getId(), admin.getId(), "정리"));

        assertThat(applicationEvents.stream(ClubClosedEvent.class)).hasSize(1);
    }

    private String seedActiveLogo(Long uploaderId) {
        String storageKey = FilePurpose.LOGO.directory() + "/" + UUID.randomUUID() + ".png";
        UploadedObject uploadedObject = UploadedObject.pending(storageKey, FilePurpose.LOGO, uploaderId, Instant.now());
        uploadedObject.activate(Instant.now());
        uploadedObjectRepository.save(uploadedObject);
        return storageKey;
    }

    private Club saveClubWithLeader(ClubStatus status, String logoUrl, User leader) throws Exception {
        Club club = Club.create("취소대상동아리-" + UUID.randomUUID().toString().substring(0, 8),
                ClubCategory.ACADEMIC, "학술", "설명", logoUrl);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, status);
        Club saved = clubRepository.save(club);
        clubMemberRepository.save(ClubMember.asLeader(saved, leader));
        return saved;
    }
}
