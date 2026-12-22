package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationAnswer;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.exception.ApplicationDomainException;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.repository.ApplicationStatusHistoryRepository;
import com.duing.domain.application.service.dto.query.ApplicantDetailQuery;
import com.duing.domain.application.service.dto.query.ApplicantDetailQuery.AvailabilityItem;
import com.duing.domain.applicationEvaluation.repository.ApplicationEvaluationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.ClubAuthService;
import com.duing.domain.clubmember.service.ClubMemberEnrollmentService;
import com.duing.domain.draft.service.ApplicationDraftService;
import com.duing.domain.interview.service.InterviewAssignmentQueryService;
import com.duing.domain.interview.service.InterviewAssignmentService;
import com.duing.domain.interview.service.dto.query.AssignedInterviewSlot;
import com.duing.domain.interview.service.dto.query.InterviewSlotTimeWindow;
import com.duing.domain.interview.service.dto.query.ManagerInterviewSnapshot;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentForm;
import com.duing.domain.recruitment.entity.RecruitmentQuestion;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.privacy.PhoneRevealRateLimiter;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;

class ApplicantDetailServiceTest {

    private final ApplicationRepository applicationRepository = mock(ApplicationRepository.class);
    private final RecruitmentRepository recruitmentRepository = mock(RecruitmentRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final ClubMemberRepository clubMemberRepository = mock(ClubMemberRepository.class);
    private final ClubAuthService clubAuthService = mock(ClubAuthService.class);
    private final ClubMemberEnrollmentService clubMemberEnrollmentService = mock(ClubMemberEnrollmentService.class);
    private final ApplicationDraftService applicationDraftService = mock(ApplicationDraftService.class);
    private final ApplicationStatusHistoryRepository applicationStatusHistoryRepository = mock(ApplicationStatusHistoryRepository.class);
    private final ApplicationEvaluationRepository applicationEvaluationRepository = mock(ApplicationEvaluationRepository.class);
    private final InterviewAssignmentQueryService interviewAssignmentQueryService =
            mock(InterviewAssignmentQueryService.class);
    private final Clock clock = Clock.systemDefaultZone();

    private final GeneralApplicationService applicationService = new GeneralApplicationService(
            applicationRepository,
            recruitmentRepository,
            userRepository,
            clubMemberRepository,
            clubAuthService,
            clubMemberEnrollmentService,
            applicationDraftService,
            applicationStatusHistoryRepository,
            new ApplicationStatusChanger(applicationStatusHistoryRepository),
            applicationEvaluationRepository,
            interviewAssignmentQueryService,
            clock,
            mock(ClubAuditEventRepository.class),
            new PhoneRevealRateLimiter(),
            mock(ApplicationEventPublisher.class),
            mock(InterviewAssignmentService.class),
            mock(NotificationRepository.class));

    @BeforeEach
    void stubClubIdLookup() {
        // 상세 페치 전 인가용 경량 clubId 조회. requireManager 가 void mock 이라 clubId 값과 무관하게 통과한다.
        when(applicationRepository.findClubIdByApplicationId(anyLong())).thenReturn(Optional.of(5L));
    }

    @Test
    @DisplayName("SELF 모집의 지원서를 동아리 운영진이 조회하면 질문·답변이 인덱스 기준으로 매핑되어 반환된다")
    void leaderCanReadSelfFormApplicationWithPairedAnswers() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("홍길동");
        when(applicant.getStudentId()).thenReturn("20251234");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        RecruitmentQuestion motivationQuestion = RecruitmentQuestion.createText("지원 동기는?");
        RecruitmentQuestion goalQuestion = RecruitmentQuestion.createText("장기 목표는?");
        RecruitmentForm form = mock(RecruitmentForm.class);
        when(form.getQuestions()).thenReturn(List.of(motivationQuestion, goalQuestion));

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(3L);
        when(recruitment.getTitle()).thenReturn("2026 봄 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.SELF);
        when(recruitment.getForm()).thenReturn(form);

        LocalDateTime submittedAt = LocalDateTime.of(2026, 5, 15, 10, 0);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(1L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(List.of(
                new ApplicationAnswer(motivationQuestion.id(), List.of("동아리에 관심이 많습니다.")),
                new ApplicationAnswer(goalQuestion.id(), List.of("부회장을 목표로 합니다."))));
        when(application.getStatus()).thenReturn(ApplicationStatus.SUBMITTED);
        when(application.getCreatedAt()).thenReturn(submittedAt);

        when(applicationRepository.findWithRecruitmentAndClubById(1L)).thenReturn(Optional.of(application));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(1L, 99L);

        assertThat(detail.applicationId()).isEqualTo(1L);
        assertThat(detail.recruitmentId()).isEqualTo(3L);
        assertThat(detail.recruitmentTitle()).isEqualTo("2026 봄 모집");
        assertThat(detail.clubId()).isEqualTo(5L);
        assertThat(detail.clubName()).isEqualTo("두잉 동아리");
        assertThat(detail.applicant().userId()).isEqualTo(20L);
        assertThat(detail.applicant().name()).isEqualTo("홍길동");
        assertThat(detail.applicant().studentId()).isEqualTo("20251234");
        assertThat(detail.answers()).hasSize(2);
        assertThat(detail.answers().get(0).question()).isEqualTo("지원 동기는?");
        assertThat(detail.answers().get(0).answer()).isEqualTo("동아리에 관심이 많습니다.");
        assertThat(detail.answers().get(1).question()).isEqualTo("장기 목표는?");
        assertThat(detail.answers().get(1).answer()).isEqualTo("부회장을 목표로 합니다.");
        assertThat(detail.status()).isEqualTo(ApplicationStatus.SUBMITTED);
        // useInterview 가 false (기본값) 인 SELF 모집은 interview 가 null 이다.
        assertThat(detail.interview()).isNull();
        assertThat(detail.submittedAt()).isEqualTo(submittedAt);
    }

    @Test
    @DisplayName("외부 폼 모집의 지원서를 조회하면 answers 는 빈 목록이고 나머지 필드는 정상 반환된다")
    void externalFormApplicationReturnsEmptyAnswers() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("김철수");
        when(applicant.getStudentId()).thenReturn("20251111");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(4L);
        when(recruitment.getTitle()).thenReturn("2026 외부 폼 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.EXTERNAL);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(2L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(List.of());
        when(application.getStatus()).thenReturn(ApplicationStatus.SUBMITTED);
        when(application.getCreatedAt()).thenReturn(LocalDateTime.of(2026, 5, 16, 9, 0));

        when(applicationRepository.findWithRecruitmentAndClubById(2L)).thenReturn(Optional.of(application));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(2L, 99L);

        assertThat(detail.answers()).isEmpty();
        assertThat(detail.applicationId()).isEqualTo(2L);
        assertThat(detail.recruitmentTitle()).isEqualTo("2026 외부 폼 모집");
        assertThat(detail.applicant().name()).isEqualTo("김철수");
    }

    @Test
    @DisplayName("운영진 권한 검증에 실패한 사용자가 조회를 시도하면 AccessDeniedException 이 발생한다")
    void differentClubOfficerCannotReadApplicantDetail() {
        // @BeforeEach 가 경량 조회로 clubId=5 를 돌려준다. 권한 없는 사용자(userId=777)의 인가 예외가 그대로 전파된다(비멤버 404 수렴은 ClubAuthServiceTest).
        doThrow(new AccessDeniedException("해당 동아리의 운영진(LEADER/OFFICER)만 가능한 작업입니다."))
                .when(clubAuthService).requireManagerOrHidden(eq(777L), eq(5L), any());

        assertThatThrownBy(() -> applicationService.getApplicantDetail(1L, 777L))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("인가에 실패하면 지원자 상세(전화번호 포함)를 페치하지 않는다 — 권한-우선 조회")
    void unauthorizedRequestDoesNotFetchApplicantDetail() {
        when(applicationRepository.findClubIdByApplicationId(1L)).thenReturn(Optional.of(5L));
        doThrow(new AccessDeniedException("해당 동아리의 운영진(LEADER/OFFICER)만 가능한 작업입니다."))
                .when(clubAuthService).requireManagerOrHidden(eq(777L), eq(5L), any());

        assertThatThrownBy(() -> applicationService.getApplicantDetail(1L, 777L))
                .isInstanceOf(AccessDeniedException.class);

        verify(applicationRepository, never()).findWithRecruitmentAndClubById(anyLong());
    }

    @Test
    @DisplayName("존재하지 않는 applicationId 로 조회하면 ApplicationNotFoundException 이 발생한다")
    void missingApplicationIdThrowsNotFoundException() {
        // 경량 clubId 조회가 비어 있으면(존재하지 않는 지원서) 인가 이전 단계에서 NotFound 가 발생한다.
        when(applicationRepository.findClubIdByApplicationId(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> applicationService.getApplicantDetail(404L, 99L))
                .isInstanceOf(ApplicationDomainException.ApplicationNotFoundException.class);
    }

    @Test
    @DisplayName("질문에 매칭되지 않는 잉여 답변(questionId=null)은 무시되고 실제 질문만 매핑된다")
    void unmatchedAnswersWithNullQuestionIdAreIgnored() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("이영희");
        when(applicant.getStudentId()).thenReturn("20252222");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        // 질문 1개. 답변은 3개인데 그중 2개는 questionId=null(마이그레이션의 잉여 답변 보존값) — 무시되어야 함.
        RecruitmentQuestion motivationQuestion = RecruitmentQuestion.createText("지원 동기는?");
        RecruitmentForm form = mock(RecruitmentForm.class);
        when(form.getQuestions()).thenReturn(List.of(motivationQuestion));

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(5L);
        when(recruitment.getTitle()).thenReturn("2026 테스트 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.SELF);
        when(recruitment.getForm()).thenReturn(form);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(3L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(List.of(
                new ApplicationAnswer(motivationQuestion.id(), List.of("동기 답변")),
                new ApplicationAnswer(null, List.of("여분 답변 1")),
                new ApplicationAnswer(null, List.of("여분 답변 2"))));
        when(application.getStatus()).thenReturn(ApplicationStatus.SUBMITTED);
        when(application.getCreatedAt()).thenReturn(LocalDateTime.of(2026, 5, 16, 11, 0));

        when(applicationRepository.findWithRecruitmentAndClubById(3L)).thenReturn(Optional.of(application));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(3L, 99L);

        // 실제 질문 1개만 매핑되고, questionId=null 인 잉여 답변 2개는 무시됨
        assertThat(detail.answers()).hasSize(1);
        assertThat(detail.answers().get(0).question()).isEqualTo("지원 동기는?");
        assertThat(detail.answers().get(0).answer()).isEqualTo("동기 답변");
    }

    @Test
    @DisplayName("면접 사용 모집의 지원자 상세는 면접 조회 결과를 가능시간/배정 슬롯으로 매핑해 응답에 포함한다")
    void interviewRecruitmentLoadsAvailabilitiesAndAssignedSlot() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("지원자");
        when(applicant.getStudentId()).thenReturn("20251234");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(3L);
        when(recruitment.getTitle()).thenReturn("면접 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.EXTERNAL);
        when(recruitment.isUseInterview()).thenReturn(true);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(10L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(List.of());
        when(application.getStatus()).thenReturn(ApplicationStatus.INTERVIEW_PENDING);
        when(application.getCreatedAt()).thenReturn(LocalDateTime.of(2026, 5, 16, 9, 0));

        // interview 도메인은 자체 표현(InterviewSlotTimeWindow·AssignedInterviewSlot) 으로 반환하고,
        // application 서비스가 application 도메인 표현(AvailabilityItem) 으로 매핑한다.
        // 레포지토리 조합 자체는 InterviewAssignmentQueryServiceTest 가 검증한다.
        InterviewSlotTimeWindow firstWindow = new InterviewSlotTimeWindow(101L,
                LocalDateTime.of(2026, 6, 20, 14, 0), LocalDateTime.of(2026, 6, 20, 14, 30));
        InterviewSlotTimeWindow secondWindow = new InterviewSlotTimeWindow(102L,
                LocalDateTime.of(2026, 6, 20, 14, 30), LocalDateTime.of(2026, 6, 20, 15, 0));
        AssignedInterviewSlot assignedWindow = new AssignedInterviewSlot(101L,
                LocalDateTime.of(2026, 6, 20, 14, 0), LocalDateTime.of(2026, 6, 20, 14, 30), "3호관 201호");

        when(applicationRepository.findWithRecruitmentAndClubById(10L)).thenReturn(Optional.of(application));
        when(interviewAssignmentQueryService.findManagerSnapshot(10L)).thenReturn(
                new ManagerInterviewSnapshot(List.of(firstWindow, secondWindow), assignedWindow, null));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(10L, 99L);

        AvailabilityItem expectedFirst = new AvailabilityItem(101L,
                LocalDateTime.of(2026, 6, 20, 14, 0), LocalDateTime.of(2026, 6, 20, 14, 30));
        AvailabilityItem expectedSecond = new AvailabilityItem(102L,
                LocalDateTime.of(2026, 6, 20, 14, 30), LocalDateTime.of(2026, 6, 20, 15, 0));
        AvailabilityItem expectedAssigned = new AvailabilityItem(101L,
                LocalDateTime.of(2026, 6, 20, 14, 0), LocalDateTime.of(2026, 6, 20, 14, 30));
        assertThat(detail.interviewAvailabilities()).containsExactly(expectedFirst, expectedSecond);
        assertThat(detail.assignedSlot()).isEqualTo(expectedAssigned);
        // 배정 슬롯과 배정 면접은 같은 한 번의 조회에서 나온다 — 장소는 라운드 join 으로 함께 채워진다.
        assertThat(detail.interview().location()).isEqualTo("3호관 201호");
    }

    @Test
    @DisplayName("면접을 사용하지 않는 모집의 지원자 상세는 면접 조회를 전혀 호출하지 않고 빈 응답을 반환한다")
    void nonInterviewRecruitmentSkipsInterviewQueries() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("지원자");
        when(applicant.getStudentId()).thenReturn("20251234");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(3L);
        when(recruitment.getTitle()).thenReturn("면접 미사용 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.EXTERNAL);
        when(recruitment.isUseInterview()).thenReturn(false);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(11L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(List.of());
        when(application.getStatus()).thenReturn(ApplicationStatus.SUBMITTED);
        when(application.getCreatedAt()).thenReturn(LocalDateTime.of(2026, 5, 16, 9, 0));

        when(applicationRepository.findWithRecruitmentAndClubById(11L)).thenReturn(Optional.of(application));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(11L, 99L);

        assertThat(detail.interviewAvailabilities()).isEmpty();
        assertThat(detail.assignedSlot()).isNull();
        verifyNoInteractions(interviewAssignmentQueryService);
    }

    @Test
    @DisplayName("답변이 없는 질문도 목록에 그대로 노출되고 답변은 빈 문자열로 채워진다")
    void questionsWithoutMatchingAnswerAreShownWithBlankAnswer() {
        User applicant = mock(User.class);
        when(applicant.getId()).thenReturn(20L);
        when(applicant.getName()).thenReturn("이영희");
        when(applicant.getStudentId()).thenReturn("20252222");

        Club club = mock(Club.class);
        when(club.getId()).thenReturn(5L);
        when(club.getName()).thenReturn("두잉 동아리");

        // 질문 3개, 그중 1개만 답변이 있음 — 질문 순서대로 전 질문이 노출되어야 함
        RecruitmentQuestion motivationQuestion = RecruitmentQuestion.createText("지원 동기는?");
        RecruitmentQuestion extraQuestionOne = RecruitmentQuestion.createText("여분 질문 1");
        RecruitmentQuestion extraQuestionTwo = RecruitmentQuestion.createText("여분 질문 2");
        RecruitmentForm form = mock(RecruitmentForm.class);
        when(form.getQuestions()).thenReturn(List.of(motivationQuestion, extraQuestionOne, extraQuestionTwo));

        Recruitment recruitment = mock(Recruitment.class);
        when(recruitment.getId()).thenReturn(5L);
        when(recruitment.getTitle()).thenReturn("2026 테스트 모집");
        when(recruitment.getClub()).thenReturn(club);
        when(recruitment.getApplicationMode()).thenReturn(ApplicationMode.SELF);
        when(recruitment.getForm()).thenReturn(form);

        Application application = mock(Application.class);
        when(application.getId()).thenReturn(4L);
        when(application.getUser()).thenReturn(applicant);
        when(application.getRecruitment()).thenReturn(recruitment);
        when(application.getAnswers()).thenReturn(
                List.of(new ApplicationAnswer(motivationQuestion.id(), List.of("동기 답변"))));
        when(application.getStatus()).thenReturn(ApplicationStatus.SUBMITTED);
        when(application.getCreatedAt()).thenReturn(LocalDateTime.of(2026, 5, 16, 11, 0));

        when(applicationRepository.findWithRecruitmentAndClubById(4L)).thenReturn(Optional.of(application));

        ApplicantDetailQuery detail = applicationService.getApplicantDetail(4L, 99L);

        // 질문 3개 모두 노출되며, 답변이 없는 질문은 빈 문자열로 채워진다 (스펙 §2.4).
        assertThat(detail.answers()).hasSize(3);
        assertThat(detail.answers().get(0).question()).isEqualTo("지원 동기는?");
        assertThat(detail.answers().get(0).answer()).isEqualTo("동기 답변");
        assertThat(detail.answers().get(1).question()).isEqualTo("여분 질문 1");
        assertThat(detail.answers().get(1).answer()).isEqualTo("");
        assertThat(detail.answers().get(2).question()).isEqualTo("여분 질문 2");
        assertThat(detail.answers().get(2).answer()).isEqualTo("");
    }
}
