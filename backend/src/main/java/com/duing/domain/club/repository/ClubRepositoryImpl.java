package com.duing.domain.club.repository;

import static com.duing.domain.application.entity.QApplication.application;
import static com.duing.domain.club.entity.QClub.club;
import static com.duing.domain.club.metric.entity.QClubMetric.clubMetric;
import static com.duing.domain.clubmember.entity.QClubMember.clubMember;
import static com.duing.domain.clubregistration.entity.QClubRegistration.clubRegistration;
import static com.duing.domain.favorite.entity.QClubFavorite.clubFavorite;
import static com.duing.domain.joincode.entity.QClubJoinRequest.clubJoinRequest;
import static com.duing.domain.recruitment.entity.QRecruitment.recruitment;
import static com.duing.domain.user.entity.QUser.user;

import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.metric.entity.QClubMetric;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.QAuthSession;
import com.duing.domain.user.entity.QUser;
import com.duing.domain.club.service.ClubRecommendationPolicy;
import com.duing.domain.club.service.ClubSignalPolicy;
import com.duing.domain.club.service.dto.query.AdminClubSearchCondition;
import com.duing.domain.club.service.dto.query.AdminClubSignalDetailQuery;
import com.duing.domain.club.service.dto.query.AdminClubSignal;
import com.duing.domain.club.service.dto.query.AdminClubSummaryQuery;
import com.duing.domain.club.service.dto.query.ClubSearchCondition;
import com.duing.domain.club.service.dto.query.ClubSignalCutoffs;
import com.duing.domain.club.service.dto.query.ClubSignalSummaryQuery;
import com.duing.domain.club.service.dto.query.ClubSortOption;
import com.duing.domain.club.service.dto.query.ClubStatsQuery;
import com.duing.domain.club.service.dto.query.ClubSummaryQuery;
import com.duing.domain.club.service.dto.query.RecruitmentStatusFilter;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.entity.QClubMember;
import com.duing.domain.joincode.entity.JoinRequestStatus;
import com.duing.domain.recruitment.entity.RecruitmentStatus;
import com.duing.domain.recruitment.repository.RecruitmentPredicates;
import com.duing.global.constant.TagRules;
import com.querydsl.core.Tuple;
import com.querydsl.core.types.Expression;
import com.querydsl.core.types.Order;
import com.querydsl.core.types.OrderSpecifier;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.core.types.dsl.CaseBuilder;
import com.querydsl.core.types.dsl.DateTimeExpression;
import com.querydsl.core.types.dsl.Expressions;
import com.querydsl.core.types.dsl.NumberExpression;
import com.querydsl.jpa.JPAExpressions;
import com.querydsl.jpa.impl.JPAQueryFactory;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.util.StringUtils;

@RequiredArgsConstructor
public class ClubRepositoryImpl implements ClubRepositoryCustom {

    /**
     * 탐색 카드용 club_metric 조인 alias.
     * <p>정렬(applySort)이 같은 엔티티를 {@code JPAExpressions} 서브쿼리로 참조하므로, 메인 쿼리의
     * 조인은 반드시 별도 alias 를 써야 한다 — 기본 alias 를 공유하면 서브쿼리 FROM 이 조인 대상을
     * 가려 엉뚱한 행을 읽는다({@code QUser actor} 와 같은 선례).
     */
    private static final QClubMetric SUMMARY_METRIC = new QClubMetric("summaryMetric");

    /**
     * 운영진 미접속 신호(OPERATOR_INACTIVE)의 서브쿼리 전용 alias.
     * <p>규약이다 — findByAdminCondition 의 행 쿼리가 회장 조인에 기본 alias {@code clubMember}·{@code user} 를 쓰는데, 서브쿼리가
     * 바깥 기본 alias 를 다시 선언하면 바깥과 상관하려던 참조가 조용히 안쪽 선언에 묶인다. 지금 식은 club 하나만 상관해 결과는 같다
     * (Hibernate 6 은 서브쿼리 alias 를 자기 범위에서 먼저 찾는다). 회장 칸 회귀 테스트(AdminClubsSignalUsageControllerTest)는 결과 검사다.
     * 두 NOT EXISTS 는 형제 서브쿼리라 같은 alias 를 다시 쓴다.
     */
    private static final QClubMember SIGNAL_OPERATOR = new QClubMember("signalOperator");
    private static final QUser SIGNAL_OPERATOR_USER = new QUser("signalOperatorUser");
    private static final QAuthSession SIGNAL_OPERATOR_SESSION = new QAuthSession("signalOperatorSession");

    /**
     * 지원 결과 미확정 신호(RESULT_WAITING)의 지원자 조인 전용 alias — SIGNAL_OPERATOR 와 같은 규약(행 쿼리의 회장 조인이 기본 alias {@code user} 를 쓴다).
     * 목록 EXISTS 와 재료·집계의 행 쿼리가 resultWaitingRecruitmentRow 를 함께 쓰므로 두 쿼리 모두 이 alias 로 application.user 를 조인한다.
     */
    private static final QUser SIGNAL_APPLICANT = new QUser("signalApplicant");

    /** 재료가 없는 신호 행 — 하위 레코드가 없는 신호(NO_RECORD·OPERATOR_INACTIVE)이거나 처리 경합으로 재료 문장이 비었다. */
    private static final AdminClubSignalDetailQuery NO_SIGNAL_MATERIAL = new AdminClubSignalDetailQuery(null, null, null);

    /** 가장 오래된 신호 모집 — 끝난 날 이른 순, 같으면 모집 id 작은 순(동아리 신호 스펙 §6-1). */
    private static final Comparator<ResultWaitingRecruitmentRow> OLDEST_ENDED_FIRST =
            Comparator.comparing(ResultWaitingRecruitmentRow::endedOn)
                    .thenComparing(ResultWaitingRecruitmentRow::recruitmentId);

    /**
     * 키워드 검색에서 태그를 이어 붙일 때의 구분자 — 화면에서 입력할 수 없는 단위 구분자(U+001F)다.
     * 쉼표로 이으면 [개발, 봉사] 가 "개발,봉사" 가 되어 키워드 ","·"발,봉" 이 태그 경계를 넘어 걸린다(#1338).
     * API 로 이 문자를 넣은 키워드도 경계를 넘지 못하게 키워드에서는 지운다.
     */
    private static final String TAG_SEPARATOR = "\u001F";

    /**
     * 탐색 카드({@link ClubSummaryQuery})가 쓰는 컬럼 집합.
     * {@link #toSummary} 가 읽는 컬럼은 반드시 여기 있어야 한다 — Tuple 은 SELECT 에 없는 컬럼을
     * 예외 없이 null 로 돌려주므로, 빠뜨리면 그 필드만 조용히 비어서 응답된다.
     * (나열 순서는 무관하다. Tuple 조회는 위치가 아니라 expression 기준이다.)
     */
    private static final Expression<?>[] SUMMARY_COLUMNS = {
            club.id, club.name, club.category, club.division, club.college, club.department,
            club.logoUrl, club.logoThumbnailUrl, club.status, club.tags, club.tagline, club.centralClub,
            SUMMARY_METRIC.weeklyVisitorCount
    };

