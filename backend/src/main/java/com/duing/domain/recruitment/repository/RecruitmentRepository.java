package com.duing.domain.recruitment.repository;

import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.service.dto.query.RecruitmentClosedViaQuery;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RecruitmentRepository extends JpaRepository<Recruitment, Long>, RecruitmentRepositoryCustom {

    /** 양식을 함께 읽는다 — mappedBy @OneToOne 은 LAZY 가 듣지 않아 모집마다 양식 SELECT 가 하나씩 나간다. */
    @Override
    @EntityGraph(attributePaths = "form")
    List<Recruitment> findAllById(Iterable<Long> recruitmentIds);

    /**
     * 모집 스코프 경로(가입 코드 등)의 clubId↔recruitmentId 소속 대조용 조회 — 타 동아리 모집은
     * 조회되지 않아야 존재 여부 열거를 막을 수 있다(불일치 404).
     * {@code @SQLRestriction} 이 적용되는 JPQL 파생 쿼리라 soft-delete 된 모집은 자동으로 제외된다.
     */
    Optional<Recruitment> findByIdAndClubId(Long recruitmentId, Long clubId);

    /**
     * 모집 행을 배타 잠금으로 읽는다 — 삭제와 "모집에 딸린 가입 코드 발급"을 직렬화한다.
     *
     * <p>가입 코드 생성이 모집 상태를 더 이상 보지 않게 되면서(스펙 v2 4.2) 삭제(CLOSED 전용)와
     * 발급이 같은 모집에서 동시에 일어날 수 있다. 잠그지 않으면 "삭제가 활성 코드 0건을 확인한 직후
     * 발급된 코드"가 삭제된 모집에 매달린 채 살아남아, 학생이 계속 유입되는 고아 코드가 된다.
     * 두 경로 모두 모집 → 코드 순으로만 잠그므로 잠금 순서 사이클이 없다.
     *
     * <p>마감(close)과 면접 라운드 생성(createRound)도 같은 잠금을 쓴다 — 라운드 생성이 OPEN 을 확인한
     * 뒤 마감이 커밋되면 마감된 모집에 라운드가 잔존하기 때문이다(아카이브 스펙 §9). 소비 경로가 잠그는
     * 순서는 모집 → 지원서 / 모집 → 가입 코드로 모두 모집이 먼저라 사이클이 없다.
     *
     * <p>모집 수정(update)도 첫 조회로 이 잠금을 쓰고, 질문 목록을 보낼 때(자체 폼 수정 화면은 늘 보낸다)는
     * 모집 → 폼 FOR UPDATE(lockFormForQuestionChange) 순으로 잠근다.
     * ⚠ 제출은 폼 FOR SHARE → 지원 INSERT(모집 FK 의 KEY SHARE) 순이라 방향이 반대다 — PESSIMISTIC_WRITE 는 PG 에서
     * FOR NO KEY UPDATE 라 KEY SHARE 와 충돌하지 않아 교착이 없지만, 잠금 모드가 FOR UPDATE 로 바뀌는 순간
     * 수정(모집 → 폼 UPDATE) ↔ 제출(폼 SHARE → 모집 KEY SHARE) 교착이 된다(가드: RecruitmentRowLockModeTest).
     *
     * <p>총동연 강제 마감(forceClose)도 이 잠금을 쓴다. 모집 생성(create)은 {@link #findOpenByClubIdForUpdate} 로 잠근다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT recruitment FROM Recruitment recruitment WHERE recruitment.id = :recruitmentId")
    Optional<Recruitment> findByIdForUpdate(@Param("recruitmentId") Long recruitmentId);

    /**
     * 동아리의 OPEN 모집 1건을 행 잠금으로 읽는다 — 새 모집을 만들기 전에 기간이 지난 OPEN 모집을 자동 마감할 때 쓴다(create).
     * endDate 는 거르지 않는다. uk_recruitment_club_active(V38)가 동아리당 1건을 보장한다.
     * 잠그지 않으면 옛 값을 읽은 전 컬럼 UPDATE 가 그 사이 커밋된 수정(기간 연장 등)을 되돌린다.
     * club 을 조인하지 않는다(조인하면 잠금이 club 행까지 번진다). 동아리당 1건이라 정렬·LIMIT 가 필요 없다.
     * 대기하는 사이 그 모집이 마감·삭제되면 빈 결과가 되고, 그것이 맞는 결과다.
     *
     * <p>잠금 순서: club(FOR NO KEY UPDATE) → 모집.
     * ⚠ 반대 방향으로, 모집 잠금을 쥔 채 club 외래 키를 확인(KEY SHARE)하는 INSERT 가 있다 — 총동연 강제 마감·삭제·가입 코드 발급.
     * club 잠금이 FOR NO KEY UPDATE 라 충돌하지 않지만, FOR UPDATE 로 바뀌는 순간 교착이 된다(가드: RecruitmentRowLockModeTest).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT recruitment FROM Recruitment recruitment
             WHERE recruitment.club.id = :clubId
               AND recruitment.status = com.duing.domain.recruitment.entity.RecruitmentStatus.OPEN
            """)
    Optional<Recruitment> findOpenByClubIdForUpdate(@Param("clubId") Long clubId);

    /**
     * 제출이 읽는 질문 정의를 고정한다. 질문 변경(FOR UPDATE)과 상호 배타이고,
     * 제출끼리는 공유 잠금이라 서로를 막지 않는다. 폼이 없는(EXTERNAL) 모집은 빈 Optional.
     */
    @Query(value = "SELECT 1 FROM recruitment_form WHERE recruitment_id = :recruitmentId "
            + "AND deleted_at IS NULL FOR SHARE", nativeQuery = true)
    Optional<Integer> lockFormForSubmission(@Param("recruitmentId") Long recruitmentId);

    /**
     * 질문 변경 직전에 폼을 배타 잠금한다. 진행 중인 제출이 커밋될 때까지 대기하므로
     * 이후의 지원자 수 확인이 "확인 후 커밋 전 INSERT" 경합에 노출되지 않는다.
     */
    @Query(value = "SELECT 1 FROM recruitment_form WHERE recruitment_id = :recruitmentId "
            + "AND deleted_at IS NULL FOR UPDATE", nativeQuery = true)
    Optional<Integer> lockFormForQuestionChange(@Param("recruitmentId") Long recruitmentId);

    /**
     * Deadline 알림 후보를 조회한다. 운영 중(ACTIVE) 동아리의 모집만 대상이다.
     * c.status = 'ACTIVE' 조건은 리스너(RecruitmentOpenedListener)의 AFTER_COMMIT
     * existsByIdAndStatus 재검증과 같은 규칙이다 — 두 발송 경로가 같은 동아리 집합만 본다.
     * - OPENED: 오늘 시작하는 OPEN 모집
     * - DEADLINE: 시작일이 지났고 마감 3일 / 1일 / 당일인 OPEN 모집
     *   (start_date 조건이 없으면 "내일 시작, 3일 뒤 마감" 인 모집예정(UPCOMING) 공고에도
     *   마감 임박 알림이 나간다 — 표기 축(RecruitmentDisplayStatus, UPCOMING 우선)과 어긋난다)
     */
    @Query(value = """
            SELECT r.id AS recruitmentId, r.club_id AS clubId, c.name AS clubName, r.title AS title,
                   r.end_date AS endDate,
                   CASE
                     WHEN r.start_date = :today                                    THEN 'OPENED'
                     WHEN r.start_date <= :today
                          AND r.end_date IS NOT NULL AND (r.end_date - :today) IN (3,1,0) THEN 'DEADLINE'
                   END AS kind,
                   (r.end_date - :today) AS daysToEnd
              FROM recruitment r JOIN club c ON c.id = r.club_id
             WHERE r.status = 'OPEN' AND r.deleted_at IS NULL AND c.deleted_at IS NULL
               AND c.status = 'ACTIVE'
               AND (
                     r.start_date = :today
                     OR ( r.start_date <= :today
                          AND r.end_date IS NOT NULL AND (r.end_date - :today) IN (3,1,0) )
                   )
            """, nativeQuery = true)
    List<DeadlineRow> findDeadlineNotificationCandidates(@Param("today") LocalDate today);

    /**
     * 외부 폼 상시모집 유지 확인 후보 — 외부 폼(EXTERNAL)·종료일 없음(상시)·raw OPEN 모집 중 시작 후 :intervalDays 일 이상 지난 것.
     * 접수 마감(stopIntake)을 누르면 종료일이 생겨 자연히 빠진다. 동아리는 ACTIVE 만 — 마감 알림 후보와 같은 동아리 규칙.
     */
    @Query(value = """
            SELECT r.id AS recruitmentId, r.club_id AS clubId, r.title AS title, (:today - r.start_date) AS daysOpen
              FROM recruitment r JOIN club c ON c.id = r.club_id
             WHERE r.application_mode = 'EXTERNAL' AND r.status = 'OPEN' AND r.end_date IS NULL
               AND r.deleted_at IS NULL AND (:today - r.start_date) >= :intervalDays
               AND c.status = 'ACTIVE' AND c.deleted_at IS NULL
            """, nativeQuery = true)
    List<ExternalStillOpenRow> findExternalStillOpenCandidates(
            @Param("today") LocalDate today, @Param("intervalDays") int intervalDays);

    /**
     * 기간 종료 모집 자동 마감 후보 — 종료일이 {@code endedBefore} 보다 앞인 OPEN 모집 id(상시모집 제외).
     * {@code @SQLRestriction} 이 붙는 JPQL 이라 soft-delete 된 모집은 빠진다. 마감 조건 전체는
     * {@link com.duing.domain.recruitment.service.RecruitmentAutoCloseService} 가 잠금 아래에서 본다.
     */
    @Query("""
            SELECT recruitment.id FROM Recruitment recruitment
             WHERE recruitment.status = com.duing.domain.recruitment.entity.RecruitmentStatus.OPEN
               AND recruitment.endDate IS NOT NULL
               AND recruitment.endDate < :endedBefore
             ORDER BY recruitment.id
            """)
    List<Long> findOpenIdsEndedBefore(@Param("endedBefore") LocalDate endedBefore);

    /**
     * 동아리 폐쇄 cascade 의 마지막 단계에서 모집을 일괄 soft-delete 한다.
     * 엔티티 remove(@SQLDelete) 대신 벌크 UPDATE 를 쓰는 이유: 직전에 거절된 Application 이
     * 영속성 컨텍스트에서 이 모집을 @ManyToOne 으로 참조하는데, 모집 엔티티를 remove 하면
     * flush 시 "제거된 엔티티 참조" 로 예외가 난다. 벌크 UPDATE 는 영속성 상태를 건드리지 않는다.
     * flush/clear 를 자동 수행해 직전 변경(지원서 거절·모집 CLOSED) 을 먼저 반영하고 stale 엔티티를 비운다.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE Recruitment r SET r.deletedAt = :deletedAt WHERE r.id IN :ids AND r.deletedAt IS NULL")
    void softDeleteByIds(@Param("ids") List<Long> ids, @Param("deletedAt") LocalDateTime deletedAt);

    /**
     * 동아리 운영 중단(INACTIVE) 전환 시 OPEN 모집을 일괄 마감한다 (스펙 Part A · D1).
     * 벌크 UPDATE 에는 @SQLRestriction 이 적용되지 않으므로 deletedAt IS NULL 을 명시한다.
     * 행 잠금 하 updateStatus 트랜잭션의 1차 캐시와 어긋나지 않도록 flush/clear 를 자동 수행한다.
     * 엔티티 close 와 같은 값(closedAt·closedVia·closedById)을 남긴다(#1583) — 경로는 이 쿼리의 유일한 용도라 상수다.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE Recruitment r
               SET r.status = com.duing.domain.recruitment.entity.RecruitmentStatus.CLOSED,
                   r.closedAt = :closedAt,
                   r.closedVia = com.duing.domain.recruitment.entity.RecruitmentClosedVia.CLUB_DEACTIVATION,
                   r.closedById = :closedById
             WHERE r.club.id = :clubId
               AND r.status = com.duing.domain.recruitment.entity.RecruitmentStatus.OPEN
               AND r.deletedAt IS NULL
            """)
    int closeAllOpenByClubId(@Param("clubId") Long clubId, @Param("closedAt") LocalDateTime closedAt,
                             @Param("closedById") Long closedById);

    /**
     * 운영진 전용 마감 경로 목록(#1583) — 경로가 기록된 모집만, id 오름차순. 엔티티를 읽지 않고 두 칸만 뽑는다.
     * JPQL 이라 @SQLRestriction(deleted_at IS NULL)이 붙어 삭제 모집은 빠진다.
     */
    @Query("""
            SELECT new com.duing.domain.recruitment.service.dto.query.RecruitmentClosedViaQuery(r.id, r.closedVia)
              FROM Recruitment r
             WHERE r.club.id = :clubId
               AND r.closedVia IS NOT NULL
             ORDER BY r.id
            """)
    List<RecruitmentClosedViaQuery> findClosedViaByClubId(@Param("clubId") Long clubId);

    /** 주간 브리핑 — 기간에 등록한 모집(감사 created_at, system regime). 시작 전 모집도 든다. from 포함·to 미만. */
    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(LocalDateTime from, LocalDateTime to);

    /**
     * 주간 브리핑 — 모집 기간이 그 주(KST 날짜, 양끝 포함)에 끝난 모집. 날짜 열이라 Between 이 반열린 구간과 같다.
     * 상시모집(end_date NULL)은 빠지고, 상태는 가리지 않는다(접수 마감 stopIntake 로 생긴 종료일 포함).
     */
    long countByEndDateBetween(LocalDate firstDay, LocalDate lastDay);
}
