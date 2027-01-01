package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.InterviewAvailabilityFixture;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.common.fixture.InterviewScheduleFixture;
import com.duing.common.fixture.InterviewSlotFixture;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.dto.command.BulkUpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.query.BulkUpdateApplicationStatusResult;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.InterviewSlot;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.repository.InterviewAvailabilityRepository;
import com.duing.domain.interview.repository.InterviewRoundMemberRepository;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.interview.repository.InterviewScheduleRepository;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.UserService;
import jakarta.persistence.EntityManagerFactory;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/** 일괄 상태 변경이 여러 건을 한꺼번에 쓰면서도 한 건씩 처리한 것과 같은 행·같은 응답을 남기는지 본다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ApplicationBulkStatusBatchTest extends IntegrationTestBase {

    private static final String GENERIC_FAILURE = "해당 지원서를 처리할 권한이 없거나 존재하지 않습니다.";
    private static final String INVALID_TRANSITION = "허용되지 않는 상태 전이입니다.";

    @Autowired ApplicationService applicationService;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired UserService userService;
    @Autowired InterviewRoundRepository interviewRoundRepository;
    @Autowired InterviewRoundMemberRepository interviewRoundMemberRepository;
    @Autowired InterviewSlotRepository interviewSlotRepository;
    @Autowired InterviewAvailabilityRepository interviewAvailabilityRepository;
    @Autowired InterviewScheduleRepository interviewScheduleRepository;
    @Autowired EntityManagerFactory entityManagerFactory;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired Clock clock;

    private User leader;
    private Club club;

    @BeforeEach
    void setUp() {
        // 회장·동아리 id 가 어긋나게 둔다 — 두 id 를 뒤바꾼 회귀가 숨지 않는다.
        userRepository.save(UserFixture.unique());
        leader = userRepository.save(UserFixture.unique());
        club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
    }

    @Test
    @DisplayName("면접 라운드에 있는 지원자를 일괄 합격시킬 때 나가는 SQL 문장 수는 2명이든 30명이든 같다")
    void statementCountDoesNotGrowWithApplicants() {
        long statementsForTwo = countStatementsOfBulkAccept(2);
        long statementsForThirty = countStatementsOfBulkAccept(30);

        assertThat(statementsForThirty).isEqualTo(statementsForTwo);
    }

    @Test
    @DisplayName("일괄 합격은 건마다 이전 상태·처리자가 담긴 이력 한 건, 버전 1 증가, 수정 시각을 남기고 지원자를 요청한 순서대로 부원으로 등록한다")
    void bulkAcceptWritesSameRowsAsSingle() {
        Recruitment recruitment = saveRecruitment(club, TargetRole.MEMBER, false);
        Application submitted = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application onHold = saveApplication(recruitment, ApplicationStatus.ON_HOLD);
        Application another = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        jdbcTemplate.update("UPDATE application SET updated_at = '2020-01-01'");
        List<Application> requestOrder = List.of(another, submitted, onHold);

        BulkUpdateApplicationStatusResult result = bulk(leader, ApplicationStatus.ACCEPTED, requestOrder);

        assertThat(result).isEqualTo(new BulkUpdateApplicationStatusResult(3, List.of()));
        assertThat(jdbcTemplate.queryForList("SELECT status || ':' || version || ':' || (updated_at > '2020-01-02') "
                + "FROM application", String.class)).containsExactly("ACCEPTED:1:true", "ACCEPTED:1:true", "ACCEPTED:1:true");
        assertThat(historyRows()).containsExactlyInAnyOrder(
                historyRow(submitted, "SUBMITTED", "ACCEPTED"),
                historyRow(onHold, "ON_HOLD", "ACCEPTED"),
                historyRow(another, "SUBMITTED", "ACCEPTED"));
        // 부원 목록은 등록 시각 순이라, 시각이 모두 같으면 볼 때마다 순서가 달라진다.
        assertThat(jdbcTemplate.queryForList("SELECT user_id FROM club_member WHERE role = 'MEMBER' AND generation IS NULL "
                + "ORDER BY created_at", Long.class))
                .containsExactlyElementsOf(requestOrder.stream().map(application -> application.getUser().getId()).toList());
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(DISTINCT created_at) FROM club_member WHERE role = 'MEMBER'",
                Integer.class)).isEqualTo(3);
    }

    @Test
    @DisplayName("일괄 불합격은 부원을 만들지 않는다")
    void bulkRejectDoesNotEnroll() {
        Recruitment recruitment = saveRecruitment(club, TargetRole.MEMBER, false);
        Application application = saveApplication(recruitment, ApplicationStatus.SUBMITTED);

        assertThat(bulk(leader, ApplicationStatus.REJECTED, List.of(application)).updated()).isEqualTo(1);

        assertThat(historyRows()).containsExactly(historyRow(application, "SUBMITTED", "REJECTED"));
        assertThat(membershipOf(application)).isEmpty();
    }

    @Test
    @DisplayName("한 요청에 성공·종결·미존재·타 동아리·마감 모집·탈퇴한 지원자가 섞이면 되는 건만 처리하고 실패는 요청한 순서대로 건별 사유를 돌려준다")
    void failuresKeepRequestOrderAndReasons() {
        Recruitment closedRecruitment = saveRecruitment(club, TargetRole.MEMBER, true);
        Application inClosedRecruitment = saveApplication(closedRecruitment, ApplicationStatus.SUBMITTED);
        Recruitment recruitment = saveRecruitment(club, TargetRole.MEMBER, false);
        Application first = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application accepted = saveApplication(recruitment, ApplicationStatus.ACCEPTED);
        Application withdrawn = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        userService.withdraw(withdrawn.getUser().getId());
        Application last = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Club otherClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        Application inOtherClub =
                saveApplication(saveRecruitment(otherClub, TargetRole.MEMBER, false), ApplicationStatus.SUBMITTED);
        long missingId = 999_999L;

        BulkUpdateApplicationStatusResult result = applicationService.bulkUpdateStatus(
                new BulkUpdateApplicationStatusCommand(
                        List.of(last.getId(), withdrawn.getId(), inOtherClub.getId(), first.getId(), missingId,
                                inClosedRecruitment.getId(), accepted.getId(), last.getId()),
                        leader.getId(), ApplicationStatus.ON_HOLD));

        assertThat(result.updated()).as("같은 지원서를 두 번 넣어도 한 번만 센다").isEqualTo(2);
        assertThat(result.failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::applicationId,
                        BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(
                        tuple(withdrawn.getId(), GENERIC_FAILURE),
                        tuple(inOtherClub.getId(), GENERIC_FAILURE),
                        tuple(missingId, GENERIC_FAILURE),
                        tuple(inClosedRecruitment.getId(), "마감된 모집에서는 할 수 없는 작업입니다."),
                        tuple(accepted.getId(), INVALID_TRANSITION));
        assertThat(historyRows()).as("실패한 건에는 이력이 없다").containsExactlyInAnyOrder(
                historyRow(last, "SUBMITTED", "ON_HOLD"), historyRow(first, "SUBMITTED", "ON_HOLD"));
        assertThat(statusOf(inOtherClub)).isEqualTo("SUBMITTED");
    }

    @Test
    @DisplayName("운영진인 두 동아리의 지원서를 함께 넣으면 모두 처리되고, 그중 운영 중단된 동아리의 건만 그 사유로 실패한다")
    void applicationsOfSeveralClubsAreHandledPerClub() {
        Club secondClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.of(secondClub, leader, ClubMemberRole.OFFICER));
        Club inactiveClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.INACTIVE);
        clubMemberRepository.save(ClubMember.of(inactiveClub, leader, ClubMemberRole.OFFICER));
        Application own = saveApplication(saveRecruitment(club, TargetRole.MEMBER, false), ApplicationStatus.SUBMITTED);
        Application ofInactive =
                saveApplication(saveRecruitment(inactiveClub, TargetRole.MEMBER, false), ApplicationStatus.SUBMITTED);
        Application ofSecond =
                saveApplication(saveRecruitment(secondClub, TargetRole.MEMBER, false), ApplicationStatus.SUBMITTED);

        BulkUpdateApplicationStatusResult result =
                bulk(leader, ApplicationStatus.ACCEPTED, List.of(own, ofInactive, ofSecond));

        assertThat(result.updated()).isEqualTo(2);
        assertThat(result.failures()).singleElement().satisfies(failure -> {
            assertThat(failure.applicationId()).isEqualTo(ofInactive.getId());
            assertThat(failure.reason()).as("소속 운영진에게는 중단 사유를 가리지 않는다").isNotEqualTo(GENERIC_FAILURE);
        });
        assertThat(clubMemberRepository.existsByClubIdAndUserId(club.getId(), own.getUser().getId())).isTrue();
        assertThat(clubMemberRepository.existsByClubIdAndUserId(secondClub.getId(), ofSecond.getUser().getId())).isTrue();
    }

    @Test
    @DisplayName("이미 부원인 지원자를 일괄 합격시키면 부원 행이 늘지 않고 기수와 역할이 그대로다")
    void alreadyEnrolledApplicantKeepsMembership() {
        Recruitment recruitment = saveRecruitment(club, TargetRole.MEMBER, false);
        Application ofOfficer = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        clubMemberRepository.save(ClubMember.of(club, ofOfficer.getUser(), ClubMemberRole.OFFICER, 7));
        Application ofOutsider = saveApplication(recruitment, ApplicationStatus.SUBMITTED);

        assertThat(bulk(leader, ApplicationStatus.ACCEPTED, List.of(ofOfficer, ofOutsider)).updated()).isEqualTo(2);

        assertThat(membershipOf(ofOfficer)).containsExactly("OFFICER:7");
        assertThat(membershipOf(ofOutsider)).containsExactly("MEMBER:null");
    }

    @Test
    @DisplayName("회장이 운영진 모집의 지원자를 일괄 합격시키면 부원은 운영진으로 올라가고, 부원이 아니던 지원자도 운영진으로 등록된다")
    void officerRecruitmentUpgradesMembers() {
        Recruitment recruitment = saveRecruitment(club, TargetRole.OFFICER, false);
        Application ofMember = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        clubMemberRepository.save(ClubMember.of(club, ofMember.getUser(), ClubMemberRole.MEMBER, 7));
        Application ofFormerMember = saveApplication(recruitment, ApplicationStatus.SUBMITTED);

        assertThat(bulk(leader, ApplicationStatus.ACCEPTED, List.of(ofMember, ofFormerMember)).updated()).isEqualTo(2);

        assertThat(membershipOf(ofMember)).containsExactly("OFFICER:7");
        assertThat(membershipOf(ofFormerMember)).containsExactly("OFFICER:null");
    }

    @Test
    @DisplayName("회장이 아닌 운영진의 일괄 합격은 운영진 모집의 지원서만 회장 전용 사유로 실패하고 부원 모집의 지원서는 처리된다")
    void officerCannotAcceptOfficerRecruitmentInBulk() {
        User officer = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        Application forOfficer =
                saveApplication(saveRecruitment(club, TargetRole.OFFICER, true), ApplicationStatus.SUBMITTED);
        Application forMember =
                saveApplication(saveRecruitment(club, TargetRole.MEMBER, false), ApplicationStatus.SUBMITTED);

        BulkUpdateApplicationStatusResult result =
                bulk(officer, ApplicationStatus.ACCEPTED, List.of(forOfficer, forMember));

        assertThat(result.updated()).isEqualTo(1);
        assertThat(result.failures()).singleElement().satisfies(failure -> {
            assertThat(failure.applicationId()).isEqualTo(forOfficer.getId());
            assertThat(failure.reason()).contains("회장");
        });
        assertThat(statusOf(forOfficer)).isEqualTo("SUBMITTED");
        assertThat(membershipOf(forOfficer)).isEmpty();
        assertThat(membershipOf(forMember)).containsExactly("MEMBER:null");
    }

    @Test
    @DisplayName("저장 중 시스템 오류가 나면 모두 되돌아가고, 응답도 전부 처리하지 못했다고 알린다")
    void systemErrorRollsBackAllAndReportsEveryItem() {
        Recruitment recruitment = saveRecruitment(club, TargetRole.MEMBER, false);
        Application first = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application broken = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        jdbcTemplate.execute("ALTER TABLE club_member ADD CONSTRAINT ck_test_broken_member CHECK (user_id <> "
                + broken.getUser().getId() + ") NOT VALID");
        BulkUpdateApplicationStatusResult result;
        try {
            result = bulk(leader, ApplicationStatus.ACCEPTED, List.of(first, broken));
        } finally {
            jdbcTemplate.execute("ALTER TABLE club_member DROP CONSTRAINT ck_test_broken_member");
        }

        assertThat(result.updated()).isZero();
        assertThat(result.failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::applicationId,
                        BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(
                        tuple(first.getId(), "일시적 오류로 처리하지 못했습니다."),
                        tuple(broken.getId(), "일시적 오류로 처리하지 못했습니다."));
        assertThat(List.of(statusOf(first), statusOf(broken))).containsOnly("SUBMITTED");
        assertThat(historyRows()).isEmpty();
        assertThat(membershipOf(first)).isEmpty();
        assertThat(bulk(leader, ApplicationStatus.ACCEPTED, List.of(first, broken)).updated())
                .as("오류가 사라진 뒤 그대로 다시 누르면 모두 처리된다").isEqualTo(2);
    }

    private long countStatementsOfBulkAccept(int applicantCount) {
        Club interviewClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(interviewClub, leader));
        Recruitment recruitment = PendingItemsFixture.saveRecruitment(
                recruitmentRepository, interviewClub, LocalDate.now(clock), false);
        LocalDateTime now = LocalDateTime.now(clock);
        InterviewRound round = interviewRoundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), now.plusDays(1), null, RoundStatus.ASSIGNING));
        InterviewSlot slot = interviewSlotRepository.save(
                InterviewSlotFixture.create(round.getId(), now.plusDays(2), applicantCount));
        List<Application> applications = IntStream.range(0, applicantCount)
                .mapToObj(index -> saveApplication(recruitment, ApplicationStatus.INTERVIEW_PENDING))
                .toList();
        for (Application application : applications) {
            interviewRoundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
            interviewAvailabilityRepository.save(
                    InterviewAvailabilityFixture.link(application.getId(), slot.getId(), round.getId()));
            interviewScheduleRepository.save(
                    InterviewScheduleFixture.assigned(application.getId(), slot.getId(), round.getId()));
        }
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long statementsBefore = statistics.getPrepareStatementCount();

        BulkUpdateApplicationStatusResult result = bulk(leader, ApplicationStatus.ACCEPTED, applications);

        long statementCount = statistics.getPrepareStatementCount() - statementsBefore;
        assertThat(result.updated()).isEqualTo(applicantCount);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM interview_round_member WHERE round_id = ? AND status = 'EXCLUDED'",
                Integer.class, round.getId())).isEqualTo(applicantCount);
        return statementCount;
    }

    private BulkUpdateApplicationStatusResult bulk(User actor, ApplicationStatus status, List<Application> applications) {
        return applicationService.bulkUpdateStatus(new BulkUpdateApplicationStatusCommand(
                applications.stream().map(Application::getId).toList(), actor.getId(), status));
    }

    private Recruitment saveRecruitment(Club recruitingClub, TargetRole targetRole, boolean closed) {
        LocalDate today = LocalDate.now(clock);
        Recruitment recruitment = Recruitment.createWithOptions(recruitingClub, "일괄처리모집", null,
                today.minusDays(1), today.plusDays(7), 10, ApplicationMode.SELF, null, false, targetRole, null, null, false);
        if (closed) {
            recruitment.close(today.atTime(9, 0), RecruitmentClosedVia.AUTO, null);
        }
        return recruitmentRepository.save(recruitment);
    }

    private Application saveApplication(Recruitment recruitment, ApplicationStatus status) {
        Application application = Application.submit(recruitment, userRepository.save(UserFixture.unique()), List.of());
        if (status != ApplicationStatus.SUBMITTED) {
            application.transitionTo(status, status == ApplicationStatus.INTERVIEW_PENDING);
        }
        return applicationRepository.save(application);
    }

    private String statusOf(Application application) {
        return jdbcTemplate.queryForObject("SELECT status FROM application WHERE id = ?", String.class, application.getId());
    }

    private List<String> membershipOf(Application application) {
        return jdbcTemplate.queryForList("SELECT role || ':' || COALESCE(generation::text, 'null') FROM club_member "
                + "WHERE user_id = ? AND deleted_at IS NULL", String.class, application.getUser().getId());
    }

    private List<String> historyRows() {
        return jdbcTemplate.queryForList("SELECT application_id || ':' || previous_status || ':' || new_status || ':' || changed_by "
                + "FROM application_status_history", String.class);
    }

    private String historyRow(Application application, String previousStatus, String newStatus) {
        return application.getId() + ":" + previousStatus + ":" + newStatus + ":" + leader.getId();
    }
}