    private final JPAQueryFactory queryFactory;
    // 모집중/예정/마감 판정(startDate·endDate vs 오늘)은 KST(seoulClock) 기준.
    private final Clock clock;

    @Override
    public Page<ClubSummaryQuery> findByCondition(ClubSearchCondition condition, Pageable pageable) {
        RecruitmentStatusFilter effectiveStatus = condition.effectiveRecruitmentStatus();

        BooleanExpression[] predicates = {
                club.status.eq(ClubStatus.ACTIVE),
                categoryEq(condition.category()),
                divisionEq(condition.division()),
                keywordContains(condition.keyword()),
                tagsOverlap(condition.tags()),
                recruitmentStatusFilter(effectiveStatus),
                centralClubEq(condition.centralClub()),
                collegeEq(condition.college()),
                activeDaysOverlap(condition.effectiveActiveDays()),
                favoritedBy(condition.favoriteUserId()),
        };

        // 탐색 카드가 쓰는 컬럼만 읽는다 — 엔티티 전체 조회는 description·jsonb(sns_links·faqs·
        // highlights·projects) 등 목록에서 쓰지 않는 대형 컬럼까지 매 요청 실어 나른다.
        List<Tuple> rows = queryFactory
                .select(SUMMARY_COLUMNS)
                .from(club)
                // 관심도 표시값(weekly_visitor_count) 한 컬럼을 위한 조인. metric 행이 없는 신규
                // 동아리도 결과에서 빠지지 않도록 left join 이며, toSummary 가 null 을 0 으로 읽는다.
                .leftJoin(SUMMARY_METRIC).on(SUMMARY_METRIC.clubId.eq(club.id))
                .where(predicates)
                .orderBy(applySort(condition.sortOptionOrDefault()))
                .offset(pageable.getOffset())
                .limit(pageable.getPageSize())
                .fetch();

        List<ClubSummaryQuery> content = rows.stream()
                .map(ClubRepositoryImpl::toSummary)
                .toList();

        Long total = queryFactory
                .select(club.count())
                .from(club)
                .where(predicates)
                .fetchOne();

        return new PageImpl<>(content, pageable, total == null ? 0L : total);
    }

    @Override
    public List<ClubSummaryQuery> findActiveSummariesByIds(Collection<Long> clubIds) {
        if (clubIds.isEmpty()) {
            return List.of();
        }
        return queryFactory
                .select(SUMMARY_COLUMNS)
                .from(club)
                .leftJoin(SUMMARY_METRIC).on(SUMMARY_METRIC.clubId.eq(club.id))
                .where(club.status.eq(ClubStatus.ACTIVE), club.id.in(clubIds))
                .fetch()
                .stream()
                .map(ClubRepositoryImpl::toSummary)
                .toList();
    }

    private static ClubSummaryQuery toSummary(Tuple row) {
        String[] tags = row.get(club.tags);
        Integer weeklyInterestCount = row.get(SUMMARY_METRIC.weeklyVisitorCount);
        return new ClubSummaryQuery(
                row.get(club.id),
                row.get(club.name),
                row.get(club.category),
                row.get(club.division),
                row.get(club.college),
                row.get(club.department),
                row.get(club.logoUrl),
                row.get(club.logoThumbnailUrl),
                row.get(club.status),
                // Club.getTags() 와 같은 계약 — null 컬럼은 빈 목록으로 본다.
                tags == null ? List.of() : Collections.unmodifiableList(Arrays.asList(tags)),
                row.get(club.tagline),
                Boolean.TRUE.equals(row.get(club.centralClub)),
                // metric 행이 없으면(배치 전 신규·조회 이력 없음) null → 0. 화면은 임계값 미만이면 문구를 생략한다.
                weeklyInterestCount == null ? 0 : weeklyInterestCount,
                // 대표 모집은 목록 조회 이후 clubIds 로 한 번에 채운다(GeneralClubService.search).
                null
        );
    }

    @Override
    public Page<AdminClubSummaryQuery> findByAdminCondition(AdminClubSearchCondition condition, Pageable pageable) {
        // 신호 기준 시각은 이 메서드 안에서 한 번만 만든다 — 행·총 건수가 같은 predicates 로 같은 기준을 쓴다(동아리 신호 스펙 §5).
        ClubSignalCutoffs signalCutoffs = condition.signal() == null ? null : ClubSignalPolicy.cutoffs(clock);
        BooleanExpression[] predicates = {
                adminStatusEq(condition.status()),
                categoryEq(condition.category()),
                divisionEq(condition.division()),
                keywordContains(condition.keyword()),
                pendingCleanupFilter(condition.needsPendingCleanup()),
                signalFilter(condition.signal(), signalCutoffs),
        };

        // leader 는 한 동아리당 0~1명. ClubMember(role=LEADER) 로 left join 해 leader 부재 시에도 행이 보존되게 한다.
        // actor 는 상태 변경자(statusChangedBy) 에 대한 별도 user left join.
        QUser actor = new QUser("actor");

        List<Tuple> rows = queryFactory
                .select(club, user.id, user.name, user.studentId, actor.name, clubRegistration.memberCount)
                .from(club)
                .leftJoin(clubMember)
                .on(clubMember.club.eq(club).and(clubMember.role.eq(ClubMemberRole.LEADER)))
                .leftJoin(user).on(user.eq(clubMember.user))
                .leftJoin(actor).on(actor.id.eq(club.statusChangedBy))
                // 학생 신청 자료는 동아리당 0~1행(club_id UNIQUE)이라 행이 늘지 않는다 — 신청 당시 회원 수를 같은 문장에서 읽는다(N+1 없음).
                .leftJoin(clubRegistration).on(clubRegistration.clubId.eq(club.id))
                .where(predicates)
                .orderBy(club.name.asc())
                .offset(pageable.getOffset())
                .limit(pageable.getPageSize())
                .fetch();

        // 남은 미결 건수는 이 페이지의 운영 중단 동아리에만 싣는다 — 테이블별 GROUP BY 한 번씩(운영 중단이 없으면 0회), 행마다 세지 않는다.
        List<Long> inactiveClubIds = rows.stream()
                .map(row -> row.get(club))
                .filter(source -> source != null && source.getStatus() == ClubStatus.INACTIVE)
                .map(Club::getId)
                .toList();
        Map<Long, Long> undecidedApplicationCounts = countUndecidedApplicationsByClub(inactiveClubIds);
        Map<Long, Long> pendingJoinRequestCounts = countPendingJoinRequestsByClub(inactiveClubIds);
        // 신호 재료는 이 페이지 동아리 id 로만 한 문장 모은다. null = 신호 없는 요청(행의 signalDetail 을 null 키로 내보낸다).
        Map<Long, AdminClubSignalDetailQuery> signalDetails = condition.signal() == null
                ? null
                : signalDetailsByClub(condition.signal(), signalCutoffs, rows.stream()
                        .map(row -> row.get(club))
                        .filter(Objects::nonNull)
                        .map(Club::getId)
                        .toList());

        List<AdminClubSummaryQuery> content = rows.stream()
                .map(row -> toAdminSummary(row, actor, undecidedApplicationCounts, pendingJoinRequestCounts, signalDetails))
                .toList();

        Long total = queryFactory
                .select(club.count())
                .from(club)
                .where(predicates)
                .fetchOne();

        return new PageImpl<>(content, pageable, total == null ? 0L : total);
    }

