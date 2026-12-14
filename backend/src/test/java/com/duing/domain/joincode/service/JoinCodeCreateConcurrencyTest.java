package com.duing.domain.joincode.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.entity.ClubAuditEventType;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.joincode.entity.ClubJoinCode;
import com.duing.domain.joincode.exception.JoinCodeException;
import com.duing.domain.joincode.repository.ClubJoinCodeRepository;
import com.duing.domain.joincode.service.dto.command.CreateJoinCodeCommand;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.exception.RecruitmentException;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.recruitment.service.RecruitmentService;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.lang.reflect.Field;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class JoinCodeCreateConcurrencyTest extends IntegrationTestBase {

    @Autowired JoinCodeService joinCodeService;
    @Autowired RecruitmentService recruitmentService;
    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ClubJoinCodeRepository clubJoinCodeRepository;
    @Autowired ClubAuditEventRepository clubAuditEventRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    /** closed_at·revoked_at 은 프로덕션과 같은 seoulClock 으로 만든다 — 시스템 존(UTC CI)으로 찍으면 KST 로 해석돼 −9h 가 된다. */
    @Autowired Clock clock;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @Test
    @DisplayName("두 운영진이 같은 모집에 동시에 코드를 생성해도 활성 코드는 정확히 1개만 남는다")
    void concurrentCreateLeavesSingleActiveCode() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        User officer = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        Recruitment recruitment = saveExternalRecruitment(club);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<Throwable> leaderTask = () -> tryCreate(club.getId(), recruitment.getId(), leader.getId());
        Callable<Throwable> officerTask = () -> tryCreate(club.getId(), recruitment.getId(), officer.getId());

        List<Future<Throwable>> outcomes = pool.invokeAll(List.of(leaderTask, officerTask));
        pool.shutdown();
        assertThat(pool.awaitTermination(15, TimeUnit.SECONDS))
                .as("동시 생성 테스트가 시간 내에 완료").isTrue();

        List<Throwable> failures = outcomes.stream().map(this::quietGet).filter(java.util.Objects::nonNull).toList();

        // 핵심 contract 1: 최소 한쪽은 성공한다(둘 다 거부되면 운영진이 코드를 못 만든다).
        assertThat(failures).as("두 요청이 모두 실패해서는 안 된다").hasSizeLessThan(2);
        // 핵심 contract 2: 실패한다면 재시도 가능한 409 로만 표면화된다(500 누출 금지). 모집 행 잠금이
        // 두 발급을 직렬화하므로 대개 둘 다 성공하고(뒤가 앞을 폐기) 이 단언은 빈 목록을 통과한다 —
        // partial unique 로 떨어지는 잔여 경로의 500 방지 가드로 남긴다.
        assertThat(failures).allSatisfy(failure -> assertThat(failure)
                .isInstanceOf(JoinCodeException.ConcurrentJoinCodeOperationException.class));
        // 핵심 contract 3: partial unique 가 모집당 다중 활성 코드를 구조적으로 막는다.
        Integer activeCodeCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_join_code "
                        + "WHERE recruitment_id = ? AND revoked_at IS NULL AND deleted_at IS NULL",
                Integer.class, recruitment.getId());
        assertThat(activeCodeCount).as("활성 코드는 정확히 1개").isEqualTo(1);
    }

    @Test
    @DisplayName("모집 삭제와 코드 발급이 동시에 일어나도 삭제된 모집에 활성 코드가 남지 않는다")
    void concurrentDeleteAndCreateLeavesNoOrphanCode() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        // 삭제는 마감된 모집만 가능하고, 발급도 마감 모집이면 거부한다(#871 의 isEffectivelyOpen 게이트).
        // 그래서 이 경쟁의 관심사는 발급 성공 여부가 아니라, 어느 인터리빙에서도 고아 코드가 남지 않는다는 불변식이다.
        Recruitment recruitment = saveExternalRecruitment(club);
        closeRecruitment(recruitment);

        // 걸쇠로 두 스레드를 같은 순간에 풀어 인터리빙 확률을 높인다(레포 동시성 테스트 전례).
        CountDownLatch startGate = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Throwable>> outcomes;
        try {
            List<Future<Throwable>> submitted = List.of(
                    pool.submit(() -> awaitThen(startGate,
                            () -> tryCreate(club.getId(), recruitment.getId(), leader.getId()))),
                    pool.submit(() -> awaitThen(startGate,
                            () -> tryDelete(recruitment.getId(), leader.getId()))));
            startGate.countDown();
            outcomes = submitted;
        } finally {
            pool.shutdown();
        }
        assertThat(pool.awaitTermination(15, TimeUnit.SECONDS))
                .as("동시 삭제·발급 테스트가 시간 내에 완료").isTrue();

        List<Throwable> failures = outcomes.stream().map(this::quietGet).filter(java.util.Objects::nonNull).toList();
        // 삭제가 먼저 커밋되면 발급은 404, 발급이 삭제 커밋 전에 모집을 읽으면 마감 모집 발급 거부 —
        // 어느 쪽이든 발급만 실패하고 삭제는 성공하므로 둘 다 실패는 없다.
        assertThat(failures).as("두 요청이 모두 실패해서는 안 된다").hasSizeLessThan(2);
        // 실패 타입을 고정한다 — 교착·잠금 타임아웃으로 실패해도 통과하는 공허한 단언이 되지 않게 한다.
        assertThat(failures).allSatisfy(failure -> assertThat(failure)
                .as("발급 실패는 삭제 선점의 404 또는 마감 모집 발급 거부로만 한정한다")
                .isInstanceOfAny(
                        RecruitmentException.RecruitmentNotFoundException.class,
                        JoinCodeException.OpenRecruitmentRequiredException.class));

        assertThat(recruitmentRepository.findById(recruitment.getId()))
                .as("삭제는 어느 순서에서도 성공한다").isEmpty();
        Integer activeCodeCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_join_code "
                        + "WHERE recruitment_id = ? AND revoked_at IS NULL AND deleted_at IS NULL",
                Integer.class, recruitment.getId());
        assertThat(activeCodeCount)
                .as("삭제된 모집에 활성 코드가 남으면 학생이 계속 유입되는 고아 코드가 된다").isZero();
    }

    @Test
    @DisplayName("가입 코드 수동 폐기와 재생성이 동시에 일어나도 구 코드의 폐기 기록은 최초 1건만 남는다")
    void concurrentRevokeAndRegenerateKeepsSingleRevocation() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        User officer = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        Recruitment recruitment = saveExternalRecruitment(club);
        ClubJoinCode oldCode = clubJoinCodeRepository.save(
                ClubJoinCode.issue(club, recruitment, "RJCC01", 13, 30, 7, leader.getId()));

        // 걸쇠로 두 스레드를 같은 순간에 풀어 인터리빙 확률을 높인다(레포 동시성 테스트 전례) —
        // 걸쇠가 없으면 두 트랜잭션이 겹치지 않아 경쟁이 일어나지 않은 채 조용히 통과한다.
        CountDownLatch startGate = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Throwable>> outcomes;
        try {
            outcomes = List.of(
                    pool.submit(() -> awaitThen(startGate, () -> tryRevoke(
                            club.getId(), recruitment.getId(), oldCode.getId(), leader.getId()))),
                    pool.submit(() -> awaitThen(startGate,
                            () -> tryCreate(club.getId(), recruitment.getId(), officer.getId()))));
            startGate.countDown();
        } finally {
            pool.shutdown();
        }
        assertThat(pool.awaitTermination(15, TimeUnit.SECONDS))
                .as("동시 폐기·재생성 테스트가 시간 내에 완료").isTrue();

        List<Throwable> failures = outcomes.stream().map(this::quietGet).filter(java.util.Objects::nonNull).toList();
        // 폐기가 먼저면 재생성은 최초 생성이 되고, 재생성이 먼저면 수동 폐기는 멱등으로 끝난다.
        assertThat(failures).as("두 경로 모두 성공한다").isEmpty();

        List<ClubAuditEvent> oldCodeRevocations = clubAuditEventRepository
                .findAll(Sort.by(Sort.Direction.ASC, "id")).stream()
                .filter(event -> event.getEventType() == ClubAuditEventType.JOIN_LINK_REVOKED
                        && oldCode.getId().equals(event.getJoinCodeId()))
                .toList();
        assertThat(oldCodeRevocations)
                .as("한 번 일어난 폐기가 두 번 기록되면 감사 이력이 거짓말이 된다").hasSize(1);
        ClubJoinCode reloadedOldCode = clubJoinCodeRepository.findById(oldCode.getId()).orElseThrow();
        assertThat(reloadedOldCode.getRevokedAt()).as("구 코드는 어느 순서에서도 폐기된다").isNotNull();
        assertThat(reloadedOldCode.getRevokedById())
                .as("뒤늦은 경쟁 트랜잭션이 최초 폐기자를 덮어쓰면 행과 감사 이력이 어긋난다")
                .isEqualTo(oldCodeRevocations.get(0).getActorUserId());
        Integer activeCodeCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_join_code "
                        + "WHERE recruitment_id = ? AND revoked_at IS NULL AND deleted_at IS NULL",
                Integer.class, recruitment.getId());
        assertThat(activeCodeCount).as("재생성된 활성 코드 1개만 남는다").isEqualTo(1);
    }

    private Throwable awaitThen(CountDownLatch startGate, Callable<Throwable> task) throws Exception {
        startGate.await();
        return task.call();
    }

    private Throwable tryDelete(Long recruitmentId, Long requesterId) {
        try {
            recruitmentService.delete(recruitmentId, requesterId);
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private void closeRecruitment(Recruitment recruitment) {
        Recruitment stored = recruitmentRepository.findById(recruitment.getId()).orElseThrow();
        stored.close(LocalDateTime.now(clock), RecruitmentClosedVia.AUTO, null);
        recruitmentRepository.save(stored);
    }

    private Throwable tryCreate(Long clubId, Long recruitmentId, Long requesterId) {
        try {
            joinCodeService.create(new CreateJoinCodeCommand(clubId, recruitmentId, requesterId, 30, 7, 1));
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private Throwable tryRevoke(Long clubId, Long recruitmentId, Long joinCodeId, Long requesterId) {
        try {
            joinCodeService.revoke(clubId, recruitmentId, joinCodeId, requesterId);
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private Throwable quietGet(Future<Throwable> future) {
        try {
            return future.get(10, TimeUnit.SECONDS);
        } catch (Exception executionFailure) {
            return executionFailure;
        }
    }

    private Club saveActiveClub() throws Exception {
        Club club = Club.create("동시생성동아리-" + sequence.getAndIncrement(),
                ClubCategory.ACADEMIC, "분과", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, ClubStatus.ACTIVE);
        return clubRepository.save(club);
    }

    private Recruitment saveExternalRecruitment(Club club) {
        return recruitmentRepository.save(Recruitment.createWithOptions(club,
                "외부 폼 모집", "내용", LocalDate.now().minusDays(1), LocalDate.now().plusDays(14), 10,
                ApplicationMode.EXTERNAL, "https://forms.example.com/duing", false,
                TargetRole.MEMBER, null, null, false));
    }
}
