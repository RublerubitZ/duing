package com.duing.domain.application.repository;

import com.duing.domain.application.service.dto.query.AdminApplicantQuery;
import com.duing.domain.application.service.dto.query.ApplicantNeighborsQuery;
import com.duing.domain.application.service.dto.query.ApplicantRowQuery;
import com.duing.domain.application.service.dto.query.ApplicantSearchCondition;
import java.util.List;

public interface ApplicationRepositoryCustom {

    /**
     * 운영진 지원자 목록 조회.
     * 정렬: createdAt DESC (최신 지원자가 위).
     * filter 의 모든 필드는 옵셔널 — null 이면 해당 조건 미적용.
     * currentUserId 에 해당하는 운영진의 평가 점수를 myScore 로 함께 반환한다 (없으면 null).
     * ASSIGNED InterviewSchedule 이 가리키는 슬롯의 startTime 을 interviewStartAt 으로 반환한다
     * (없거나 CANCELLED 면 null).
     */
    List<ApplicantRowQuery> searchApplicants(Long recruitmentId, Long currentUserId, ApplicantSearchCondition condition);

    /**
     * 동일 필터 컨텍스트에서 createdAt desc 정렬 기준 prev/next applicationId 를 반환한다.
     * prev = pivot 보다 createdAt 이 큰 (더 최근, UI 상 위) 것 중 가장 가까운 것.
     * next = pivot 보다 createdAt 이 작은 (더 오래된, UI 상 아래) 것 중 가장 가까운 것.
     * 해당 방향의 이웃이 없으면 null 을 반환한다.
     */
    ApplicantNeighborsQuery findNeighbors(Long recruitmentId, Long applicationId, ApplicantSearchCondition condition);

    /**
     * 총동연 지원자 목록 조회. {@link #searchApplicants} 와 같은 조건 빌더를 쓰되 평가·면접을 조인하지 않는다
     * — 관리자 화면은 점수·면접 일정을 보지 않으므로 그만큼 가벼운 쿼리로 끝낸다.
     * {@code oldestFirst} 가 참이면 먼저 제출한 순, 거짓이면 운영진 목록과 같은 최근 제출 순이다.
     */
    List<AdminApplicantQuery> searchApplicantsForAdmin(Long recruitmentId, ApplicantSearchCondition condition,
                                                       boolean oldestFirst);

    /**
     * 지금 트랜잭션의 엔티티 UPDATE 를 건마다 왕복하지 않고 묶어 보낸다 — 전역 설정(hibernate.jdbc.batch_size)은 켜져 있지 않다.
     * 세션 단위 설정이라 트랜잭션 안에서 불러야 하고, 그 트랜잭션이 끝나면 사라진다.
     */
    void batchUpdatesInCurrentTransaction();
}