    private AdminClubSummaryQuery toAdminSummary(Tuple row, QUser actor, Map<Long, Long> undecidedApplicationCounts,
                                                 Map<Long, Long> pendingJoinRequestCounts,
                                                 Map<Long, AdminClubSignalDetailQuery> signalDetails) {
        Club source = row.get(club);
        if (source == null) {
            throw new IllegalStateException("Admin 동아리 목록 조회 결과 row 에 club 이 비어있을 수 없습니다.");
        }
        boolean inactive = source.getStatus() == ClubStatus.INACTIVE;
        return new AdminClubSummaryQuery(
                source.getId(),
                source.getName(),
                source.getCategory(),
                source.getDivision(),
                source.getCollege(),
                source.getLogoUrl(),
                source.getStatus(),
                source.getTags(),
                row.get(user.id),
                row.get(user.name),
                row.get(user.studentId),
                source.isCentralClub(),
                source.isFacilitySecuredTimeTarget(),
                source.getRejectionReason(),
                source.getStatusChangedAt(),
                row.get(actor.name),
                source.approvalPendingSince(),
                inactive ? undecidedApplicationCounts.getOrDefault(source.getId(), 0L) : null,
                inactive ? pendingJoinRequestCounts.getOrDefault(source.getId(), 0L) : null,
                // 신호를 보낸 요청은 모든 행이 객체(재료가 없으면 하위 레코드가 모두 null), 아니면 null.
                signalDetails == null ? null : signalDetails.getOrDefault(source.getId(), NO_SIGNAL_MATERIAL),
                // 학생 신청 자료가 없는 동아리(총동연 생성)는 왼쪽 조인이 null 을 준다.
                row.get(clubRegistration.memberCount)
        );
    }

    @Override
    public long countInactiveClubsWithPendingItems() {
        Long count = queryFactory
                .select(club.count())
                .from(club)
                .where(inactiveWithPendingItems())
                .fetchOne();
        return count == null ? 0L : count;
    }

    @Override
    public ClubSignalSummaryQuery summarizeSignals() {
        // 기준 시각은 이 메서드 안에서 한 번만 만든다 — 신호 네 문장이 같은 기준을 쓴다(동아리 신호 스펙 §5).
        ClubSignalCutoffs cutoffs = ClubSignalPolicy.cutoffs(clock);
        long activeClubCount = countClubs(club.status.eq(ClubStatus.ACTIVE));
        long noRecordClubCount = countClubs(signalFilter(AdminClubSignal.NO_RECORD, cutoffs));
        long operatorInactiveClubCount = countClubs(signalFilter(AdminClubSignal.OPERATOR_INACTIVE, cutoffs));
        // 묶음마다 세 숫자를 한 문장에서 얻는다 — clubCount 0 ⟺ oldest null 이 스냅숏 차이로 깨지지 않는다.
        List<ResultWaitingRecruitmentRow> resultWaitingRows = findResultWaitingRecruitmentRows(cutoffs, null);
        List<StaleJoinRequestRow> staleJoinRequestRows = findStaleJoinRequestRows(cutoffs, null);
        return new ClubSignalSummaryQuery(
                activeClubCount,
                new ClubSignalSummaryQuery.ResultWaiting(
                        resultWaitingRows.stream().map(ResultWaitingRecruitmentRow::clubId).distinct().count(),
                        resultWaitingRows.stream().mapToLong(ResultWaitingRecruitmentRow::undecidedCount).sum(),
                        resultWaitingRows.stream().map(ResultWaitingRecruitmentRow::endedOn)
                                .min(Comparator.naturalOrder()).orElse(null)),
                new ClubSignalSummaryQuery.JoinRequestWaiting(
                        staleJoinRequestRows.size(),
                        staleJoinRequestRows.stream().mapToLong(StaleJoinRequestRow::requestCount).sum(),
                        staleJoinRequestRows.stream().map(StaleJoinRequestRow::oldestRequestedAt)
                                .min(Comparator.naturalOrder()).orElse(null)),
                noRecordClubCount,
                operatorInactiveClubCount);
    }

    private long countClubs(BooleanExpression condition) {
        Long count = queryFactory.select(club.count()).from(club).where(condition).fetchOne();
        return count == null ? 0L : count;
    }

    @Override
    public ClubStatsQuery countStats() {
        // 카테고리 GROUP BY 1회 + 모집중 COUNT 1회 = 2 쿼리. 총 수는 카테고리 합으로 얻어 3번째 왕복을 없앤다
        // (FE 가 size=1 목록 조회를 두 번 던져 총계만 뽑던 것을 이 엔드포인트 하나로 대체한다).
        NumberExpression<Long> clubCount = club.count();
        List<Tuple> categoryRows = queryFactory
                .select(club.category, clubCount)
                .from(club)
                .where(club.status.eq(ClubStatus.ACTIVE))
                .groupBy(club.category)
                .fetch();

        // 동아리가 0곳인 카테고리도 키를 채운다 — 화면은 카테고리 타일을 전 종류 그리므로,
        // 없는 키를 그대로 흘리면 "0개" 가 아니라 빈칸으로 보인다.
        Map<ClubCategory, Long> categoryCounts = new EnumMap<>(ClubCategory.class);
        for (ClubCategory category : ClubCategory.values()) {
            categoryCounts.put(category, 0L);
        }
        long totalCount = 0;
        for (Tuple categoryRow : categoryRows) {
            ClubCategory category = categoryRow.get(club.category);
            Long count = categoryRow.get(clubCount);
            if (category == null || count == null) {
                continue;
            }
            categoryCounts.put(category, count);
            totalCount += count;
        }

        // 모집중 판정은 목록 필터(recruitmentStatus=AVAILABLE)와 같은 술어를 쓴다 —
        // 두 벌로 갈라지면 홈 문구의 "N곳 모집중" 과 그 링크가 연 목록의 건수가 어긋난다.
        Long recruitingCount = queryFactory
                .select(clubCount)
                .from(club)
                .where(club.status.eq(ClubStatus.ACTIVE),
                        recruitmentStatusFilter(RecruitmentStatusFilter.AVAILABLE))
                .fetchOne();

        return new ClubStatsQuery(totalCount, recruitingCount == null ? 0L : recruitingCount,
                Collections.unmodifiableMap(categoryCounts));
    }

    private BooleanExpression categoryEq(ClubCategory category) {
        return category != null ? club.category.eq(category) : null;
    }

