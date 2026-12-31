package com.duing.domain.clubregistration.repository;

import com.duing.domain.clubregistration.entity.ClubRegistration;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClubRegistrationRepository extends JpaRepository<ClubRegistration, Long> {

    Optional<ClubRegistration> findByClubId(Long clubId);

    /**
     * 신청자가 since 뒤에 만든 신청 행 수 — 하루 제출 상한(ClubRegistrationRequirementPolicy.SUBMISSION_LIMIT)에 쓴다.
     * 취소·반려·승인·파기 여부를 보지 않고 모두 센다. idx_club_registration_requester_created 를 탄다(system regime 벽시계).
     */
    long countByRequesterUserIdAndCreatedAtAfter(Long requesterUserId, LocalDateTime since);

    /** 동아리 잠금 뒤에 잡는다 — 잠금 순서 users → club → club_registration → club_member(스펙 §4). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT registration FROM ClubRegistration registration WHERE registration.clubId = :clubId")
    Optional<ClubRegistration> findByClubIdForUpdate(@Param("clubId") Long clubId);

    /**
     * 열린 신청(취소 안 됨·동아리 미삭제·승인 대기 또는 반려)의 동아리 id — 엔티티가 아니라 id 만 읽는다(스펙 §4 ②).
     * 이 트랜잭션에서 Club 엔티티를 먼저 읽으면 뒤의 잠금 조회가 1차 캐시의 옛 상태를 돌려주므로, 호출자는 이 id 로
     * ClubRepository#findByIdForUpdate 를 불러 상태를 다시 확인한다.
     * 엔티티 조인에는 삭제 필터를 직접 건다(ClubEventRepository 선례). 열린 신청은 최대 1건이지만 최근 1건으로 결정적으로 고른다.
     */
    @Query("""
            SELECT registration.clubId FROM ClubRegistration registration
            JOIN Club club ON club.id = registration.clubId
            WHERE registration.requesterUserId = :userId
              AND registration.cancelledAt IS NULL
              AND club.deletedAt IS NULL
              AND club.status IN (com.duing.domain.club.entity.ClubStatus.PENDING_APPROVAL,
                                  com.duing.domain.club.entity.ClubStatus.REJECTED)
            ORDER BY registration.createdAt DESC, registration.id DESC
            LIMIT 1
            """)
    Optional<Long> findOpenClubIdByRequester(@Param("userId") Long userId);

    /**
     * '최근 신청'(스펙 §7-1) — 취소되지 않았고 동아리가 삭제(폐쇄)되지 않은 본인 신청 중 가장 최근 1건. 요약·상세·취소가 함께 쓴다.
     * 총동연이 반려 동아리를 폐쇄했거나 승인된 동아리가 나중에 폐쇄됐으면 없는 것으로 본다.
     */
    @Query("""
            SELECT registration FROM ClubRegistration registration
            JOIN Club club ON club.id = registration.clubId
            WHERE registration.requesterUserId = :userId
              AND registration.cancelledAt IS NULL
              AND club.deletedAt IS NULL
            ORDER BY registration.createdAt DESC, registration.id DESC
            LIMIT 1
            """)
    Optional<ClubRegistration> findLatestByRequester(@Param("userId") Long userId);

    /**
     * 심사(승인·반려) 또는 취소 뒤 보관기간이 지난 신청 자료의 명단·지도교수 암호문을 지운다(스펙 §7-6). 회칙·회원 수·체크는 남긴다.
     * 반려 뒤 재심사로 다시 대기가 된 건은 reviewed_at 이 지워져 대상이 아니다. 롤백한 옛 이미지가 지우지 않은 낡은 reviewed_at 이
     * 남아도 동아리가 승인 대기(취소 안 됨·삭제 안 됨)면 건너뛴다 — 심사 중인 명단을 지우지 않게. 학생 취소는 동아리를 승인 대기 그대로
     * soft delete 하므로(네이티브라 @SQLRestriction 이 안 걸린다) 삭제·취소 조건을 함께 걸어 그 건은 지금처럼 지운다.
     * 이미 파기된 행은 건드리지 않는다(멱등). 런북(deploy/PRIVACY-REQUESTS.md)의 수동 파기 SQL 과 같은 조건이다.
     * 시각은 모두 system regime 벽시계다. 정렬·페이지가 없는 벌크 UPDATE 다(NativeQuerySortGuardTest).
     */
    @Modifying(clearAutomatically = true)
    @Query(value = """
            UPDATE club_registration r
               SET encrypted_details = NULL, pii_purged_at = :purgedAt, updated_at = :purgedAt
             WHERE r.pii_purged_at IS NULL
               AND COALESCE(r.reviewed_at, r.cancelled_at) < :cutoff
               AND NOT EXISTS (SELECT 1 FROM club c
                                WHERE c.id = r.club_id
                                  AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
                                  AND r.cancelled_at IS NULL)
            """, nativeQuery = true)
    int purgeExpired(@Param("cutoff") LocalDateTime cutoff, @Param("purgedAt") LocalDateTime purgedAt);
}
