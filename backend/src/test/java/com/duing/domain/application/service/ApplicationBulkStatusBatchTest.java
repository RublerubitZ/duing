package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.InterviewAvailabilityFixture;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.common.fixture.InterviewSlotFixture;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.dto.command.BulkUpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.command.UpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.query.BulkUpdateApplicationStatusResult;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.InterviewSchedule;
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
import java.util.Map;
import java.util.TreeMap;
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

/** 일괄 불합격이 여러 건을 한꺼번에 쓰면서도 한 건씩 처리한 것과 같은 행·같은 응답을 남기는지 본다. */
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
        club = saveClubLedByLeader();
    }

    @Test
    @DisplayName("한 모집의 지원자를 일괄 불합격시킬 때 나가는 SQL 문장 수는 2명이든 30명이든 같다")
    void rejectStatementCountDoesNotGrowWithApplicants() {
        assertThat(countStatementsOfBulkReject(30)).isEqualTo(countStatementsOfBulkReject(2));
    }

    @Test
    @DisplayName("여러 명을 일괄 불합격시키면 한 명씩 불합격시킨 것과 같은 행이 남는다 — 알림·감사 등 어느 테이블에도 한쪽에만 생기는 행이 없다")
    void bulkRejectLeavesSameRowsAsSingleRejects() {
        List<Application> oneByOne = saveApplicationsWithDraftInterviews();
        List<Application> together = saveApplicationsWithDraftInterviews();

        Map<String, Long> addedBySingles = rowsAddedBy(() -> oneByOne.forEach(application -> applicationService.updateStatus(
                new UpdateApplicationStatusCommand(application.getId(), leader.getId(), ApplicationStatus.REJECTED))));
        Map<String, Long> addedByBulk = rowsAddedBy(() -> assertThat(bulkReject(together))
                .isEqualTo(new BulkUpdateApplicationStatusResult(together.size(), List.of())));

        assertThat(addedByBulk).isEqualTo(addedBySingles).containsEntry("application_status_history", 3L);
        assertThat(rowsOf(together)).isEqualTo(rowsOf(oneByOne)).containsExactly(
                rejectedRow("SUBMITTED"), rejectedRow("ON_HOLD"), rejectedRow("INTERVIEW_PENDING"));
    }

    @Test
    @DisplayName("한 요청에 성공·마감 모집·이미 결과가 난 지원·미존재·탈퇴한 지원자가 섞이면 되는 건만 처리하고 실패는 요청한 순서대로 건별 사유를 돌려준다")
    void failuresKeepRequestOrderAndReasons() {
        Recruitment closedRecruitment = saveRecruitment(club, true);
        Application inClosedRecruitment = saveApplication(closedRecruitment, ApplicationStatus.SUBMITTED);
        Recruitment recruitment = saveRecruitment(club, false);
        Application first = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application accepted = saveApplication(recruitment, ApplicationStatus.ACCEPTED);
        Application withdrawn = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        userService.withdraw(withdrawn.getUser().getId());
        Application last = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        long missingId = 999_999L;

        BulkUpdateApplicationStatusResult result = applicationService.bulkUpdateStatus(
                new BulkUpdateApplicationStatusCommand(
                        List.of(last.getId(), withdrawn.getId(), first.getId(), missingId,
                                inClosedRecruitment.getId(), accepted.getId(), last.getId()),
                        leader.getId(), ApplicationStatus.REJECTED));

        assertThat(result.updated()).as("같은 지원서를 두 번 넣어도 한 번만 센다").isEqualTo(3);
        assertThat(result.failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::applicationId,
                        BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(
                        tuple(withdrawn.getId(), GENERIC_FAILURE),
                        tuple(missingId, GENERIC_FAILURE),
                        tuple(accepted.getId(), INVALID_TRANSITION));
        assertThat(historyRows()).as("실패한 건에는 이력이 없다").containsExactlyInAnyOrder(
                historyRow(last), historyRow(first), historyRow(inClosedRecruitment));
    }

    @Test
    @DisplayName("여러 동아리의 지원서를 함께 불합격시키면 운영진인 동아리의 건만 처리되고, 운영 중단된 동아리와 운영진이 아닌 동아리의 건은 각각의 사유로 실패한다")
    void applicationsOfSeveralClubsAreHandledPerClub() {
        Club secondClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.of(secondClub, leader, ClubMemberRole.OFFICER));
        Club inactiveClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.INACTIVE);
        clubMemberRepository.save(ClubMember.of(inactiveClub, leader, ClubMemberRole.OFFICER));
        Application own = saveApplication(saveRecruitment(club, false), ApplicationStatus.SUBMITTED);
        Application ofInactive =
                saveApplication(saveRecruitment(inactiveClub, false), ApplicationStatus.SUBMITTED);
        Application ofSecond =
                saveApplication(saveRecruitment(secondClub, false), ApplicationStatus.SUBMITTED);
        Club otherClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        Application ofOther =
                saveApplication(saveRecruitment(otherClub, false), ApplicationStatus.SUBMITTED);

        BulkUpdateApplicationStatusResult result = bulkReject(List.of(own, ofInactive, ofSecond, ofOther));

        assertThat(result.updated()).isEqualTo(2);
        assertThat(result.failures()).satisfiesExactly(
                inactive -> {
                    assertThat(inactive.applicationId()).isEqualTo(ofInactive.getId());
                    assertThat(inactive.reason()).as("소속 운영진에게는 중단 사유를 가리지 않는다").isNotEqualTo(GENERIC_FAILURE);
                },
                other -> assertThat(other).isEqualTo(
                        new BulkUpdateApplicationStatusResult.Failure(ofOther.getId(), GENERIC_FAILURE)));
        assertThat(historyRows()).containsExactlyInAnyOrder(historyRow(own), historyRow(ofSecond));
    }

    @Test
    @DisplayName("한 명을 저장하다 시스템 오류가 나면 그 한 명만 일시적 오류로 실패하고 나머지는 처리된다")
    void systemErrorFailsOnlyTheBrokenItem() {
        Recruitment recruitment = saveRecruitment(club, false);
        Application first = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application broken = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        Application last = saveApplication(recruitment, ApplicationStatus.SUBMITTED);
        jdbcTemplate.execute("ALTER TABLE application_status_history ADD CONSTRAINT ck_test_broken CHECK (application_id <> "
                + broken.getId() + ") NOT VALID");
        BulkUpdateApplicationStatusResult result;
        try {
            result = bulkReject(List.of(first, broken, last));
        } finally {
            jdbcTemplate.execute("ALTER TABLE application_status_history DROP CONSTRAINT ck_test_broken");
        }

        assertThat(result.updated()).isEqualTo(2);
        assertThat(result.failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::applicationId,
                        BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(tuple(broken.getId(), "일시적 오류로 처리하지 못했습니다."));
        assertThat(statusOf(broken)).isEqualTo("SUBMITTED");
        assertThat(historyRows()).as("되돌아간 묶음의 이력이 남거나 두 번 쌓이지 않는다")
                .containsExactly(historyRow(first), historyRow(last));
    }

    private long countStatementsOfBulkReject(int applicantCount) {
        Recruitment recruitment = saveRecruitment(saveClubLedByLeader(), false);
        List<Application> applications = IntStream.range(0, applicantCount)
                .mapToObj(index -> saveApplication(recruitment, ApplicationStatus.SUBMITTED))
                .toList();
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long statementsBefore = statistics.getPrepareStatementCount();

        assertThat(bulkReject(applications).updated()).isEqualTo(applicantCount);

        return statistics.getPrepareStatementCount() - statementsBefore;
    }

    private BulkUpdateApplicationStatusResult bulkReject(List<Application> applications) {
        return applicationService.bulkUpdateStatus(new BulkUpdateApplicationStatusCommand(
                applications.stream().map(Application::getId).toList(), leader.getId(), ApplicationStatus.REJECTED));
    }

    /** 지원 완료·보류·면접 대상 한 명씩. 면접 대상은 진행 중 라운드에서 가능 시간을 내고 초안 배정까지 받은 상태다. */
    private List<Application> saveApplicationsWithDraftInterviews() {
        Recruitment recruitment = saveRecruitment(saveClubLedByLeader(), false);
        Application interviewee = saveApplication(recruitment, ApplicationStatus.INTERVIEW_PENDING);
        LocalDateTime now = LocalDateTime.now(clock);
        Long roundId = interviewRoundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), now.plusDays(1), null, RoundStatus.ASSIGNING)).getId();
        Long slotId = interviewSlotRepository.save(InterviewSlotFixture.create(roundId, now.plusDays(2), 1)).getId();
        InterviewRoundMember member = InterviewRoundMember.invite(roundId, interviewee.getId());
        member.markResponded();
        interviewRoundMemberRepository.save(member);
        interviewAvailabilityRepository.save(InterviewAvailabilityFixture.link(interviewee.getId(), slotId, roundId));
        interviewScheduleRepository.save(InterviewSchedule.create(interviewee.getId(), slotId, roundId, now));
        List<Application> applications = List.of(saveApplication(recruitment, ApplicationStatus.SUBMITTED),
                saveApplication(recruitment, ApplicationStatus.ON_HOLD), interviewee);
        jdbcTemplate.update("UPDATE application SET updated_at = '2020-01-01' WHERE recruitment_id = ?", recruitment.getId());
        return applications;
    }

    private Map<String, Long> rowsAddedBy(Runnable action) {
        Map<String, Long> before = rowCountByTable();
        action.run();
        Map<String, Long> added = rowCountByTable();
        added.replaceAll((table, count) -> count - before.get(table));
        return added;
    }

    private Map<String, Long> rowCountByTable() {
        Map<String, Long> rowCountByTable = new TreeMap<>();
        jdbcTemplate.queryForList("SELECT tablename FROM pg_tables WHERE schemaname = 'public'", String.class)
                .forEach(table -> rowCountByTable.put(table,
                        jdbcTemplate.queryForObject("SELECT COUNT(*) FROM \"" + table + "\"", Long.class)));
        return rowCountByTable;
    }

    private List<String> rowsOf(List<Application> applications) {
        return applications.stream().map(application -> jdbcTemplate.queryForObject("""
                SELECT concat_ws(' ', a.status, a.version, a.ended_by_club_deactivation, a.updated_at > '2020-01-02',
                       (SELECT string_agg(concat_ws(' ', h.previous_status, h.new_status, h.changed_by,
                                                    abs(extract(epoch FROM LOCALTIMESTAMP - h.created_at)) < 60,
                                                    h.created_at = h.updated_at), ',')
                          FROM application_status_history h WHERE h.application_id = a.id),
                       (SELECT string_agg(m.status, ',') FROM interview_round_member m WHERE m.application_id = a.id),
                       (SELECT count(*) FROM interview_availability v WHERE v.application_id = a.id AND v.deleted_at IS NULL),
                       (SELECT count(*) FROM interview_schedule s WHERE s.application_id = a.id AND s.deleted_at IS NULL))
                  FROM application a WHERE a.id = ?
                """, String.class, application.getId())).toList();
    }

    private String rejectedRow(String previousStatus) {
        return "REJECTED 1 f t " + previousStatus + " REJECTED " + leader.getId() + " t t"
                + ("INTERVIEW_PENDING".equals(previousStatus) ? " EXCLUDED" : "") + " 0 0";
    }

    private Club saveClubLedByLeader() {
        Club ledClub = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(ledClub, leader));
        return ledClub;
    }

    private Recruitment saveRecruitment(Club recruitingClub, boolean closed) {
        LocalDate today = LocalDate.now(clock);
        Recruitment recruitment = Recruitment.createWithOptions(recruitingClub, "일괄처리모집", null,
                today.minusDays(1), today.plusDays(7), 10, ApplicationMode.SELF, null, false, TargetRole.MEMBER, null, null, false);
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

    private List<String> historyRows() {
        return jdbcTemplate.queryForList("SELECT application_id || ':' || previous_status || ':' || new_status || ':' || changed_by "
                + "FROM application_status_history", String.class);
    }

    private String historyRow(Application application) {
        return application.getId() + ":SUBMITTED:REJECTED:" + leader.getId();
    }
}