    private BooleanExpression divisionEq(String division) {
        return StringUtils.hasText(division) ? club.division.eq(division) : null;
    }

    private BooleanExpression adminStatusEq(ClubStatus status) {
        return status != null ? club.status.eq(status) : null;
    }

    private static BooleanExpression pendingCleanupFilter(boolean needsPendingCleanup) {
        return needsPendingCleanup ? inactiveWithPendingItems() : null;
    }

    /**
     * 정리할 남은 미결이 있는 운영 중단 동아리(스펙 §3-1) — 총동연 목록 필터와 홈 집계가 이 식 하나를 쓴다.
     * 폐쇄(soft-delete)된 동아리는 club 의 @SQLRestriction 이 뺀다.
     */
    private static BooleanExpression inactiveWithPendingItems() {
        return club.status.eq(ClubStatus.INACTIVE)
                .and(JPAExpressions.selectOne()
                        .from(application)
                        .join(application.recruitment, recruitment)
                        .where(recruitment.club.id.eq(club.id), undecidedApplicationRow())
                        .exists()
                        .or(JPAExpressions.selectOne()
                                .from(clubJoinRequest)
                                .where(clubJoinRequest.club.id.eq(club.id), pendingJoinRequestRow())
                                .exists()));
    }

    /**
     * 결과 미정 지원서 행 술어(스펙 §3-1) — 동아리 상관이 없어 EXISTS(동아리 상관)와 GROUP BY(club_id IN)가 같이 쓴다.
     * 모집 상태(OPEN·CLOSED)는 묻지 않는다. 서브쿼리 조인에 @SQLRestriction 이 붙는지는 문맥마다 달라 삭제 조건을 모두 명시한다.
     * 지원자(users)는 조인하지 않는다 — 탈퇴한 사람의 지원서도 남은 미결이다.
     * 호출 측이 recruitment 기본 별칭으로 application.recruitment 를 조인해야 한다 — 조인 없이 바깥 쿼리 안에서 쓰면 다른 모집 행에 엮일 수 있다.
     * 정리 실행은 엔티티를 바꿔야 해서 ApplicationRepository#findByClubIdAndStatusIn 이 같은 조건을 JPQL 로 다시 쓴다 —
     * 두 벌이라 바꿀 때 함께 바꾸고, AdminClubPendingCleanupControllerTest 의 동치 테스트가 묶는다.
     */
    private static BooleanExpression undecidedApplicationRow() {
        return application.status.in(ApplicationStatus.activeSet())
                .and(application.deletedAt.isNull())
                .and(recruitment.deletedAt.isNull());
    }

    /**
     * 대기 가입 신청 행 술어(스펙 §3-1) — 위와 같은 이유로 동아리 상관 없이 두고 삭제 조건을 명시한다.
     * 신청자(users)는 조인하지 않는다 — 탈퇴한 사람의 신청도 남은 미결이다.
     * 정리 실행은 ClubJoinRequestRepository#findAllByClubIdAndStatus(파생 쿼리)가 같은 조건으로 읽는다 —
     * 두 벌이라 바꿀 때 함께 바꾸고, AdminClubPendingCleanupControllerTest 의 동치 테스트가 묶는다.
     */
    private static BooleanExpression pendingJoinRequestRow() {
        return clubJoinRequest.status.eq(JoinRequestStatus.PENDING)
                .and(clubJoinRequest.deletedAt.isNull());
    }

    /**
     * 동아리 신호 필터(동아리 신호 스펙 §4) — 운영 중(ACTIVE) 조건을 품는다. 목록의 행 쿼리·총 건수가 이 식 하나를 쓴다.
     * 같은 엔티티(application·recruitment·clubJoinRequest)를 FROM 에 둔 바깥 쿼리 안에는 넣지 않는다 — 기본 별칭이 겹치면 바깥과
     * 상관하려던 참조가 안쪽 선언에 묶일 수 있어 규약으로 막는다(지금 식은 club 하나만 상관해 결과가 같다 — SIGNAL_OPERATOR 주석과 같은 규칙).
     * 재료·집계는 같은 행 술어를 GROUP BY 로 따로 읽는다.
     */
    private static BooleanExpression signalFilter(AdminClubSignal signal, ClubSignalCutoffs cutoffs) {
        if (signal == null) {
            return null;
        }
        BooleanExpression signalCondition = switch (signal) {
            case RESULT_WAITING -> JPAExpressions.selectOne()
                    .from(application)
                    .join(application.recruitment, recruitment)
                    .join(application.user, SIGNAL_APPLICANT)
                    .where(recruitment.club.id.eq(club.id), resultWaitingRecruitmentRow(cutoffs))
                    .exists();
            case JOIN_REQUEST_WAITING -> JPAExpressions.selectOne()
                    .from(clubJoinRequest)
                    .where(clubJoinRequest.club.id.eq(club.id), staleJoinRequestRow(cutoffs))
                    .exists();
            case NO_RECORD -> JPAExpressions.selectOne()
                    .from(clubMetric)
                    .where(clubMetric.clubId.eq(club.id), clubMetric.lastActivityAt.isNotNull())
                    .notExists();
            case OPERATOR_INACTIVE -> noRecentOperatorActivity(cutoffs);
        };
        return club.status.eq(ClubStatus.ACTIVE).and(signalCondition);
    }

    /**
     * 신호 모집의 결과 미확정 지원 행(스펙 §4-1) — 동아리 상관이 없어 목록 EXISTS·재료·집계가 같이 쓴다.
     * 호출 측이 recruitment 기본 별칭으로 application.recruitment 를(undecidedApplicationRow 와 같은 조건), SIGNAL_APPLICANT 로
     * application.user 를 조인해야 한다. 탈퇴한 지원자의 지원서는 세지 않는다 — 운영진 지원자 목록이 지원자를 조인해 빼므로, 세면
     * 운영진이 치울 수 없는 건으로 신호가 남는다(#1594). 조인 ON 의 @SQLRestriction 에 기대지 않고 명시한다(운영 중단 미결 정리는 일부러 센다).
     */
    private static BooleanExpression resultWaitingRecruitmentRow(ClubSignalCutoffs cutoffs) {
        return undecidedApplicationRow().and(recruitmentEndedBefore(cutoffs.resultEndedBefore()))
                .and(SIGNAL_APPLICANT.deletedAt.isNull());
    }

    /**
     * 모집의 끝난 날 < endedBefore — ClubSignalPolicy#endedOn 의 술어 판(date 함수 없이). 바꿀 때 함께 바꾼다.
     * CLOSED 는 closed_at 날짜·end_date 중 이른 날(둘 다 없으면 start_date), OPEN 은 end_date 만 본다.
     * OPEN·end_date null(상시모집)은 첫 항·둘째 항 모두 거짓이라 저절로 빠진다.
     */
    private static BooleanExpression recruitmentEndedBefore(LocalDate endedBefore) {
        return recruitment.endDate.lt(endedBefore)
                .or(recruitment.status.eq(RecruitmentStatus.CLOSED).and(
                        recruitment.closedAt.lt(endedBefore.atStartOfDay())
                                .or(recruitment.closedAt.isNull()
                                        .and(recruitment.endDate.isNull())
                                        .and(recruitment.startDate.lt(endedBefore)))));
    }

