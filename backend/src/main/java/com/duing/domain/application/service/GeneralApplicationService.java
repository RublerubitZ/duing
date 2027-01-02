package com.duing.domain.application.service;

import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationAnswer;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.entity.ApplicationStatusHistory;
import com.duing.domain.application.exception.ApplicationDomainException;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.repository.ApplicationStatusHistoryRepository;
import com.duing.domain.application.repository.StatusChangeTargetRow;
import com.duing.domain.application.service.dto.command.BulkUpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.command.SubmitApplicationCommand;
import com.duing.domain.application.service.dto.command.UpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.query.ApplicantDetailQuery;
import com.duing.domain.application.service.dto.query.ApplicantNeighborsQuery;
import com.duing.domain.application.service.dto.query.ApplicantQuery;
import com.duing.domain.application.service.dto.query.ApplicantSearchCondition;
import com.duing.domain.application.service.dto.query.ApplicationSummaryQuery;
import com.duing.domain.application.service.dto.query.AssignedInterviewQuery;
import com.duing.domain.application.service.dto.query.BulkUpdateApplicationStatusResult;
import com.duing.domain.application.service.dto.query.MyApplicationDetailQuery;
import com.duing.domain.applicationEvaluation.entity.ApplicationEvaluation;
import com.duing.domain.applicationEvaluation.repository.ApplicationEvaluationRepository;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.entity.ClubAuditEventType;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubaudit.support.AuditDetailJson;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.exception.ClubMemberException;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.ClubAuthService;
import com.duing.domain.clubmember.service.ClubMemberEnrollmentService;
import com.duing.domain.draft.service.ApplicationDraftService;
import com.duing.domain.interview.service.InterviewAssignmentQueryService;
import com.duing.domain.interview.service.InterviewAssignmentService;
import com.duing.domain.interview.service.dto.query.ApplicantInterviewProgress;
import com.duing.domain.interview.service.dto.query.AssignedInterviewSlot;
import com.duing.domain.interview.service.dto.query.InterviewRoundBrief;
import com.duing.domain.interview.service.dto.query.ManagerInterviewSnapshot;
import com.duing.domain.notification.event.ApplicationSubmittedEvent;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentForm;
import com.duing.domain.recruitment.entity.RecruitmentQuestion;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.exception.RecruitmentException;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.recruitment.service.ClosedRecruitmentPolicy;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.exception.ApplicationException;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.privacy.PhoneRevealRateLimiter;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.hibernate.Session;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralApplicationService implements ApplicationService {

    private static final Logger log = LoggerFactory.getLogger(GeneralApplicationService.class);

    // V6 partial unique 인덱스. (recruitment_id, user_id) WHERE deleted_at IS NULL.
    private static final String APPLICATION_UNIQUE_CONSTRAINT = "uk_application_recruitment_user_active";
    // 일괄 상태 변경의 건별 실패 사유 — 미존재(NotFound)와 타 클럽 권한없음(NotAMember)을 동일 메시지로
    // 합쳐, 타 클럽 운영진이 임의 ID 로 지원서 존재/소속 여부를 알아내는 열거(oracle)를 막는다.
    private static final String BULK_ITEM_GENERIC_FAILURE = "해당 지원서를 처리할 권한이 없거나 존재하지 않습니다.";
    private static final int BULK_UPDATE_BATCH_SIZE = 100;

    private final ApplicationRepository applicationRepository;
    private final RecruitmentRepository recruitmentRepository;
    private final UserRepository userRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final ClubAuthService clubAuthService;
    private final ClubMemberEnrollmentService clubMemberEnrollmentService;
    private final ApplicationDraftService applicationDraftService;
    private final ApplicationStatusHistoryRepository applicationStatusHistoryRepository;
    private final ApplicationStatusChanger applicationStatusChanger;
    private final ApplicationEvaluationRepository applicationEvaluationRepository;
    private final InterviewAssignmentQueryService interviewAssignmentQueryService;
    private final Clock clock;
    private final ClubAuditEventRepository clubAuditEventRepository;
    private final PhoneRevealRateLimiter phoneRevealRateLimiter;
    private final ApplicationEventPublisher eventPublisher;
    private final InterviewAssignmentService interviewAssignmentService;

    /**
     * 일괄 처리의 건별 트랜잭션을 위해 자기 자신의 프록시를 lazy 주입한다.
     * 생성자 자체에 self-reference 를 넣으면 순환 의존이 되므로 setter 주입을 사용한다.
     * 단위 테스트가 생성자 주입 의존만 넘기는 케이스를 보호하기 위해서이기도 하다 — bulkUpdateStatus 만
     * 본 의존이 필요하고 그 외 진입점에서는 NPE 위험이 없다.
     */
    @Autowired
    private ObjectProvider<ApplicationService> selfProvider;

    /** 일괄 상태 변경의 묶음 처리만 쓴다 — 필드로 받는 까닭은 위와 같다. */
    @Autowired
    private TransactionTemplate transactionTemplate;
    @Autowired
    private EntityManager entityManager;

    @Override
    @Transactional
    public Long submit(SubmitApplicationCommand submitApplicationCommand) {
        // 질문 정의를 읽기 전에 폼을 공유 잠금해, 읽는 도중 질문이 교체되어
        // 답변이 사라진 질문 id 를 참조하게 되는 경합을 막는다 (질문 변경은 배타 잠금).
        recruitmentRepository.lockFormForSubmission(submitApplicationCommand.recruitmentId());

        EligibilityTarget eligibilityTarget = validateEligibility(
                submitApplicationCommand.userId(), submitApplicationCommand.recruitmentId());
        Recruitment recruitment = eligibilityTarget.recruitment();

        // 정확히 하나의 통로만 채워져 있음은 SubmitApplicationCommand 컴팩트 생성자가 이미 보장한다.
        List<ApplicationAnswer> resolvedAnswers = submitApplicationCommand.answerItems() != null
                ? submitApplicationCommand.answerItems().stream()
                        .map(answerItem -> new ApplicationAnswer(answerItem.questionId(), answerItem.values()))
                        .toList()
                : resolveLegacyAnswers(recruitment, submitApplicationCommand.answers());
        ApplicationAnswerValidator.validateAnswersAgainstForm(questionsOf(recruitment), resolvedAnswers);

        Application application =
                Application.submit(recruitment, eligibilityTarget.user(), resolvedAnswers);
        Long savedApplicationId;
        try {
            savedApplicationId = applicationRepository.save(application).getId();
            // 사전 중복 체크(existsBy...)와 INSERT 사이의 동시 제출 경합은 partial unique 인덱스가 막는다.
            // 명시적 flush 로 커밋이 아닌 현재 트랜잭션 안에서 충돌을 잡아, 순차 중복 제출과 동일한
            // 사용자 메시지(DuplicateApplicationException)로 변환한다.
            applicationRepository.flush();
        } catch (DataIntegrityViolationException racedSubmission) {
            if (!isApplicationDuplicate(racedSubmission)) {
                throw racedSubmission;
            }
            throw new ApplicationDomainException.DuplicateApplicationException();
        }

        applicationDraftService.discard(submitApplicationCommand.userId(), submitApplicationCommand.recruitmentId());
        // 운영진 접수 알림 — 리스너가 AFTER_COMMIT 에 돌아 롤백된 제출은 알리지 않는다.
        eventPublisher.publishEvent(new ApplicationSubmittedEvent(
                savedApplicationId, recruitment.getId(), recruitment.getClub().getId(),
                submitApplicationCommand.userId(), recruitment.getTitle(), LocalDate.now(clock)));
        return savedApplicationId;
    }

    @Override
    public void checkEligibility(Long userId, Long recruitmentId) {
        validateEligibility(userId, recruitmentId);
    }

    /**
     * 지원 사전 가드의 단일 소스. checkEligibility(사전 확인)와 submit(최종 검증)이
     * 이 메서드만 호출한다 — 검증 로직을 두 곳에 두는 것을 금지한다 (스펙 §1.2).
     * 사전 확인 통과 후 제출 사이에 상태가 변해도(TOCTOU) submit 이 같은 메서드를
     * 다시 통과하므로 최종 일관성이 보장된다.
     */
    private EligibilityTarget validateEligibility(Long userId, Long recruitmentId) {
        Recruitment recruitment = recruitmentRepository.findById(recruitmentId)
                .orElseThrow(RecruitmentException.RecruitmentNotFoundException::new);

        // 비공개 상태 동아리의 모집에는 지원할 수 없다 — 존재 은닉을 위해 404 (공개 상세와 동일 의미론).
        if (!recruitment.getClub().getStatus().isPubliclyVisible()) {
            throw new RecruitmentException.RecruitmentNotFoundException();
        }

        // 마감 판정은 KST(seoulClock) 기준 — prod JVM 은 UTC 라 무클럭 now() 는 자정~09시 사이 하루 늦게 마감된다.
        LocalDate today = LocalDate.now(clock);
        if (!recruitment.isEffectivelyOpen(today)) {
            throw new ApplicationDomainException.RecruitmentClosedException();
        }

        // 시작일 도래 검사 — isEffectivelyOpen 은 진행 중 그룹 축(startDate 무관)이라 모집예정(UPCOMING)을 통과시킨다.
        // 두 검사를 합치면 RecruitmentPredicates.availableToday 와 같은 "오늘 지원 가능" 축이 된다.
        if (recruitment.getStartDate().isAfter(today)) {
            throw new RecruitmentException.RecruitmentNotStartedException();
        }

        if (recruitment.getApplicationMode() == ApplicationMode.EXTERNAL) {
            throw new ApplicationDomainException.ExternalFormSubmitException();
        }

        User user = userRepository.findById(userId)
                .orElseThrow(UserException.UserNotFoundException::new);

        if (applicationRepository.existsByRecruitmentIdAndUserId(recruitment.getId(), user.getId())) {
            throw new ApplicationDomainException.DuplicateApplicationException();
        }

        validateClubMembershipPolicy(recruitment, user);

        return new EligibilityTarget(recruitment, user);
    }

    /** validateEligibility 통과 결과 — submit 이 후속 저장에 재사용한다. */
    private record EligibilityTarget(Recruitment recruitment, User user) {}

    @Override
    public List<ApplicationSummaryQuery> getMyApplications(Long userId, Set<ApplicationStatus> statuses) {
        List<Application> applications =
                applicationRepository.findByUserIdAndStatusInOrderByCreatedAtDesc(userId, statuses);
        if (applications.isEmpty()) {
            return List.of();
        }

        // 응답 카드의 nested interview 채움용 batch lookup — application 별 개별 쿼리(N+1) 회피.
        // 확정(SCHEDULED) 라운드의 ASSIGNED schedule 만 interview 로 채워지고 (location 은 nullable — round.location 이
        // 비어 있어도 노출, Codex review BE-3), 확정 전 초안·CANCELLED·미배정은 null 로 응답한다.
        Map<Long, AssignedInterviewSlot> confirmedByApplicationId = interviewAssignmentQueryService
                .findConfirmedByApplicationIds(applications.stream().map(Application::getId).toList());

        return applications.stream()
                .map(application -> ApplicationSummaryQuery.from(
                        application,
                        toAssignedInterviewQuery(confirmedByApplicationId.get(application.getId()))))
                .toList();
    }

    @Override
    public MyApplicationDetailQuery getMyApplicationDetail(Long applicationId, Long currentUserId) {
        // 모집·동아리를 함께 읽는다 — 폐쇄된 동아리(삭제된 모집)의 지원은 조인에서 빠져, 목록에서 빠지듯 상세·철회도 404 다
        // (지원만 읽으면 삭제된 모집 프록시를 초기화하다 EntityNotFoundException 으로 500).
        Application application = applicationRepository.findWithRecruitmentAndClubById(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        if (!application.getUser().getId().equals(currentUserId)) {
            throw new ApplicationDomainException.ForbiddenApplicationAccessException();
        }

        // 지원자 stepper 의 Step 3 sub-state 분기를 위해 면접 진행 상황을 derived 필드로 노출한다.
        // - interviewAvailabilityCount: 본인이 제출한 면접 가능 시간 개수
        // - interview: 확정(SCHEDULED) 라운드의 배정 면접 (location 이 null 이어도 객체로 노출, 확정 전 초안·미배정은 null)
        // - availabilityDeadline: 지원자에게 보이는 라운드의 마감 시각.
        //   isVisibleToApplicant 술어(DRAFT 제외)를 사용해 발송 전 라운드 정보가 새지 않는다 (스펙 §5.4·§9.3).
        // useInterview=false 모집은 면접 관련 레포지토리 호출 자체를 생략한다.
        if (!application.getRecruitment().isUseInterview()) {
            return MyApplicationDetailQuery.fromAll(application, 0, null, null);
        }

        ApplicantInterviewProgress interviewProgress =
                interviewAssignmentQueryService.findApplicantProgress(applicationId);

        return MyApplicationDetailQuery.fromAll(
                application,
                interviewProgress.availabilityCount(),
                toAssignedInterviewQuery(interviewProgress.assigned()),
                interviewProgress.availabilityDeadline());
    }

    @Override
    @Transactional
    public void withdraw(Long applicationId, Long currentUserId) {
        // 상세와 같은 조회 — 폐쇄된 동아리의 지원은 404 다.
        Application application = applicationRepository.findWithRecruitmentAndClubById(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        if (!application.getUser().getId().equals(currentUserId)) {
            throw new ApplicationDomainException.ForbiddenApplicationAccessException();
        }
        // 마감된 모집의 지원은 아카이브 데이터라 철회로 사라지지 않는다. 상태 가드보다 앞에 두어
        // "심사 중에만 철회 가능" 대신 마감 사실을 우선 안내한다 (모집은 위 조회에서 함께 읽어 추가 SELECT 없음).
        if (ClosedRecruitmentPolicy.isClosed(application.getRecruitment())) {
            throw new ApplicationDomainException.CannotWithdrawClosedRecruitmentException();
        }
        // 운영진이 아직 결정을 내리지 않은 동안(SUBMITTED·ON_HOLD)에만 학생이 스스로 철회할 수 있다.
        // ON_HOLD 는 지원자에게 SUBMITTED 와 구분되지 않는 상태이므로(스펙 §1-1) 철회 가능 여부도 같아야 한다.
        if (application.getStatus() != ApplicationStatus.SUBMITTED
                && application.getStatus() != ApplicationStatus.ON_HOLD) {
            throw new ApplicationDomainException.CannotWithdrawApplicationException();
        }
        // 소프트 삭제(@SQLDelete). 부분 유니크 인덱스(WHERE deleted_at IS NULL) 덕에 같은 공고 재지원이 가능하다.
        applicationRepository.delete(application);
        // 운영진이 동시에 상태를 전이하면 @Version 불일치로 soft-delete UPDATE 가 0 row → 충돌.
        // 명시적 flush 로 트랜잭션 안에서 잡아 친절한 409 로 변환한다 (updateStatus 와 동일 패턴).
        try {
            applicationRepository.flush();
        } catch (ObjectOptimisticLockingFailureException concurrentUpdate) {
            throw new ApplicationDomainException.ConcurrentStatusUpdateException();
        }
    }

    @Override
    public List<ApplicantQuery> getApplicants(Long recruitmentId, Long currentUserId, ApplicantSearchCondition condition) {
        Recruitment recruitment = recruitmentRepository.findById(recruitmentId)
                .orElseThrow(RecruitmentException.RecruitmentNotFoundException::new);
        clubAuthService.requireManagerOrHidden(currentUserId, recruitment.getClub().getId(),
                RecruitmentException.RecruitmentNotFoundException::new);

        return applicationRepository.searchApplicants(recruitmentId, currentUserId, condition).stream()
                .map(ApplicantQuery::of)
                .toList();
    }

    @Override
    public ApplicantDetailQuery getApplicantDetail(Long applicationId, Long currentUserId) {
        // 인가를 데이터 페치보다 먼저 수행한다. 비인가 요청이 지원자 개인정보(전화번호 등)를
        // 메모리에 올리지 않도록, 소속 동아리 ID 만 가볍게 조회해 운영진 권한을 먼저 확인한 뒤 전체를 페치한다.
        Long clubId = applicationRepository.findClubIdByApplicationId(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        clubAuthService.requireManagerOrHidden(currentUserId, clubId, ApplicationDomainException.ApplicationNotFoundException::new);

        // 경량 조회→인가 사이에 동시 soft-delete 가 일어난 경우에만 비어 있을 수 있으며, 404 응답이 안전하다.
        Application application = applicationRepository.findWithRecruitmentAndClubById(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);

        List<ApplicationStatusHistory> historyRows =
                applicationStatusHistoryRepository.findByApplicationIdOrderByCreatedAtDesc(applicationId);
        List<ApplicationEvaluation> evaluations =
                applicationEvaluationRepository.findByApplicationIdWithEvaluator(applicationId);

        // 운영진 상세 카드에 노출할 "지원자가 선택한 면접 가능시간 + 현재 배정 슬롯 + 배정 면접 일정 + 라운드 요약".
        // useInterview=false 모집은 면접 도메인 자체가 없으므로 추가 쿼리 호출 자체를 생략하고
        // 빈 리스트 / null 로 응답한다 (getMyApplicationDetail 의 useInterview 가드 패턴과 동일).
        List<ApplicantDetailQuery.AvailabilityItem> interviewAvailabilities;
        ApplicantDetailQuery.AvailabilityItem assignedSlot;
        AssignedInterviewQuery interview;
        ApplicantDetailQuery.InterviewRoundBriefQuery interviewRoundBrief;
        if (application.getRecruitment().isUseInterview()) {
            // interview 도메인은 자체 표현으로 반환하고, application 도메인이 자기 표현으로 매핑한다.
            // 배정 슬롯과 배정 면접은 같은 조회 결과에서 나와 두 표현으로 나눠 담긴다.
            ManagerInterviewSnapshot interviewSnapshot =
                    interviewAssignmentQueryService.findManagerSnapshot(applicationId);
            interviewAvailabilities = interviewSnapshot.availabilities().stream()
                    .map(window -> new ApplicantDetailQuery.AvailabilityItem(
                            window.slotId(), window.startTime(), window.endTime()))
                    .toList();
            AssignedInterviewSlot assignedInterviewSlot = interviewSnapshot.assigned();
            assignedSlot = assignedInterviewSlot == null ? null
                    : new ApplicantDetailQuery.AvailabilityItem(assignedInterviewSlot.slotId(),
                            assignedInterviewSlot.startTime(), assignedInterviewSlot.endTime());
            interview = toAssignedInterviewQuery(assignedInterviewSlot);
            interviewRoundBrief = toInterviewRoundBriefQuery(interviewSnapshot.roundBrief());
        } else {
            interviewAvailabilities = List.of();
            assignedSlot = null;
            interview = null;
            interviewRoundBrief = null;
        }

        return ApplicantDetailQuery.fromAll(application, historyRows, evaluations, currentUserId,
                interviewAvailabilities, assignedSlot, interview, interviewRoundBrief);
    }

    /**
     * 열람 감사를 같은 트랜잭션에 남기므로 조회지만 쓰기 트랜잭션이다 — 클래스 레벨 readOnly 를 메서드에서 덮는다
     * (readOnly 로 두면 실제 PG 에서 INSERT 가 거부된다. GeneralClubMemberQueryService.getMemberPhone 전례).
     * 인가 순서는 getApplicantDetail 과 같다 — 경량 clubId 조회 → 운영진 확인 → 그 뒤에야 지원서(개인정보)를 올린다.
     */
    @Override
    @Transactional
    public String getApplicantPhone(Long applicationId, Long currentUserId) {
        Long clubId = applicationRepository.findClubIdByApplicationId(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        clubAuthService.requireManagerOrHidden(currentUserId, clubId, ApplicationDomainException.ApplicationNotFoundException::new);
        // 인가 뒤·감사 기록 앞 — 권한 없는 요청은 창을 소모하지 않고, 429 는 열람이 없었으므로 감사 행도 남기지 않는다.
        // 부원 번호 열람과 같은 창을 공유한다(열람 총량 기준). 창 비교만 하므로 clock 의 regime 은 결과에 영향이 없다.
        phoneRevealRateLimiter.assertAndRecord(currentUserId, LocalDateTime.now(clock));

        // 상세 조회와 같은 가시성 쿼리(user JOIN FETCH) — 탈퇴한 지원자의 지원서는 지연 로딩 예외 대신 404 로 답한다.
        Application application = applicationRepository.findWithRecruitmentAndClubById(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        Long applicantUserId = application.getUser().getId();
        // 개인정보 원본 열람은 그 자체가 감사 대상 행위다. 번호 값은 절대 남기지 않는다.
        log.info("applicant phone view: clubId={}, actorUserId={}, applicationId={}, targetUserId={}",
                clubId, currentUserId, applicationId, applicantUserId);
        clubAuditEventRepository.save(ClubAuditEvent.memberPiiAccess(
                ClubAuditEventType.APPLICANT_PHONE_VIEWED, clubId, currentUserId,
                AuditDetailJson.of(Map.of("applicationId", applicationId, "userId", applicantUserId))));
        return application.getUser().getPhone();
    }

    @Override
    @Transactional
    public void updateStatus(UpdateApplicationStatusCommand updateApplicationStatusCommand) {
        Long applicationId = updateApplicationStatusCommand.applicationId();
        // 인가 먼저 — getApplicantDetail 과 같은 순서(경량 clubId 조회 → 운영진 확인 → 지원서). 폐쇄된 동아리(삭제된 모집)의
        // 지원은 clubId 조회의 조인에서 빠져 404 다(지원부터 읽으면 권한 확인 전에 삭제된 모집 프록시를 초기화하다 500).
        Long clubId = applicationRepository.findClubIdByApplicationId(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        // 반환된 ClubMember 를 그대로 받아 아래 운영진 승급 게이트의 역할 판정에 쓴다 — 추가 조회 없음.
        ClubMember actor = clubAuthService.requireManagerOrHidden(
                updateApplicationStatusCommand.currentUserId(),
                clubId,
                ApplicationDomainException.ApplicationNotFoundException::new);
        Application application = applicationRepository.findById(applicationId)
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        // 지원자 생존은 users 행 잠금이 판정한다(#1144 전례) — 목록·상세는 탈퇴자를 숨기지만 오래된 화면·일괄 처리는 id 로 닿고,
        // 지원자 연관은 미초기화 프록시라 @SQLRestriction 을 거치지 않는다. 잠금 조회는 탈퇴와 직렬화되고 탈퇴가 커밋됐으면 빈 결과다.
        userRepository.findByIdForUpdate(application.getUser().getId())
                .orElseThrow(ApplicationDomainException.ApplicationNotFoundException::new);
        // 마감된 모집은 아카이브라 새 활동은 막지만, 남은 지원서의 최종 결과 확정만은 허용한다 —
        // 아무도 처리할 수 없으면 지원자는 결과를 못 받고 운영진도 손댈 수 없는 교착이 된다.
        // 벌크는 묶음 처리(changeLocked)가 같은 정책을 부르고, 막힌 건은 이 메서드를 경유해 실패 사유가 failures[] 로 전파된다.
        // 판정은 raw status 기준 — 마감일이 지나도 수동 마감 전이면 심사 진행 중이라 전 기능이 열려 있다.
        Recruitment recruitment = application.getRecruitment();
        ClosedRecruitmentPolicy.requireFinalizingOnly(recruitment, updateApplicationStatusCommand.status());

        // 운영진 승급은 회장의 결정이다 — 직접 경로(GeneralClubMemberCommandService.updateRole)가
        // requireLeader 인 것과 등급을 맞춘다. 모집을 경유한다고 등급이 내려가지는 않는다.
        // 합격(ACCEPTED)만 본다: 나머지 전이는 club_members.role 을 건드리지 않는다.
        // 조건 순서(status → targetRole → actor 역할)는 값싼 판정을 앞에 두어, 대다수인 부원 모집·비합격
        // 전이가 enum 비교 한 번으로 빠져나가게 한다.
        // 마감 모집 계약(409)의 우선순위를 유지하려고 requireFinalizingOnly 뒤에 두고,
        // 상태 전이·이력이 먼저 기록되지 않도록 applicationStatusChanger.change 앞에 둔다.
        if (updateApplicationStatusCommand.status() == ApplicationStatus.ACCEPTED
                && recruitment.getTargetRole() == TargetRole.OFFICER
                && actor.getRole() != ClubMemberRole.LEADER) {
            throw new RecruitmentException.OfficerTargetRequiresLeaderException();
        }

        // 전이와 이력 기록은 ApplicationStatusChanger 한 곳에서만 조립한다.
        // 변경 주체 조회는 전이가 FSM 에 막히면 필요 없는 왕복이라 Supplier 로 넘겨 전이 성공 이후로 미룬다.
        applicationStatusChanger.change(
                application,
                updateApplicationStatusCommand.status(),
                recruitment.isUseInterview(),
                ClosedRecruitmentPolicy.isClosed(recruitment),
                () -> userRepository.findById(updateApplicationStatusCommand.currentUserId())
                        .orElseThrow(UserException.UserNotFoundException::new));

        // 합격 처리 시 지원자를 모집의 targetRole 에 맞춰 동아리 회원으로 자동 등록한다.
        // upgrade-or-insert 와 동시 등록 경합 처리는 ClubMemberEnrollmentService 가 단독으로 책임진다.
        // 지원 승인 경로는 기수를 부여하지 않으므로 generation 은 null 로 넘긴다.
        if (updateApplicationStatusCommand.status() == ApplicationStatus.ACCEPTED) {
            clubMemberEnrollmentService.enroll(
                    application.getRecruitment().getClub(),
                    application.getUser(),
                    application.getRecruitment().getTargetRole().toClubMemberRole(),
                    null);
        }

        // Optimistic Lock 충돌은 커밋 시 발생해 GlobalExceptionHandler 의 fallthrough 로 빠진다.
        // 명시적 flush 로 현재 트랜잭션 안에서 잡아 도메인 예외(409) 로 변환해야
        // bulkUpdateStatus 의 ApplicationException 분기에 정확한 사용자 메시지가 실린다.
        try {
            applicationRepository.flush();
        } catch (ObjectOptimisticLockingFailureException concurrentUpdate) {
            throw new ApplicationDomainException.ConcurrentStatusUpdateException();
        }

        // 결과를 정하면 진행 중 면접 라운드에 남을 이유가 없다 — 남으면 응답 미수집·자동 배정·재초대가 그 사람을 계속 센다.
        // flush 뒤에 불러야 잠금 순서가 응답 API 와 같은 지원서 → 멤버다.
        if (updateApplicationStatusCommand.status().isTerminal()) {
            interviewAssignmentService.releaseOnResultDecided(List.of(applicationId));
        }
    }

    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public BulkUpdateApplicationStatusResult bulkUpdateStatus(BulkUpdateApplicationStatusCommand bulkCommand) {
        // 입력 ID 중복은 클라이언트 실수 보호 차원에서 제거하되 순서는 유지한다.
        Set<Long> uniqueIds = new LinkedHashSet<>(bulkCommand.applicationIds());

        // 먼저 한 트랜잭션에서 묶어 바꾼다. 거기서 바뀌지 않은 건(규칙에 막힌 건, 묶음이 통째로 실패한 경우의 전 건)은 아래 건별 처리가
        // 이어받아, 부분 실패와 실패 사유는 묶기 전과 같다.
        BulkChange bulkChange = changeTogether(uniqueIds, bulkCommand);

        // 건별 트랜잭션을 얻기 위해 자기 자신의 프록시를 통해 updateStatus 를 호출한다.
        // 본 메서드는 @Transactional(NOT_SUPPORTED) 로 클래스 레벨 readOnly TX 를 일시중단하므로
        // 각 self.updateStatus(...) 가 REQUIRED 로 신규 쓰기 TX 를 연다.
        ApplicationService self = selfProvider.getObject();

        int updated = 0;
        List<BulkUpdateApplicationStatusResult.Failure> failures = new ArrayList<>();
        for (Long applicationId : uniqueIds) {
            try {
                if (bulkChange.overtakenIds().contains(applicationId)) {
                    throw new ApplicationDomainException.ConcurrentStatusUpdateException();
                }
                if (!bulkChange.changedIds().contains(applicationId)) {
                    self.updateStatus(new UpdateApplicationStatusCommand(
                            applicationId, bulkCommand.currentUserId(), bulkCommand.status()));
                }
                updated++;
            } catch (ApplicationException domainFailure) {
                // 미존재/타 클럽 권한없음은 열거 방지를 위해 일반 메시지로 합치고, 그 외(잘못된 전이·동시수정
                // 등 이미 권한이 확인된 사용자에게 정당한 정보)는 구체 메시지를 그대로 노출한다.
                String reason = isExistenceOrAuthorizationFailure(domainFailure)
                        ? BULK_ITEM_GENERIC_FAILURE
                        : domainFailure.getMessage();
                failures.add(new BulkUpdateApplicationStatusResult.Failure(applicationId, reason));
            } catch (AccessDeniedException authorizationFailure) {
                // 운영진 역할 부족 — 존재/소속 정보가 새지 않도록 미존재·비멤버와 동일한 일반 메시지로 응답한다
                // (시스템 오류가 아니므로 warn 로그도 남기지 않는다).
                failures.add(new BulkUpdateApplicationStatusResult.Failure(
                        applicationId, BULK_ITEM_GENERIC_FAILURE));
            } catch (RuntimeException unexpected) {
                // 시스템성 실패 — 로그는 남기되 응답에는 일반화된 메시지로 노출한다.
                log.warn("[일괄 상태 변경 실패] applicationId={}, target={}",
                        applicationId, bulkCommand.status(), unexpected);
                failures.add(new BulkUpdateApplicationStatusResult.Failure(
                        applicationId, "일시적 오류로 처리하지 못했습니다."));
            }
        }
        return new BulkUpdateApplicationStatusResult(updated, failures);
    }

    /** 묶음 처리에서 바뀐 지원서와, 잠그는 사이 다른 처리가 먼저 바꿔 건드리지 않은 지원서. 둘 다 아니면 건별 처리로 넘어간다. */
    private record BulkChange(Set<Long> changedIds, Set<Long> overtakenIds) {
        private static final BulkChange NONE = new BulkChange(Set.of(), Set.of());
    }

    /**
     * 건별 처리는 1명당 DB 를 12번 넘게 오가, 수백 명이면 화면의 10초 제한을 넘긴다. 같은 일을 한 트랜잭션에서 묶어 왕복을 줄인다.
     * 실패하면 아무것도 저장하지 않고 빈 결과를 돌려준다 — 건별 처리가 전 건을 처음부터 다시 한다.
     */
    private BulkChange changeTogether(Set<Long> applicationIds, BulkUpdateApplicationStatusCommand bulkCommand) {
        try {
            List<StatusChangeTargetRow> targets = applicationRepository.findStatusChangeTargets(applicationIds);
            // 화면은 한 모집의 지원자만 보낸다 — 모집이 섞인 요청은 묶지 않는다.
            if (targets.stream().map(StatusChangeTargetRow::getRecruitmentId).distinct().count() != 1) {
                return BulkChange.NONE;
            }
            clubAuthService.requireManagerOrHidden(bulkCommand.currentUserId(), targets.getFirst().getClubId(),
                    ApplicationDomainException.ApplicationNotFoundException::new);
            return transactionTemplate.execute(transaction -> changeLocked(applicationIds, targets, bulkCommand));
        } catch (ApplicationException | AccessDeniedException blocked) {
            return BulkChange.NONE; // 사유는 건별 처리가 만든다.
        } catch (RuntimeException unexpected) {
            log.warn("[일괄 상태 변경 묶음 실패 — 건별로 다시 처리] applicationIds={}, target={}",
                    applicationIds, bulkCommand.status(), unexpected);
            return BulkChange.NONE;
        }
    }

    /** 규칙과 잠금 순서(지원자 → 지원서 → 라운드 멤버)는 updateStatus 와 같다. 여러 행을 잡으므로 각각 번호 순으로 잠근다. */
    private BulkChange changeLocked(Set<Long> applicationIds, List<StatusChangeTargetRow> targets,
                                    BulkUpdateApplicationStatusCommand bulkCommand) {
        ApplicationStatus newStatus = bulkCommand.status();
        entityManager.unwrap(Session.class).setJdbcBatchSize(BULK_UPDATE_BATCH_SIZE); // 이 트랜잭션의 세션에만 적용된다.
        // 탈퇴한 지원자와 그사이 취소된 지원서는 잠금 조회에서 빠진다.
        Set<Long> livingApplicantIds = userRepository
                .findAllByIdInForUpdate(targets.stream().map(StatusChangeTargetRow::getApplicantId).toList()).stream()
                .map(User::getId)
                .collect(Collectors.toSet());
        Map<Long, Application> lockedApplicationById = applicationRepository
                .findAllByIdInForStatusChange(targets.stream()
                        .filter(target -> livingApplicantIds.contains(target.getApplicantId()))
                        .map(StatusChangeTargetRow::getApplicationId)
                        .toList()).stream()
                .collect(Collectors.toMap(Application::getId, Function.identity()));
        if (lockedApplicationById.isEmpty()) {
            return BulkChange.NONE;
        }
        Recruitment recruitment = lockedApplicationById.values().iterator().next().getRecruitment();
        ClosedRecruitmentPolicy.requireFinalizingOnly(recruitment, newStatus);
        if (newStatus == ApplicationStatus.ACCEPTED && recruitment.getTargetRole() != TargetRole.MEMBER) {
            return BulkChange.NONE; // 운영진 승급은 회장 확인이 붙는 드문 일이라 건별 처리에 맡긴다.
        }

        // 잠금을 기다리는 사이 version 이 바뀌었으면 단건의 낙관적 잠금 충돌과 같은 경우다 — 먼저 바꾼 결과를 덮지 않는다.
        Map<Long, Long> versionBeforeLockById = targets.stream()
                .collect(Collectors.toMap(StatusChangeTargetRow::getApplicationId, StatusChangeTargetRow::getVersion));
        Set<Long> overtakenIds = lockedApplicationById.values().stream()
                .filter(application -> !application.getVersion().equals(versionBeforeLockById.get(application.getId())))
                .map(Application::getId)
                .collect(Collectors.toSet());

        // 이력과 부원 목록(등록 시각 순)의 순서가 건별 처리와 같도록 요청 순서로 바꾼다.
        List<Application> changedApplications = applicationStatusChanger.changeAll(
                applicationIds.stream()
                        .filter(applicationId -> !overtakenIds.contains(applicationId))
                        .map(lockedApplicationById::get)
                        .filter(Objects::nonNull)
                        .toList(),
                newStatus, recruitment.isUseInterview(), ClosedRecruitmentPolicy.isClosed(recruitment),
                bulkCommand.currentUserId());
        List<Long> changedIds = changedApplications.stream().map(Application::getId).toList();
        if (newStatus == ApplicationStatus.ACCEPTED) {
            clubMemberEnrollmentService.enrollAllAsMembers(
                    recruitment.getClub(), changedApplications.stream().map(Application::getUser).toList());
        }
        if (newStatus.isTerminal() && !changedIds.isEmpty()) {
            interviewAssignmentService.releaseOnResultDecided(changedIds);
        }
        return new BulkChange(Set.copyOf(changedIds), overtakenIds);
    }

    // 지원서 미존재와 타 클럽 권한없음만 일반 메시지로 합칠 대상으로 분류한다(메시지 문자열이 아닌
    // 예외 타입으로 판별 — 향후 메시지 변경에도 안전). 역할 부족(AccessDeniedException)은
    // ApplicationException 이 아니므로 별도 catch 에서 같은 일반 메시지로 처리한다.
    private static boolean isExistenceOrAuthorizationFailure(ApplicationException domainFailure) {
        return domainFailure instanceof ApplicationDomainException.ApplicationNotFoundException
                || domainFailure instanceof ClubMemberException.NotAMember;
    }

    /**
     * 동아리 폐쇄에 딸린 일괄 거절. 단건 반려와 똑같이 ApplicationStatusChanger 를 경유해 상태 이력을 남긴다
     * (2026-08-23 정책 확정). 지원자가 받는 결과는 어느 경로든 같은 "불합격"인데 이력만 비어 있으면
     * 지원자 상세의 상태 이력이 그 결과를 설명하지 못한다 — 상태 이력 없이 끝나는 전이는 이제 없다.
     * 이력 주체는 폐쇄를 실행한 총동연 관리자다.
     */
    @Override
    @Transactional
    public void rejectActiveOnClubClosure(List<Long> recruitmentIds, Long actorAdminUserId) {
        if (recruitmentIds.isEmpty()) {
            return;
        }
        rejectAllByAdmin(applicationRepository
                .findByRecruitmentIdInAndStatusIn(recruitmentIds, ApplicationStatus.activeSet()), actorAdminUserId);
    }

    /**
     * 운영 중단 동아리 남은 미결 정리(스펙 §4-1) — 폐쇄와 같은 일괄 불합격 루프를 쓰고, 지원자 화면이 "최종 불합격" 대신
     * "선발 종료"를 보이도록 표시 칸을 남긴다. 폐쇄는 남기지 않는다 — 폐쇄된 동아리의 지원은 내 지원에서 빠진다.
     */
    @Override
    @Transactional
    public int rejectActiveOnClubDeactivation(Long clubId, Long actorAdminUserId) {
        List<Application> applications =
                applicationRepository.findByClubIdAndStatusIn(clubId, ApplicationStatus.activeSet());
        rejectAllByAdmin(applications, actorAdminUserId);
        // 표시는 불합격 전이 뒤에만 남길 수 있다(markEndedByClubDeactivation 이 상태를 확인한다) — 같은 트랜잭션이라 한 번에 flush 된다.
        applications.forEach(Application::markEndedByClubDeactivation);
        return applications.size();
    }

    /** 폐쇄·운영 중단 정리가 공유하는 총동연 일괄 불합격 — 건마다 상태 이력이 남고 주체는 실행한 총동연이다. */
    private void rejectAllByAdmin(List<Application> applications, Long actorAdminUserId) {
        if (applications.isEmpty()) {
            return;
        }

        // 이력 주체는 전 건이 같은 실행자(폐쇄·정리를 실행한 총동연)라 한 번만 조회해 재사용한다. Changer 가 주체를 Supplier 로
        // 받는 것은 FSM 에 막히는 전이에서 쓸데없는 주체 조회를 피하려는 것인데, 여기서는 전이 대상이
        // 하나라도 있으면 어차피 필요한 조회이고(대상이 없으면 위에서 반환) 전이 자체가 FSM 상 항상
        // 허용되므로(active → REJECTED), 선조회가 그 지연 목적과 어긋나지 않는다.
        User adminActor = userRepository.findById(actorAdminUserId)
                .orElseThrow(UserException.UserNotFoundException::new);
        for (Application application : applications) {
            // recruitmentClosed=false — 기존 2인자 transitionTo 도 내부에서 false 를 넘겼고,
            // active → REJECTED 는 면접 사용·마감 여부와 무관하게 허용돼 전이 동작은 그대로다.
            applicationStatusChanger.change(application, ApplicationStatus.REJECTED,
                    application.getRecruitment().isUseInterview(), false, () -> adminActor);
        }
    }

    @Override
    public ApplicantNeighborsQuery getNeighbors(Long recruitmentId, Long applicationId, Long currentUserId,
                                                 ApplicantSearchCondition condition) {
        Recruitment recruitment = recruitmentRepository.findById(recruitmentId)
                .orElseThrow(RecruitmentException.RecruitmentNotFoundException::new);
        clubAuthService.requireManagerOrHidden(currentUserId, recruitment.getClub().getId(),
                RecruitmentException.RecruitmentNotFoundException::new);
        return applicationRepository.findNeighbors(recruitmentId, applicationId, condition);
    }

    /**
     * interview 도메인 표현 → 응답 DTO 의 nested {@code interview} 표현 매핑.
     * 보여 줄 배정이 없으면 {@code null} 을 그대로 흘려보낸다 — 미배정·CANCELLED 만 있는 경우와,
     * 지원자 경로(내 지원 목록·상세)에서 확정(SCHEDULED) 라운드가 아닌 초안 배정이 여기에 든다.
     * location 이 null 이어도 배정 자체는 노출한다 (Codex review BE-3).
     */
    private static AssignedInterviewQuery toAssignedInterviewQuery(AssignedInterviewSlot assignedInterviewSlot) {
        return assignedInterviewSlot == null ? null
                : new AssignedInterviewQuery(assignedInterviewSlot.startTime(),
                        assignedInterviewSlot.endTime(), assignedInterviewSlot.location());
    }

    /** interview 도메인 표현 → 운영진 상세의 라운드 요약 표현 매핑. 멤버십이 없으면 null (= 대기열/선정 전). */
    private static ApplicantDetailQuery.InterviewRoundBriefQuery toInterviewRoundBriefQuery(
            InterviewRoundBrief interviewRoundBrief) {
        return interviewRoundBrief == null ? null
                : new ApplicantDetailQuery.InterviewRoundBriefQuery(
                        interviewRoundBrief.roundId(),
                        interviewRoundBrief.title(),
                        interviewRoundBrief.roundStatus(),
                        interviewRoundBrief.memberStatus(),
                        interviewRoundBrief.unresponded(),
                        interviewRoundBrief.alternativeAvailabilityText());
    }

    /**
     * 동시 제출로 인한 application 중복 삽입 only true.
     * 향후 application 에 새 unique / CHECK / FK 가 추가되어도 그 위반은 그대로 위로 전파된다.
     */
    private static boolean isApplicationDuplicate(DataIntegrityViolationException exception) {
        return PostgresConstraintViolations.isUniqueViolationOf(exception, APPLICATION_UNIQUE_CONSTRAINT);
    }

    /**
     * 모집 대상 역할별 지원 자격을 검증한다.
     * - MEMBER 모집: 해당 동아리에 소속된 사용자(역할 무관) 는 재지원 불가. 다른 동아리 소속은 영향 없음.
     * - OFFICER 모집: 해당 동아리의 MEMBER 만 지원 가능. 멤버십 없음은 차단,
     *   이미 OFFICER/LEADER 인 사용자도 재지원 차단.
     * 소프트 삭제·비활성 멤버십은 SQLRestriction 으로 조회 자체에서 제외되므로 별도 처리하지 않는다.
     */
    private void validateClubMembershipPolicy(Recruitment recruitment, User user) {
        Long clubId = recruitment.getClub().getId();
        ClubMemberRole currentRole = clubMemberRepository.findByClubIdAndUserId(clubId, user.getId())
                .map(ClubMember::getRole)
                .orElse(null);

        switch (recruitment.getTargetRole()) {
            case MEMBER -> {
                if (currentRole != null) {
                    throw new ApplicationDomainException.AlreadyClubMemberException();
                }
            }
            case OFFICER -> {
                if (currentRole == null) {
                    throw new ApplicationDomainException.OfficerMembershipRequiredException();
                }
                if (currentRole != ClubMemberRole.MEMBER) {
                    throw new ApplicationDomainException.IneligibleOfficerApplicantException();
                }
            }
            default -> throw new IllegalStateException(
                    "지원 자격 정책이 정의되지 않은 모집 대상입니다: " + recruitment.getTargetRole());
        }
    }

    /** legacy string[] 답변을 위치 순으로 질문 id 에 매핑한다. TODO(legacy-questions-v1): 신 FE 전환 후 제거. */
    private List<ApplicationAnswer> resolveLegacyAnswers(Recruitment recruitment, List<String> legacyAnswers) {
        List<RecruitmentQuestion> questions = questionsOf(recruitment);
        List<String> answers = legacyAnswers == null ? List.of() : legacyAnswers;
        if (questions.size() != answers.size()) {
            throw new ApplicationDomainException.InvalidAnswersException();
        }
        return IntStream.range(0, questions.size())
                .mapToObj(index -> new ApplicationAnswer(
                        questions.get(index).id(), Collections.singletonList(answers.get(index))))
                .toList();
    }

    private List<RecruitmentQuestion> questionsOf(Recruitment recruitment) {
        RecruitmentForm form = recruitment.getForm();
        return form == null ? List.of() : form.getQuestions();
    }

}
