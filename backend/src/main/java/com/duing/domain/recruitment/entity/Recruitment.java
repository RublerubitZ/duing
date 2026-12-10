package com.duing.domain.recruitment.entity;

import com.duing.domain.club.entity.Club;
import com.duing.domain.recruitment.exception.RecruitmentException;
import com.duing.domain.recruitment.service.dto.command.UpdateRecruitmentCommand;
import com.duing.global.entity.BaseEntity;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.annotations.SQLRestriction;

@Getter
@Entity
@Table(name = "recruitment")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@SQLDelete(sql = "UPDATE recruitment SET deleted_at = NOW() WHERE id = ?")
@SQLRestriction("deleted_at IS NULL")
public class Recruitment extends BaseEntity {

    /** 모집 날짜의 허용 범위(양 끝 포함). 바꿀 때는 RecruitmentDateOutOfRangeException 문구도 함께 고친다. */
    public static final LocalDate MIN_RECRUITMENT_DATE = LocalDate.of(2000, 1, 1);
    public static final LocalDate MAX_RECRUITMENT_DATE = LocalDate.of(2100, 12, 31);

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "club_id", nullable = false)
    private Club club;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String content;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(nullable = false)
    private int capacity;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RecruitmentStatus status;

    /** 실제 종료 시각(V101). CLOSED 인데 비어 있으면 가입 링크는 사용 불가로 본다(fail-closed). */
    @Column(name = "closed_at")
    private LocalDateTime closedAt;

    /** 마감 경로(V141, #1583). 이전 마감·롤백 이미지가 닫은 행은 NULL — 화면은 아무것도 표시하지 않는다. */
    @Enumerated(EnumType.STRING)
    @Column(name = "closed_via", length = 30)
    private RecruitmentClosedVia closedVia;

    /** 마감한 사람 users.id(V141). 자동 마감·이전 마감은 NULL. 운영진·공개 응답에는 싣지 않는다(총동연 상세만 이름으로). */
    @Column(name = "closed_by")
    private Long closedById;

    @Enumerated(EnumType.STRING)
    @Column(name = "application_mode", nullable = false, length = 20)
    private ApplicationMode applicationMode;

    @Column(name = "external_form_url", length = 500)
    private String externalFormUrl;

    @Column(name = "use_interview", nullable = false)
    private boolean useInterview;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_role", nullable = false, length = 20)
    private TargetRole targetRole;

    @Column(name = "interview_start_date")
    private LocalDate interviewStartDate;

    @Column(name = "interview_end_date")
    private LocalDate interviewEndDate;

    @Column(name = "show_applicant_count", nullable = false)
    private boolean showApplicantCount;

    @OneToOne(mappedBy = "recruitment", fetch = FetchType.LAZY, cascade = CascadeType.ALL, orphanRemoval = true)
    private RecruitmentForm form;

    @Builder(access = AccessLevel.PRIVATE)
    private Recruitment(Club club, String title, String content, LocalDate startDate,
                        LocalDate endDate, int capacity, RecruitmentStatus status,
                        ApplicationMode applicationMode, String externalFormUrl,
                        boolean useInterview, TargetRole targetRole,
                        LocalDate interviewStartDate, LocalDate interviewEndDate,
                        boolean showApplicantCount) {
        this.club = club;
        this.title = title;
        this.content = content;
        this.startDate = startDate;
        this.endDate = endDate;
        this.capacity = capacity;
        this.status = status;
        this.applicationMode = applicationMode;
        this.externalFormUrl = externalFormUrl;
        this.useInterview = useInterview;
        this.targetRole = targetRole;
        this.interviewStartDate = interviewStartDate;
        this.interviewEndDate = interviewEndDate;
        this.showApplicantCount = showApplicantCount;
    }

    public static Recruitment create(Club club, String title, String content,
                                     LocalDate startDate, LocalDate endDate, int capacity) {
        return createWithOptions(club, title, content, startDate, endDate, capacity,
                ApplicationMode.SELF, null, false, TargetRole.MEMBER,
                null, null, false);
    }

    /**
     * 외부폼 / 면접 / targetRole 옵션을 지정해 모집 공고를 생성한다.
     * 외부폼 / 자체폼 분기 검증(externalFormUrl·questions) 은 호출 측에서 수행한다.
     */
    public static Recruitment createWithOptions(Club club, String title, String content,
                                                LocalDate startDate, LocalDate endDate, int capacity,
                                                ApplicationMode applicationMode, String externalFormUrl,
                                                boolean useInterview, TargetRole targetRole,
                                                LocalDate interviewStartDate,
                                                LocalDate interviewEndDate,
                                                boolean showApplicantCount) {
        requireDateInRange(startDate);
        requireDateInRange(endDate);
        if (endDate != null && endDate.isBefore(startDate)) {
            throw new IllegalArgumentException("모집 종료일은 시작일보다 빠를 수 없습니다.");
        }
        if (capacity <= 0) {
            throw new IllegalArgumentException("모집 인원은 1명 이상이어야 합니다.");
        }
        if (interviewStartDate != null && interviewEndDate != null
                && interviewEndDate.isBefore(interviewStartDate)) {
            throw new RecruitmentException.InvalidInterviewPeriodException();
        }
        return Recruitment.builder()
                .club(club)
                .title(title)
                .content(content)
                .startDate(startDate)
                .endDate(endDate)
                .capacity(capacity)
                .status(RecruitmentStatus.OPEN)
                .applicationMode(applicationMode)
                .externalFormUrl(externalFormUrl)
                .useInterview(useInterview)
                .targetRole(targetRole)
                .interviewStartDate(interviewStartDate)
                .interviewEndDate(interviewEndDate)
                .showApplicantCount(showApplicantCount)
                .build();
    }

    public void attachForm(RecruitmentForm recruitmentForm) {
        this.form = recruitmentForm;
    }

    public boolean isEffectivelyOpen(LocalDate today) {
        return isEffectivelyOpen(status, endDate, today);
    }

    /**
     * 스칼라 projection(공개 목록 조회)도 엔티티와 같은 판정을 쓰도록 정적으로 노출한다 —
     * 두 경로의 규칙이 갈리면 목록과 상세의 모집 중 표시가 어긋난다.
     */
    public static boolean isEffectivelyOpen(RecruitmentStatus status, LocalDate endDate, LocalDate today) {
        if (status != RecruitmentStatus.OPEN) {
            return false;
        }
        return endDate == null || !today.isAfter(endDate);
    }

    public void update(UpdateRecruitmentCommand command, List<RecruitmentQuestion> resolvedQuestions) {
        if (this.status == RecruitmentStatus.CLOSED) {
            throw new RecruitmentException.RecruitmentAlreadyClosedException();
        }
        // 실려 왔고 저장값과 다른 날짜만 검사한다 — 수정 폼은 기간을 늘 다시 보내므로, 같은 값 재전송까지 막으면
        // 범위 밖 레거시 행은 다른 필드도 고칠 수 없다(서비스의 과거 종료일 검사와 같은 '재전송 허용' 관례).
        // 첫 필드 변경보다 앞에 둬 엔티티를 일부만 바꾼 채 던지지 않는다.
        if (command.startDate() != null && !command.startDate().equals(this.startDate)) {
            requireDateInRange(command.startDate());
        }
        if (command.endDate() != null && !command.endDate().equals(this.endDate)) {
            requireDateInRange(command.endDate());
        }
        if (command.title() != null) {
            if (command.title().isBlank()) {
                throw new IllegalArgumentException("제목은 공백일 수 없습니다.");
            }
            this.title = command.title();
        }
        if (command.content() != null) {
            this.content = command.content();
        }
        LocalDate resolvedStartDate = command.startDate() != null ? command.startDate() : this.startDate;
        if (command.endDate() != null) {
            // 기존이 상시모집(endDate=null)이면 기간모집으로 전환 금지
            if (this.endDate == null) {
                throw new RecruitmentException.AlwaysOpenConversionNotAllowedException();
            }
            if (command.endDate().isBefore(resolvedStartDate)) {
                throw new RecruitmentException.InvalidRecruitmentPeriodException();
            }
            this.endDate = command.endDate();
        }
        if (command.startDate() != null) {
            if (this.endDate != null && this.endDate.isBefore(command.startDate())) {
                throw new RecruitmentException.InvalidRecruitmentPeriodException();
            }
            this.startDate = command.startDate();
        }
        if (command.capacity() != null) {
            this.capacity = command.capacity();
        }
        if (command.useInterview() != null) {
            this.useInterview = command.useInterview();
        }
        if (resolvedQuestions != null) {
            if (this.form == null) {
                throw new IllegalStateException("자체 폼이 없는 모집 공고에서 질문을 수정할 수 없습니다.");
            }
            this.form.replaceQuestions(resolvedQuestions);
        }
        if (command.interviewStartDate() != null || command.interviewEndDate() != null) {
            LocalDate resolvedInterviewStart = command.interviewStartDate() != null
                    ? command.interviewStartDate() : this.interviewStartDate;
            LocalDate resolvedInterviewEnd = command.interviewEndDate() != null
                    ? command.interviewEndDate() : this.interviewEndDate;
            if (resolvedInterviewStart != null && resolvedInterviewEnd != null
                    && resolvedInterviewEnd.isBefore(resolvedInterviewStart)) {
                throw new RecruitmentException.InvalidInterviewPeriodException();
            }
            this.interviewStartDate = resolvedInterviewStart;
            this.interviewEndDate = resolvedInterviewEnd;
        }
        if (command.showApplicantCount() != null) {
            this.showApplicantCount = command.showApplicantCount();
        }
    }

    /**
     * 모집을 마감하고 실제 종료 시각·마감 경로·마감한 사람을 함께 스탬프한다(#1583).
     *
     * <p>{@code closedAt} 은 가입 링크의 사용 가능 기간 기준점이므로(스펙 v2 4.3) 종료 전이 경로마다
     * 반드시 남겨야 한다 — 벌크 마감({@code closeAllOpenByClubId})도 closedAt·closedVia·closedById 를 함께 UPDATE 한다.
     * seoulClock 벽시계(KST)로 기록하고 응답 경계에서 절대시각으로 변환한다(TIMEZONE.md).
     * 자동 마감은 {@code closedById} 가 null 이다 — 경로와 행위자의 짝은 호출부 테스트가 지킨다.
     */
    public void close(LocalDateTime closedAt, RecruitmentClosedVia closedVia, Long closedById) {
        Objects.requireNonNull(closedVia, "closedVia");
        if (this.status == RecruitmentStatus.CLOSED) {
            throw new RecruitmentException.RecruitmentAlreadyClosedException();
        }
        this.status = RecruitmentStatus.CLOSED;
        this.closedAt = closedAt;
        this.closedVia = closedVia;
        this.closedById = closedById;
    }

    /** @deprecated #1583 — 경로 없이 닫는 옛 길. 호출부를 모두 옮긴 뒤 같은 PR 안에서 지운다. */
    @Deprecated(forRemoval = true)
    public void close(LocalDateTime closedAt) {
        if (this.status == RecruitmentStatus.CLOSED) {
            throw new RecruitmentException.RecruitmentAlreadyClosedException();
        }
        this.status = RecruitmentStatus.CLOSED;
        this.closedAt = closedAt;
    }

    /**
     * 상시모집의 신규 접수만 마감한다 — 종료일을 어제로 확정해 만료-OPEN(심사 기간)으로 전환한다 (#888).
     *
     * <p>status 는 OPEN 을 유지하므로 마감 아카이브(ClosedRecruitmentPolicy)가 걸리지 않아 심사·면접·상태
     * 변경은 계속 가능하고, 신규 지원·임시저장·가입 링크 신규 발급과 사용이 {@link #isEffectivelyOpen} 으로 닫힌다
     * (가입 링크 사용은 종료일 종료 + 가입 가능 기간까지만 — #1256).
     * 종료일은 당일 포함(inclusive)이라 오늘로 확정하면 자정까지 접수가 열려 있다 — 즉시 마감하려면 어제여야 한다.
     * 재개는 의도된 undo 경로다: update 로 미래 종료일을 보내면 접수가 다시 열린다(상시모집 복귀는 표현 불가).
     */
    public void stopIntake(LocalDate today) {
        if (this.status == RecruitmentStatus.CLOSED) {
            throw new RecruitmentException.RecruitmentAlreadyClosedException();
        }
        if (this.endDate != null) {
            throw new RecruitmentException.StopIntakeRequiresAlwaysOpenException();
        }
        // 어제 확정이 기간 불변식(endDate >= startDate)을 지키려면 시작일이 오늘보다 과거여야 한다.
        if (!this.startDate.isBefore(today)) {
            throw new RecruitmentException.StopIntakeTooEarlyException();
        }
        this.endDate = today.minusDays(1);
    }

    private static void requireDateInRange(LocalDate date) {
        if (date != null && (date.isBefore(MIN_RECRUITMENT_DATE) || date.isAfter(MAX_RECRUITMENT_DATE))) {
            throw new RecruitmentException.RecruitmentDateOutOfRangeException();
        }
    }
}