    /**
     * 7일 넘게 대기한 가입 신청 행(스펙 §4-2) — created_at 은 system regime 이라 기준도 저장 존 벽시계다(ClubSignalPolicy#cutoffs).
     * 동아리에 이런 행이 있다 ⟺ 그 동아리 대기 신청의 created_at 최솟값 < 기준(재료·집계의 HAVING 과 같은 집합).
     */
    private static BooleanExpression staleJoinRequestRow(ClubSignalCutoffs cutoffs) {
        return pendingJoinRequestRow().and(clubJoinRequest.createdAt.lt(cutoffs.joinRequestedBefore()));
    }

    /**
     * 운영진 30일 넘게 미접속(스펙 §4-4) — 최근 로그인한 운영진도, 최근 세션을 쓴 운영진도 없다(드모르간 — 상관 EXISTS 를 OR 안에 두지 않고
     * NOT EXISTS 두 개의 AND 로 반조인 한 번씩 훑는다). 로그인 기준은 system regime, 세션 기준은 seoul regime 이라 각자 기준으로 비교한다.
     * 운영진 = 회장·임원, 탈퇴(소프트 삭제) 회원과 남은 멤버십은 제외. auth_session 은 소프트 삭제를 쓰지 않는다 — 폐기·만료 세션도 사용 시각이라 센다.
     * 표시값(행의 운영진 마지막 접속)은 ClubMemberRepository#findOperatorActivityByClubIds(네이티브)가 정의한다 — 두 벌이라 바꿀 때 함께 바꾸고
     * 판정↔표시 테스트(AdminClubsSignalDetailControllerTest)가 30일 경계 안팎·운영진 없음 표본으로, 동치 테스트(AdminClubSignalsControllerTest)가
     * 탈퇴 회원·떠난(멤버십 삭제) 운영진 표본으로 본다.
     */
    private static BooleanExpression noRecentOperatorActivity(ClubSignalCutoffs cutoffs) {
        BooleanExpression liveOperatorOfClub = SIGNAL_OPERATOR.club.id.eq(club.id)
                .and(SIGNAL_OPERATOR.role.in(ClubMemberRole.MANAGER_ROLES))
                .and(SIGNAL_OPERATOR.deletedAt.isNull())
                .and(SIGNAL_OPERATOR_USER.deletedAt.isNull());
        return JPAExpressions.selectOne()
                .from(SIGNAL_OPERATOR)
                .join(SIGNAL_OPERATOR.user, SIGNAL_OPERATOR_USER)
                .where(liveOperatorOfClub, SIGNAL_OPERATOR_USER.lastLoginAt.goe(cutoffs.operatorLoggedInSince()))
                .notExists()
                .and(JPAExpressions.selectOne()
                        .from(SIGNAL_OPERATOR)
                        .join(SIGNAL_OPERATOR.user, SIGNAL_OPERATOR_USER)
                        .join(SIGNAL_OPERATOR_SESSION).on(SIGNAL_OPERATOR_SESSION.userId.eq(SIGNAL_OPERATOR_USER.id))
                        .where(liveOperatorOfClub,
                                SIGNAL_OPERATOR_SESSION.lastUsedAt.goe(cutoffs.operatorSessionUsedSince()))
                        .notExists());
    }

    private Map<Long, Long> countUndecidedApplicationsByClub(List<Long> clubIds) {
        if (clubIds.isEmpty()) {
            return Map.of();
        }
        NumberExpression<Long> applicationCount = application.count();
        return queryFactory
                .select(recruitment.club.id, applicationCount)
                .from(application)
                .join(application.recruitment, recruitment)
                .where(recruitment.club.id.in(clubIds), undecidedApplicationRow())
                .groupBy(recruitment.club.id)
                .fetch()
                .stream()
                .collect(Collectors.toMap(row -> row.get(recruitment.club.id), row -> row.get(applicationCount)));
    }

    private Map<Long, Long> countPendingJoinRequestsByClub(List<Long> clubIds) {
        if (clubIds.isEmpty()) {
            return Map.of();
        }
        NumberExpression<Long> joinRequestCount = clubJoinRequest.count();
        return queryFactory
                .select(clubJoinRequest.club.id, joinRequestCount)
                .from(clubJoinRequest)
                .where(clubJoinRequest.club.id.in(clubIds), pendingJoinRequestRow())
                .groupBy(clubJoinRequest.club.id)
                .fetch()
                .stream()
                .collect(Collectors.toMap(row -> row.get(clubJoinRequest.club.id), row -> row.get(joinRequestCount)));
    }

    /**
     * 신호 재료(동아리 신호 스펙 §6-1) — 이 페이지 동아리 id 로만 한 문장 모은다(빈 페이지면 문장 없음 — IN () 오류).
     * 운영진 접속(operatorsLastActiveAt)은 서비스가 채운다 — 저장소가 다른 저장소를 부르지 않는다.
     */
    private Map<Long, AdminClubSignalDetailQuery> signalDetailsByClub(AdminClubSignal signal, ClubSignalCutoffs cutoffs,
                                                                     List<Long> pageClubIds) {
        if (pageClubIds.isEmpty()) {
            return Map.of();
        }
        return switch (signal) {
            case RESULT_WAITING -> findResultWaitingRecruitmentRows(cutoffs, pageClubIds).stream()
                    .collect(Collectors.groupingBy(ResultWaitingRecruitmentRow::clubId,
                            Collectors.collectingAndThen(Collectors.toList(),
                                    clubRows -> new AdminClubSignalDetailQuery(null, toResultWaiting(clubRows), null))));
            case JOIN_REQUEST_WAITING -> findStaleJoinRequestRows(cutoffs, pageClubIds).stream()
                    .collect(Collectors.toMap(StaleJoinRequestRow::clubId, row -> new AdminClubSignalDetailQuery(null, null,
                            new AdminClubSignalDetailQuery.JoinRequestWaiting(row.requestCount(), row.oldestRequestedAt()))));
            case NO_RECORD, OPERATOR_INACTIVE -> Map.of();
        };
    }

