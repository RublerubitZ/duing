package com.duing.domain.application.repository;

import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.recruitment.repository.RecruitmentCountRow;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.hibernate.jpa.SpecHints;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface ApplicationRepository extends JpaRepository<Application, Long>, ApplicationRepositoryCustom {

    boolean existsByRecruitmentIdAndUserId(Long recruitmentId, Long userId);

    long countByRecruitmentId(Long recruitmentId);

    /** 이 회원이 지원서를 낸 모집 — AI 추천이 이미 지원한 동아리를 다시 권하지 않는 데 쓴다. */
    @Query("SELECT a.recruitment.id FROM Application a "
            + "WHERE a.user.id = :userId AND a.recruitment.id IN :recruitmentIds")
    Set<Long> findRecruitmentIdsByUserIdAndRecruitmentIdIn(
            @Param("userId") Long userId, @Param("recruitmentIds") Collection<Long> recruitmentIds);

    /**
     * 지원자 목록에 보이는 지원서 수 — 목록처럼 탈퇴한 지원자의 지원서는 세지 않는다(#1594).
     * 삭제·질문 수정 가드는 지원서가 남아 있는지를 보므로 {@link #countByRecruitmentId} 를 쓴다(공개 지원자 수도 이 수정 범위 밖이라 그대로 그 메서드를 쓴다).
     */
    @Query("SELECT COUNT(a) FROM Application a JOIN a.user u "
            + "WHERE a.recruitment.id = :recruitmentId AND a.deletedAt IS NULL AND u.deletedAt IS NULL")
    long countByRecruitmentIdExcludingWithdrawnApplicants(@Param("recruitmentId") Long recruitmentId);

    // 모집을 함께 읽는 목록 조회는 r.form 도 함께 읽는다 — mappedBy @OneToOne 은 LAZY 가 듣지 않아 모집마다 양식 SELECT 가 하나씩 나간다.
    @Query("SELECT a FROM Application a "
            + "JOIN FETCH a.recruitment r "
            + "JOIN FETCH r.club "
            + "LEFT JOIN FETCH r.form "
            + "WHERE a.user.id = :userId "
            + "  AND a.status IN :statuses "
            + "ORDER BY a.createdAt DESC")
    List<Application> findByUserIdAndStatusInOrderByCreatedAtDesc(
            @Param("userId") Long userId,
            @Param("statuses") Set<ApplicationStatus> statuses);

    @Query("SELECT a FROM Application a "
            + "JOIN FETCH a.user "
            + "WHERE a.recruitment.id = :recruitmentId "
            + "ORDER BY a.createdAt ASC")
    List<Application> findByRecruitmentIdOrderByCreatedAtAsc(@Param("recruitmentId") Long recruitmentId);

    /**
     * 지원자 상세 조회용 페치 조인.
     * recruitment → club, recruitment → form(nullable) 을 한 번에 로드해 N+1 을 방지한다.
     */
    @Query("SELECT a FROM Application a "
            + "JOIN FETCH a.recruitment r "
            + "JOIN FETCH r.club "
            + "JOIN FETCH a.user "
            + "LEFT JOIN FETCH r.form "
            + "WHERE a.id = :applicationId")
    Optional<Application> findWithRecruitmentAndClubById(@Param("applicationId") Long applicationId);

    /**
     * 인가 확인용 경량 조회 — 지원자(User) 등 상세 데이터를 로드하지 않고 소속 동아리 ID 만 가져온다.
     * 비인가 요청에서 전화번호 등 민감 데이터를 메모리에 올리지 않도록, 상세 페치보다 먼저 호출한다.
     * recruitment·club 을 명시적으로 inner join 해 {@link #findWithRecruitmentAndClubById} 와 동일하게
     * soft-delete(@SQLRestriction) 된 모집/동아리를 걸러 두 조회의 가시성을 일치시킨다.
     */
    @Query("SELECT c.id FROM Application a JOIN a.recruitment r JOIN r.club c WHERE a.id = :applicationId")
    Optional<Long> findClubIdByApplicationId(@Param("applicationId") Long applicationId);

    /**
     * 상태만 읽는 경량 조회 — 지원서 엔티티(답변 jsonb)를 1차 캐시에 올리지 않는다(ClubRepository#findStatusById 와 같은 모양).
     * 면접 수동 배정이 결과를 정한 지원을 거절할 때 쓴다. soft delete 된 지원은 @SQLRestriction 으로 빈 값이다.
     */
    @Query("SELECT a.status FROM Application a WHERE a.id = :applicationId")
    Optional<ApplicationStatus> findStatusById(@Param("applicationId") Long applicationId);

    /**
     * 넘긴 지원 중 상태가 넘긴 상태 가운데 하나인 것의 id — 상태만 읽어 지원서 엔티티(답변 jsonb)를 1차 캐시에 올리지 않는다.
     * 면접 자동 배정이 결과를 정하지 않은 응답자만 고를 때 쓴다(statuses = {@link ApplicationStatus#activeSet()}).
     * soft delete 된 지원은 @SQLRestriction 으로 빠진다(후보가 아니다).
     */
    @Query("SELECT a.id FROM Application a WHERE a.id IN :applicationIds AND a.status IN :statuses")
    List<Long> findIdsByIdInAndStatusIn(@Param("applicationIds") Collection<Long> applicationIds,
                                        @Param("statuses") Collection<ApplicationStatus> statuses);

    /**
     * 배치 잡 등에서 다건 페치 조인 조회용. {@link #findWithRecruitmentAndClubById} 의 plural 버전으로,
     * recruitment → club, user, recruitment → form(nullable) 을 한 번에 로드해 N+1 을 방지한다.
     */
    @Query("SELECT a FROM Application a "
            + "JOIN FETCH a.recruitment r "
            + "JOIN FETCH r.club "
            + "JOIN FETCH a.user "
            + "LEFT JOIN FETCH r.form "
            + "WHERE a.id IN :applicationIds")
    List<Application> findAllWithRecruitmentAndClubByIdIn(@Param("applicationIds") Collection<Long> applicationIds);

    /**
     * 자동배정용 — 특정 모집의 특정 상태 지원자 전체 조회. user fetch join 으로 N+1 방지.
     */
    @Query("SELECT a FROM Application a JOIN FETCH a.user WHERE a.recruitment.id = :recruitmentId AND a.status = :status")
    List<Application> findByRecruitmentIdAndStatus(
            @Param("recruitmentId") Long recruitmentId,
            @Param("status") ApplicationStatus status);

    /**
     * 라운드 생성 시 대상 지원서 행을 잠가 동시 생성 race 를 직렬화한다 (스펙 §7).
     * 다른 처리가 잡고 있는 행은 기다리지 않고 바로 409 로 끝난다(timeout 0 = NOWAIT) — 모집 행을 쥔 채 기다리지 않으므로
     * 잠금 순서가 다른 처리와도 교착하지 않는다. 아래 FORCE_INCREMENT 조회도 NOWAIT 로 나간다.
     * <p>
     * version 은 올리지 않는다(FORCE_INCREMENT 는 건마다 UPDATE 를 보낸다) — 상태를 바꾸지 않는 지원서는 {@link #increaseVersions} 로 올려야 한다.
     * 이 트랜잭션에서 지원서를 처음 읽는 조회여야 한다(먼저 읽었으면 잠금이 1차 캐시의 낡은 상태를 돌려준다).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = SpecHints.HINT_SPEC_LOCK_TIMEOUT, value = "0"))
    @Query("SELECT a FROM Application a WHERE a.id IN :ids ORDER BY a.id ASC")
    List<Application> findAllByIdInForRoundCreation(@Param("ids") Collection<Long> ids);

    /**
     * 잠근 지원서의 version 을 한 문장으로 올린다 — 전이 없이 멤버십만 생기는 후보(INTERVIEW_PENDING 재수용)는 더티 체킹이 없어
     * version 이 오르지 않는데, 그 사이 잠금 없이 @Version 만 쓰는 updateStatus 가 끼어들면 "합격 처리된 지원자가 활성 멤버십 보유"
     * 불일치가 생긴다. 올려 두면 그 상태 변경이 낙관적 충돌(409)로 떨어진다 (스펙 §16-7).
     * 이미 읽은 엔티티의 version 은 그대로이므로, 부른 뒤 같은 트랜잭션에서 그 엔티티를 바꾸지 않는다.
     */
    @Modifying
    @Query("UPDATE Application a SET a.version = a.version + 1 WHERE a.id IN :ids")
    void increaseVersions(@Param("ids") Collection<Long> ids);

    /**
     * 면접 가능 시간 응답이 자기 지원서 행을 잠근다. 상태를 바꾸지 않는 처리라 version 을 강제로 올려(FORCE_INCREMENT)
     * 동시 상태 변경이 낙관적 충돌(409)로 떨어지게 한다 (스펙 §16-7).
     */
    @Lock(LockModeType.PESSIMISTIC_FORCE_INCREMENT)
    @Query("SELECT a FROM Application a WHERE a.id IN :ids ORDER BY a.id ASC")
    List<Application> findAllByIdInForUpdate(@Param("ids") Collection<Long> ids);

    /**
     * 일괄 불합격의 첫 조회 — 인가할 동아리, 잠글 지원자, 그리고 <b>잠그기 전</b> version. 모집·동아리를 inner join 하는 까닭은
     * {@link #findClubIdByApplicationId} 와 같다(삭제된 모집·동아리의 지원서는 없는 지원서다).
     * 호출하는 쪽이 트랜잭션 밖(NOT_SUPPORTED)이라, 읽고 바로 커넥션을 돌려주도록 자기 트랜잭션을 연다.
     */
    @Transactional(readOnly = true)
    @Query("SELECT a.id AS applicationId, a.version AS version, a.user.id AS applicantId, c.id AS clubId "
            + "FROM Application a JOIN a.recruitment r JOIN r.club c WHERE a.id IN :ids")
    List<StatusChangeTargetRow> findStatusChangeTargets(@Param("ids") Collection<Long> ids);

    /**
     * 일괄 불합격이 바꿀 지원서를 번호 순으로 잠근다 — 여러 건을 한 트랜잭션에서 잡으므로 순서가 엇갈리면 교착한다.
     * 이 트랜잭션에서 지원서를 처음 읽는 조회여야 한다(먼저 읽었으면 잠금이 1차 캐시의 낡은 상태를 돌려준다).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Application a WHERE a.id IN :ids ORDER BY a.id ASC")
    List<Application> findAllByIdInForStatusChange(@Param("ids") Collection<Long> ids);

    /** 폐쇄 정리 대상. 번호 순인 까닭(아래 운영 중단 정리도 같다): UPDATE 가 읽은 순서로 나가, 일괄 불합격의 잠금 순서와 엇갈리면 교착한다. */
    @Query("SELECT a FROM Application a JOIN FETCH a.recruitment r LEFT JOIN FETCH r.form "
            + "WHERE r.id IN :recruitmentIds AND a.status IN :statuses ORDER BY a.id ASC")
    List<Application> findByRecruitmentIdInAndStatusIn(
            @Param("recruitmentIds") Collection<Long> recruitmentIds,
            @Param("statuses") Collection<ApplicationStatus> statuses);

    /**
     * 운영 중단 동아리 남은 미결 정리(스펙 §3-1) — 그 동아리의 삭제되지 않은 모집(마감 포함)에 달린 결과 미정 지원서.
     * 판정은 ClubRepositoryImpl#undecidedApplicationRow(목록 필터·행 건수·홈 집계)와 같아야 한다 — 엔티티를 바꿔야 해서
     * JPQL 로 다시 쓴 두 번째 벌이라, 바꿀 때 함께 바꾸고 AdminClubPendingCleanupControllerTest 의 동치 테스트가 묶는다.
     * 변경기가 recruitment.isUseInterview() 를 읽어 페치 조인한다. 지원서 삭제 제외는 루트 엔티티의 @SQLRestriction 이 붙인다
     * (모집 삭제 제외는 조인이라 명시).
     * 지원자(users)는 조인하지 않는다 — 탈퇴한 사람의 지원서도 정리 대상이다.
     */
    @Query("SELECT a FROM Application a JOIN FETCH a.recruitment r LEFT JOIN FETCH r.form "
            + "WHERE r.club.id = :clubId AND r.deletedAt IS NULL AND a.status IN :statuses ORDER BY a.id ASC")
    List<Application> findByClubIdAndStatusIn(
            @Param("clubId") Long clubId,
            @Param("statuses") Collection<ApplicationStatus> statuses);

    /**
     * 미처리 지원서 리마인더 후보 — 제출 뒤 기준 시각이 지나도록 SUBMITTED 로 남은 지원서를 모집별로 센다.
     * 모집은 raw status OPEN(마감일이 지난 심사 기간 포함), 동아리는 ACTIVE 만 — DeadlineNotificationJob 후보와 같은 동아리 규칙.
     * created_at 은 system regime 이라 {@code submittedBefore} 도 TimeMapper.systemNow 기준으로 넘긴다.
     * 탈퇴한 지원자의 지원서는 세지 않는다 — 운영진 지원자 목록이 지원자를 조인해 빼므로, 세면 목록에 없어 치울 수 없는 건이 남는다(#1594).
     */
    @Query(value = """
            SELECT r.id AS recruitmentId, r.club_id AS clubId, r.title AS title, COUNT(a.id) AS pendingCount
              FROM application a
              JOIN users u ON u.id = a.user_id
              JOIN recruitment r ON r.id = a.recruitment_id
              JOIN club c ON c.id = r.club_id
             WHERE a.status = 'SUBMITTED' AND a.deleted_at IS NULL AND a.created_at <= :submittedBefore
               AND u.deleted_at IS NULL
               AND r.status = 'OPEN' AND r.deleted_at IS NULL
               AND c.status = 'ACTIVE' AND c.deleted_at IS NULL
             GROUP BY r.id, r.club_id, r.title
            """, nativeQuery = true)
    List<PendingApplicationRow> findPendingReminderCandidates(@Param("submittedBefore") LocalDateTime submittedBefore);

    /**
     * 총동연 모집 목록의 미처리 열 — 모집별 SUBMITTED 지원서 수와 가장 오래된 제출 시각(created_at, system regime).
     * 미처리 정의는 리마인더 후보와 같다(보류·합격·불합격은 처리, 철회는 소프트 삭제라 제외, 탈퇴한 지원자의 지원서도 제외).
     * 운영진 통계 요약(GeneralRecruitmentStatsService#getSummary)도 이 쿼리를 단건({@code List.of(recruitmentId)})으로 쓴다 —
     * 미처리 정의를 바꾸면 두 화면이 같이 바뀐다.
     * 미처리가 없는 모집은 행이 없다. 빈 컬렉션으로 부르지 않는다({@code IN ()} 은 SQL 오류).
     */
    @Query(value = """
            SELECT a.recruitment_id AS recruitmentId, COUNT(a.id) AS pendingCount, MIN(a.created_at) AS oldestSubmittedAt
              FROM application a
              JOIN users u ON u.id = a.user_id
             WHERE a.recruitment_id IN (:recruitmentIds) AND a.status = 'SUBMITTED' AND a.deleted_at IS NULL
               AND u.deleted_at IS NULL
             GROUP BY a.recruitment_id
            """, nativeQuery = true)
    List<PendingApplicationStatsRow> findPendingStatsByRecruitmentIds(
            @Param("recruitmentIds") Collection<Long> recruitmentIds);

    /**
     * 기간 종료 자동 마감을 막는 "결과 없는 지원" 수(모집별) — 잡의 마감 판정과 화면의 자동 마감 전망(운영진 통계 요약·
     * 총동연 목록)과 총동연 주간 브리핑의 이번 주 끝나는 모집 '결과 안 정한 지원' 수가 이 한 쿼리를 쓴다(#1572). 운영진 지원자 목록처럼 탈퇴한 지원자의 지원서는 세지 않는다(#1635) —
     * 운영진도 지원자도 처리할 수 없어, 세면 그 모집은 수동 마감 말고는 닫히지 않는다.
     * 건수가 0 인 모집은 행이 없다. 빈 컬렉션으로 부르지 않는다.
     */
    @Query("SELECT a.recruitment.id AS recruitmentId, COUNT(a) AS itemCount FROM Application a JOIN a.user u "
            + "WHERE a.recruitment.id IN :recruitmentIds AND a.status IN :statuses "
            + "AND a.deletedAt IS NULL AND u.deletedAt IS NULL GROUP BY a.recruitment.id")
    List<RecruitmentCountRow> countByRecruitmentIdsAndStatusInExcludingWithdrawnApplicants(
            @Param("recruitmentIds") Collection<Long> recruitmentIds,
            @Param("statuses") Collection<ApplicationStatus> statuses);

    /**
     * 보관기간을 넘긴 soft-delete 지원서의 자유서술 답변(jsonb)을 비운다(이미 빈 답변은 제외 — 멱등).
     * 대상이 soft-delete 행이라 @SQLRestriction 을 우회하려 nativeQuery 를 쓴다.
     */
    @Modifying(clearAutomatically = true)
    @Query(value = "UPDATE application SET answers = '[]'::jsonb WHERE deleted_at < :cutoff AND answers <> '[]'::jsonb",
            nativeQuery = true)
    int scrubExpiredApplicationAnswers(@Param("cutoff") LocalDateTime cutoff);

    /**
     * 마감 6개월(closedCutoffDate) 또는 탈퇴 45일(withdrawnCutoff)이 지난 지원서의 자유서술(TEXT) 답변을 placeholder 로
     * 치환한다(스펙 §3.2). 답변 원소에는 유형이 없어 recruitment_form.questions 와 questionId 로 조인한다 — 매칭되지
     * 않거나 questionId 가 null 인 답변은 자유서술 가능성이 있어 TEXT 로 간주한다. 선택형(choiceId)·무응답([] / [""])은
     * 유지한다. 이미 파기된 행(answers_purged_at IS NOT NULL)과 soft-delete 행(기존 45일 규칙이 전체를 비움)은 제외한다.
     * 마감 앵커 LEAST(closed_at::date, end_date) 는 NULL 을 무시하고 둘 다 NULL 이면 NULL 이라 비교가 false(스킵)다.
     * version+1 은 @DynamicUpdate 가 없는 Application 의 전 컬럼 UPDATE(동시 최종 확정·지원 취소)가 파기 전 answers 를
     * 되살리지 못하게 한다 — 상대는 OptimisticLock(409)으로 실패한다.
     */
    @Modifying(clearAutomatically = true)
    @Query(value = """
            UPDATE application a
               SET answers = (
                     SELECT COALESCE(jsonb_agg(
                                CASE WHEN COALESCE(question.qtype, 'TEXT') = 'TEXT'
                                      AND jsonb_array_length(answer.elem -> 'values') > 0
                                      AND (answer.elem -> 'values' ->> 0) <> ''
                                     THEN jsonb_set(answer.elem, ARRAY['values'], jsonb_build_array(CAST(:placeholder AS text)))
                                     ELSE answer.elem END
                                ORDER BY answer.ord), '[]'::jsonb)
                       FROM jsonb_array_elements(a.answers) WITH ORDINALITY AS answer(elem, ord)
                       LEFT JOIN LATERAL (
                            SELECT question_element ->> 'type' AS qtype
                              FROM recruitment_form form, jsonb_array_elements(form.questions) question_element
                             WHERE form.recruitment_id = a.recruitment_id
                               AND question_element ->> 'id' = answer.elem ->> 'questionId'
                             LIMIT 1) question ON TRUE),
                   answers_purged_at = NOW(),
                   version = version + 1
              FROM recruitment r, users u
             WHERE r.id = a.recruitment_id AND u.id = a.user_id
               AND a.answers_purged_at IS NULL
               AND a.deleted_at IS NULL
               AND (LEAST(r.closed_at::date, r.end_date) < :closedCutoffDate
                    OR u.deleted_at < :withdrawnCutoff)
            """, nativeQuery = true)
    int purgeExpiredTextAnswers(@Param("closedCutoffDate") LocalDate closedCutoffDate,
                                @Param("withdrawnCutoff") LocalDateTime withdrawnCutoff,
                                @Param("placeholder") String placeholder);

    /** 주간 브리핑 — 기간에 제출된 지원서(감사 created_at). 철회(소프트 삭제)는 빠진다. from 포함·to 미만. */
    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(LocalDateTime from, LocalDateTime to);
}