    /**
     * 신호 모집별 행(동아리 신호 스펙 §7) — 결과 미확정 지원을 모집으로 묶어 센다. groupBy 에 고른 모집 열을 모두 둔다.
     * 같은 엔티티를 FROM 에 둔 바깥 쿼리라 signalFilter(EXISTS)를 넣지 않고 행 술어를 직접 건다. 동아리 조인의 삭제 조건을 명시한다.
     * 목록 필터(EXISTS)와 같은 행 술어를 써서 같은 모집을 고른다 — 바꿀 때 함께 고친다. 재료 값은 AdminClubsSignalDetailControllerTest 가,
     * 목록 필터와 같은 집합인지는 홈 집계 동치 테스트(AdminClubSignalsControllerTest)가 본다.
     * clubIds 가 null 이면 운영 중 동아리 전체(홈 집계), 아니면 그 동아리만(페이지 재료 — 빈 목록은 넘기지 않는다).
     */
    private List<ResultWaitingRecruitmentRow> findResultWaitingRecruitmentRows(ClubSignalCutoffs cutoffs, List<Long> clubIds) {
        NumberExpression<Long> undecidedCount = application.count();
        return queryFactory
                .select(recruitment.id, club.id, recruitment.title, recruitment.status,
                        recruitment.closedAt, recruitment.endDate, recruitment.startDate, undecidedCount)
                .from(application)
                .join(application.recruitment, recruitment)
                .join(application.user, SIGNAL_APPLICANT)
                .join(recruitment.club, club)
                .where(resultWaitingRecruitmentRow(cutoffs),
                        club.status.eq(ClubStatus.ACTIVE), club.deletedAt.isNull(), clubIds == null ? null : club.id.in(clubIds))
                .groupBy(recruitment.id, club.id, recruitment.title, recruitment.status,
                        recruitment.closedAt, recruitment.endDate, recruitment.startDate)
                .fetch()
                .stream()
                .map(row -> new ResultWaitingRecruitmentRow(
                        row.get(recruitment.id),
                        row.get(club.id),
                        row.get(recruitment.title),
                        ClubSignalPolicy.endedOn(row.get(recruitment.status), row.get(recruitment.closedAt),
                                row.get(recruitment.endDate), row.get(recruitment.startDate)),
                        row.get(undecidedCount)))
                .toList();
    }

    /** 한 동아리의 신호 모집 행들 → 가장 오래된 모집·모집 수·결과 미확정 지원 합. */
    private static AdminClubSignalDetailQuery.ResultWaiting toResultWaiting(List<ResultWaitingRecruitmentRow> clubRows) {
        ResultWaitingRecruitmentRow oldest = clubRows.stream().min(OLDEST_ENDED_FIRST).orElseThrow();
        return new AdminClubSignalDetailQuery.ResultWaiting(oldest.recruitmentId(), oldest.title(), oldest.endedOn(),
                clubRows.size(), clubRows.stream().mapToLong(ResultWaitingRecruitmentRow::undecidedCount).sum());
    }

    /**
     * 7일 넘게 대기한 신청이 있는 동아리별 대기 신청 수·가장 오래된 신청 시각(동아리 신호 스펙 §7) —
     * GROUP BY club HAVING min(created_at) < 기준. 안쪽 EXISTS 가 없어 기본 alias 하나로 끝난다.
     * requestCount 는 그 동아리 대기 신청 전부다(7일 안 신청 포함). 목록 필터(EXISTS)와 같은 집합인지는 AdminClubSignalsControllerTest 가 본다.
     * clubIds 가 null 이면 운영 중 동아리 전체(홈 집계), 아니면 그 동아리만(페이지 재료 — 빈 목록은 넘기지 않는다).
     */
    private List<StaleJoinRequestRow> findStaleJoinRequestRows(ClubSignalCutoffs cutoffs, List<Long> clubIds) {
        NumberExpression<Long> requestCount = clubJoinRequest.count();
        DateTimeExpression<LocalDateTime> oldestRequestedAt = clubJoinRequest.createdAt.min();
        return queryFactory
                .select(club.id, requestCount, oldestRequestedAt)
                .from(clubJoinRequest)
                .join(clubJoinRequest.club, club)
                .where(pendingJoinRequestRow(),
                        club.status.eq(ClubStatus.ACTIVE), club.deletedAt.isNull(), clubIds == null ? null : club.id.in(clubIds))
                .groupBy(club.id)
                .having(oldestRequestedAt.lt(cutoffs.joinRequestedBefore()))
                .fetch()
                .stream()
                .map(row -> new StaleJoinRequestRow(row.get(club.id), row.get(requestCount), row.get(oldestRequestedAt)))
                .toList();
    }

    private BooleanExpression keywordContains(String keyword) {
        if (!StringUtils.hasText(keyword)) return null;
        // 태그와 같은 규칙으로 정리한다 — 앞의 '#'·보이지 않는 문자(태그 구분자 U+001F 포함)를 지우고 한글을 NFC 로 합친다.
        String normalized = TagRules.normalizeTag(keyword);
        if (normalized.isEmpty()) return null;

        // Hibernate HQL semantic 분석이 function() 의 String 반환 타입을 like 의 피연산자로
        // 인식하지 못하는 케이스가 있어, stringTemplate 으로 명시적 String 타입을 부여한 뒤
        // .contains() 로 비교한다. ilike 를 위해 lower() 로 양쪽을 소문자화한다.
        //
        // .contains() 는 다른 조건의 containsIgnoreCase 처럼 키워드의 '%'·'_'·'!' 를 QueryDSL 이 한 번
        // 이스케이프하고 escape '!' 절을 붙인다. 직접 이스케이프한 패턴을 .like() 에 넘기면 안 된다 —
        // QueryDSL 이 상수 안의 '!' 를 '!!' 로 한 번 더 바꿔 그 글자가 든 태그를 찾지 못한다(#1311).
        BooleanExpression tagMatch = Expressions.stringTemplate(
                "lower(function('array_to_string', {0}, {1}))",
                club.tags,
                TAG_SEPARATOR
        ).contains(normalized.toLowerCase(Locale.ROOT));

        // 학과는 단과대 동아리를 찾는 실제 단서라 검색 대상에 넣는다("회계학과" 로 찾기).
        // 분과·단과대학은 이미 전용 필터가 있어 키워드까지 태우지 않는다.
        //
        // centralClub 게이트는 표시 규칙과 검색을 맞추기 위한 것이다 — 중앙 전환 시 학과 값을
        // 보존하지만(스펙 결정 5) 화면에서는 전부 숨기므로, 게이트가 없으면 학생이 학과로 검색했을 때
        // 왜 걸렸는지 알 수 없는 중앙동아리가 결과에 섞인다. 회장도 총동연도 그 값을 볼 수 없다.
        BooleanExpression departmentMatch = club.centralClub.isFalse()
                .and(club.department.containsIgnoreCase(normalized));

        return club.name.containsIgnoreCase(normalized)
                .or(club.description.containsIgnoreCase(normalized))
                .or(departmentMatch)
                .or(tagMatch);
    }

    private BooleanExpression tagsOverlap(List<String> tags) {
        if (tags == null || tags.isEmpty()) return null;
        // HQL 이 ARRAY[...] literal 을 파싱하지 못하므로 콤마 문자열로 전달하고
        // SQL 측 string_to_array 로 펼친다 (PostgresFunctionContributor 참고).
        // 태그 자체에 콤마가 들어가는 케이스는 MVP 범위에서 발생하지 않는다.
        String csv = String.join(",", tags);
        // = true 로 명시 — Hibernate HQL semantic analyzer 가 사용자 정의 function 의
        // boolean 반환을 predicate 컨텍스트에서 인식하지 못하는 케이스를 우회.
        return Expressions.booleanTemplate(
                "function('array_overlap_text', {0}, {1}) = true",
                club.tags,
                csv
        );
    }

    private BooleanExpression activeDaysOverlap(Set<DayOfWeek> days) {
        if (days == null) return null;
        String csv = days.stream()
                .map(DayOfWeek::name)
                .collect(Collectors.joining(","));
        // active_days 는 CSV TEXT. array_overlap_csv 가 양쪽을 string_to_array 로 펼쳐
        // PostgreSQL && 로 한 원소라도 겹치는지 검사한다. 빈 문자열은 nullif 로 NULL 처리.
        return Expressions.booleanTemplate(
                "function('array_overlap_csv', {0}, {1}) = true",
                club.activeDays,
                csv
        );
    }

    private BooleanExpression recruitmentStatusFilter(RecruitmentStatusFilter filter) {
        if (filter == null) return null;
        LocalDate today = LocalDate.now(clock);
        return switch (filter) {
            case AVAILABLE -> JPAExpressions
                    .selectOne()
                    .from(recruitment)
                    .where(
                            recruitment.club.id.eq(club.id),
                            RecruitmentPredicates.availableToday(today)
                    )
                    .exists();
            case UPCOMING -> JPAExpressions
                    .selectOne()
                    .from(recruitment)
                    .where(
                            recruitment.club.id.eq(club.id),
                            recruitment.status.eq(RecruitmentStatus.OPEN),
                            recruitment.startDate.gt(today)
                    )
                    .exists();
            case CLOSED -> JPAExpressions
                    .selectOne()
                    .from(recruitment)
                    .where(
                            recruitment.club.id.eq(club.id),
                            recruitment.status.eq(RecruitmentStatus.CLOSED)
                                    .or(recruitment.endDate.isNotNull().and(recruitment.endDate.lt(today)))
                    )
                    .exists()
                    .and(JPAExpressions  // 활성 모집이 있으면 CLOSED 필터에서 제외
                            .selectOne()
                            .from(recruitment)
                            .where(
                                    recruitment.club.id.eq(club.id),
                                    RecruitmentPredicates.effectivelyOpen(today)
                            )
                            .notExists());
        };
    }

    private BooleanExpression centralClubEq(Boolean value) {
        return value == null ? null : club.centralClub.eq(value);
    }

    private BooleanExpression collegeEq(College value) {
        return value == null ? null : club.college.eq(value);
    }

    /**
     * 요청 사용자가 찜한 동아리만 통과시키는 exists 서브쿼리. null 이면 필터 미적용.
     * ClubFavorite 의 @SQLRestriction(deleted_at IS NULL) 이 서브쿼리에도 적용되어
     * 해제(soft-delete)된 찜은 자동 제외된다 — 별도 deletedAt 조건을 중복으로 두지 않는다.
     */
    private BooleanExpression favoritedBy(Long userId) {
        if (userId == null) {
            return null;
        }
        return JPAExpressions.selectOne()
                .from(clubFavorite)
                .where(clubFavorite.club.eq(club), clubFavorite.user.id.eq(userId))
                .exists();
    }

    private OrderSpecifier<?>[] applySort(ClubSortOption sortOption) {
        return switch (sortOption) {
            case DEADLINE_SOON -> {
                // min(endDate) 후보는 "오늘 지원 가능한 모집(시작됐고 미만료)" 으로 한정한다.
                // 만료-OPEN(과거 endDate)·모집예정(startDate 미도래)이 min 에 섞이면 지원 불가
                // 동아리가 최상단에 오는 오정렬이 난다. 상시모집(endDate NULL)은 마감 자체가
                // 없으므로 min() 이 NULL 을 무시해 자연 제외되고 NullsLast 로 내려간다.
                LocalDate today = LocalDate.now(clock);
                yield new OrderSpecifier<?>[]{
                        new OrderSpecifier<>(
                                Order.ASC,
                                JPAExpressions.select(recruitment.endDate.min())
                                        .from(recruitment)
                                        .where(recruitment.club.eq(club)
                                                .and(RecruitmentPredicates.availableToday(today))),
                                OrderSpecifier.NullHandling.NullsLast
                        ),
                        club.createdAt.desc()
                };
            }
            case ALPHABETICAL -> new OrderSpecifier<?>[]{ club.name.asc() };
            // RECENT 는 전환기 alias — stale FE 번들의 sort=RECENT 를 추천순으로 흡수한다(ClubSortOption 참고).
            case RECOMMENDED, RECENT -> {
                LocalDate today = LocalDate.now(clock);
                String hourBucket = ClubRecommendationPolicy.hourBucket(LocalDateTime.now(clock));

                // 그룹 1·2 합집합은 RecruitmentDisplayStatus.resolve() 의 OPEN·ALWAYS_OPEN 과 동치지만,
                // 1·2 경계는 표시 상태가 아니라 기간 길이로 가른다: 기간 30일 이하 모집중=1, 상시·30일 초과=2,
                // 예정·마감·없음=3 (그룹 3 내부에 상태 하위 우선순위를 두지 않는다 — 스펙 §3).
                // 기간을 길게 잡은 모집이 그룹 1을 계속 차지하지 않게 한다(ClubRecommendationPolicy 참고).
                // when 조건들이 상호 배타라 평가 순서 무관, 다중 모집은 MIN 으로 가장 좋은 상태를 취한다.
                BooleanExpression openAndStarted = recruitment.status.eq(RecruitmentStatus.OPEN)
                        .and(recruitment.startDate.loe(today));
                // 템플릿 전체를 괄호로 감싼다 — QueryDSL 은 TemplateExpression 에 괄호를 치지 않아 .not() 이
                // "not a <= b + 30 day" 로 직렬화된다. 지금 HQL 우선순위로도 의미는 맞지만 해석 의존을 없앤다.
                BooleanExpression withinOpenGroupPeriod = Expressions.booleanTemplate(
                        "({0} <= {1} + " + ClubRecommendationPolicy.OPEN_GROUP_MAX_PERIOD_DAYS + " day)",
                        recruitment.endDate, recruitment.startDate);
                NumberExpression<Integer> statusPriority = Expressions.asNumber(
                        JPAExpressions
                                .select(new CaseBuilder()
                                        .when(openAndStarted.and(recruitment.endDate.goe(today))
                                                .and(withinOpenGroupPeriod))
                                        .then(ClubRecommendationPolicy.PRIORITY_OPEN)
                                        .when(openAndStarted.and(recruitment.endDate.isNull()
                                                .or(recruitment.endDate.goe(today).and(withinOpenGroupPeriod.not()))))
                                        .then(ClubRecommendationPolicy.PRIORITY_ALWAYS_OPEN)
                                        .otherwise(ClubRecommendationPolicy.PRIORITY_OTHERS)
                                        .min())
                                .from(recruitment)
                                .where(recruitment.club.eq(club)));

                // KST 1시간 bucket deterministic random — 같은 bucket 동안 페이지네이션이 안정적이고
                // 시간이 바뀌면 순서가 순환한다. categoryShuffle 은 시간대별 카테고리 순환 성분으로,
                // 카테고리 필터가 걸리면 결과 집합 안에서 상수가 되어 자동 무효화된다.
                // 직접 호출 문법을 쓴다 — JPA function('...') 문법은 등록된 반환 타입(Double)을 무시해
                // 산술 컨텍스트에서 "JdbcType for java.lang.Object" 해석 오류가 난다(술어 컨텍스트만 관대).
                NumberExpression<Double> clubShuffle = Expressions.numberTemplate(Double.class,
                        "hourly_shuffle({0}, {1})", club.id, hourBucket);
                NumberExpression<Double> categoryShuffle = Expressions.numberTemplate(Double.class,
                        "hourly_shuffle({0}, {1})", club.category, hourBucket);

                // 활동점수 — ClubMetricRefreshJob 이 매시 집계한 0~1 값. 행이 없으면(배치 전 신규) coalesce 0.
                // 산식 전체를 단일 템플릿으로 내린다 — QueryDSL 산술 체인(multiply/add)은 서브쿼리
                // coalesce 표현식의 결과 타입을 추론하지 못해 런타임 IllegalArgumentException(MULT)이 난다.
                NumberExpression<Double> finalScore = Expressions.numberTemplate(Double.class,
                        "({0} * {1} + {2} * {3}) * {4} + coalesce({5}, 0.0) * {6}",
                        clubShuffle, ClubRecommendationPolicy.CLUB_SHUFFLE_WEIGHT,
                        categoryShuffle, ClubRecommendationPolicy.CATEGORY_SHUFFLE_WEIGHT,
                        ClubRecommendationPolicy.RANDOM_WEIGHT,
                        JPAExpressions.select(clubMetric.activityScore)
                                .from(clubMetric)
                                .where(clubMetric.clubId.eq(club.id)),
                        ClubRecommendationPolicy.ACTIVITY_WEIGHT);

                yield new OrderSpecifier<?>[]{
                        new OrderSpecifier<>(Order.ASC,
                                statusPriority.coalesce(ClubRecommendationPolicy.PRIORITY_OTHERS),
                                OrderSpecifier.NullHandling.NullsLast),
                        new OrderSpecifier<>(Order.DESC, finalScore),
                        // 동점 시 페이지네이션이 흔들리지 않도록 하는 deterministic tie-breaker.
                        club.id.asc()
                };
            }
            case POPULAR -> popularOrderSpecifiers();
            // 관심도순 — 홈 "관심도가 높은 동아리" 전용. 최근 7일 조회 행동만 보고(회원 수·지원자 수가
            // 아니다), 동점이면 POPULAR 티어로 내려간다. 배포 직후처럼 관심도가 전 동아리 0 인 구간에서
            // 정렬이 사실상 club.id 순으로 무너지지 않게 하는 지점이다 — 그때는 기존 인기순 그대로 보인다.
            case INTEREST -> {
                // 배치 전 신규 동아리는 metric 행 자체가 없다. NULL 을 NullsLast 로 흘리면 0 점 동아리들보다
                // 더 뒤로 밀려 인기순 폴백의 구제를 받지 못하고 목록 최하단에 박힌다 — 정각 사이에 ACTIVE 로
                // 전환된 동아리가 최대 한 시간 동안 그렇게 된다. coalesce 로 0 점과 같은 자리에 두어
                // 아래 폴백 티어가 순서를 정하게 한다.
                NumberExpression<Double> interestScore = Expressions.numberTemplate(Double.class,
                        "coalesce({0}, 0.0)",
                        JPAExpressions.select(clubMetric.interestScore)
                                .from(clubMetric)
                                .where(clubMetric.clubId.eq(club.id)));
                OrderSpecifier<?>[] popularFallback = popularOrderSpecifiers();
                OrderSpecifier<?>[] specifiers = new OrderSpecifier<?>[popularFallback.length + 1];
                specifiers[0] = new OrderSpecifier<>(Order.DESC, interestScore);
                System.arraycopy(popularFallback, 0, specifiers, 1, popularFallback.length);
                yield specifiers;
            }
        };
    }

    /**
     * 인기순 티어 — 활성 모집 지원자수 → 즐겨찾기수 → 최근 활성 모집 시작일 → 생성일.
     * POPULAR 의 본체이자 INTEREST 의 동점 폴백이라 한 곳에 둔다(두 벌로 갈라지면 조용히 어긋난다).
     */
    private OrderSpecifier<?>[] popularOrderSpecifiers() {
        LocalDate today = LocalDate.now(clock);

        // tier 1: 활성 모집들의 application 수 합
        var applicationCount = JPAExpressions.select(application.count())
                .from(application)
                .join(application.recruitment, recruitment)
                .where(recruitment.club.eq(club),
                        recruitment.status.eq(RecruitmentStatus.OPEN),
                        recruitment.startDate.loe(today),
                        recruitment.endDate.isNull().or(recruitment.endDate.goe(today)));

        // tier 2: 즐겨찾기 수
        var favoriteCount = JPAExpressions.select(clubFavorite.count())
                .from(clubFavorite)
                .where(clubFavorite.club.eq(club));

        // tier 3: 가장 최근 활성 모집의 시작일
        var latestActiveStart = JPAExpressions.select(recruitment.startDate.max())
                .from(recruitment)
                .where(recruitment.club.eq(club),
                        recruitment.status.eq(RecruitmentStatus.OPEN),
                        recruitment.startDate.loe(today),
                        recruitment.endDate.isNull().or(recruitment.endDate.goe(today)));

        // tier 1·2 는 COUNT 가 0 반환 → DESC 정렬 시 자연스럽게 후순위.
        // tier 3 만 활성 모집 부재 시 NULL 가능 → NULLS LAST 명시.
        return new OrderSpecifier<?>[]{
                new OrderSpecifier<>(Order.DESC, applicationCount),
                new OrderSpecifier<>(Order.DESC, favoriteCount),
                new OrderSpecifier<>(Order.DESC, latestActiveStart, OrderSpecifier.NullHandling.NullsLast),
                club.createdAt.desc()
        };
    }

    /** 신호 모집 한 건 — 페이지 재료와 홈 집계가 같은 문장으로 읽는다. endedOn 은 ClubSignalPolicy#endedOn(신호 모집은 항상 non-null). */
    private record ResultWaitingRecruitmentRow(Long recruitmentId, Long clubId, String title, LocalDate endedOn,
                                               long undecidedCount) {
    }

    /** 7일 넘게 대기한 신청이 있는 동아리 한 곳 — 대기 신청 전부의 수와 가장 오래된 신청 시각(system regime 벽시계). */
    private record StaleJoinRequestRow(Long clubId, long requestCount, LocalDateTime oldestRequestedAt) {
    }
}
