package com.duing.global.file.repository;

import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * 업로드 객체 추적 리포지토리. 상태를 바꾸는 경로는 전부 잠금 조회({@code …ForUpdate}) + 엔티티 전이 메서드다 —
 * 벌크 JPQL UPDATE 를 두지 않는다(호출 도메인 tx 의 영속성 컨텍스트를 clear 하거나 stale 하게 만든다, 스펙 §3.2).
 * 잠금 조회는 그 tx 안에서 이 엔티티의 유일한 첫 조회여야 한다(무잠금 선조회가 1차 캐시를 오염시키면
 * 잠금이 낡은 스냅샷을 돌려준다).
 */
public interface UploadedObjectRepository extends JpaRepository<UploadedObject, Long> {

    /** 무잠금 조회 — 테스트·검증 전용. 상태 전이 경로에서는 쓰지 않는다. */
    Optional<UploadedObject> findByStorageKey(String storageKey);

    /** attach 활성화용 잠금 조회 — 도메인 tx 커밋까지 행을 잠가 파기 잡의 claim 을 대기시킨다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT uploadedObject FROM UploadedObject uploadedObject WHERE uploadedObject.storageKey = :storageKey")
    Optional<UploadedObject> findByStorageKeyForUpdate(@Param("storageKey") String storageKey);

    /** 파기 잡 claim·확정용 잠금 조회 — 짧은 tx 안에서 상태 술어를 재평가한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT uploadedObject FROM UploadedObject uploadedObject WHERE uploadedObject.id = :id")
    Optional<UploadedObject> findByIdForUpdate(@Param("id") Long id);

    /**
     * 파기 후보 — 주어진 상태(PENDING·PURGING)이면서 cutoff 이전에 업로드된 행을 id 오름차순으로.
     * ORDER BY id 로 처리 순서를 결정화해 "개별 실패 후 다음 후보 계속 처리" 계약을 테스트 가능하게 한다.
     * claim 시각(purging_at)이 graceCutoff 보다 뒤인 행(#1258 유예 중)은 빼서 상한을 점유하지 못하게 한다 —
     * purging_at 이 NULL 인 행(아직 claim 전, V132 이전 PURGING)은 통과한다.
     */
    @Query("SELECT uploadedObject FROM UploadedObject uploadedObject "
            + "WHERE uploadedObject.status IN :statuses AND uploadedObject.uploadedAt < :cutoff "
            + "AND (uploadedObject.purgingAt IS NULL OR uploadedObject.purgingAt <= :graceCutoff) "
            + "ORDER BY uploadedObject.id ASC")
    List<UploadedObject> findPurgeCandidates(@Param("statuses") Collection<UploadedObjectStatus> statuses,
                                             @Param("cutoff") Instant cutoff,
                                             @Param("graceCutoff") Instant graceCutoff,
                                             Pageable pageable);

    /** 파생 쿼리 — 직접 쓰지 말고 {@link #findReleasedCandidates} 로. */
    List<UploadedObject> findByStatusAndReleasedAtBeforeOrderByIdAsc(UploadedObjectStatus status, Instant cutoff,
                                                                     Pageable pageable);

    /**
     * 해제 후보(#1153) — RELEASED 이면서 released_at 이 cutoff 이전인 행을 id 오름차순으로. 유예 기준이 uploaded_at 이
     * 아니라 released_at 이라 {@link #findPurgeCandidates} 와 별도 쿼리다 — 각자 (status, *_at) 인덱스를 그대로 탄다.
     */
    default List<UploadedObject> findReleasedCandidates(Instant cutoff, Pageable pageable) {
        return findByStatusAndReleasedAtBeforeOrderByIdAsc(UploadedObjectStatus.RELEASED, cutoff, pageable);
    }

    /**
     * 참조 스캔 안전망(스펙 §4.3) — 스토리지 키가 어떤 엔티티에서든 아직 쓰이고 있으면 true.
     * 활성화 지점 누락을 데이터 손실 대신 WARN 으로 바꾸는 장치이므로 {@code FilePurpose} 에 purpose 가
     * 추가되면 이 문장에도 저장 위치를 추가해야 한다.
     *
     * <p>URL 컬럼은 접미 일치({@code LIKE '%/' || key}) — publicBaseUrl 이 무엇이든 맞춘다. 키는
     * {@code {dir}/{UUID}.{ext}} 형식이라 {@code %}·{@code _} 가 없어 LIKE 이스케이프가 필요 없다.
     * club_photo.storage_key 는 실제로 URL 이 저장되지만(프론트가 응답 url 을 그대로 보냄) 키만 저장된
     * 과거 행도 있을 수 있어 둘 다 본다.
     *
     * <p>club.logo_thumbnail_url(V133)은 서버가 만든 로고 썸네일 — 업로드 API 를 거치지 않지만 같은 LOGO 추적 행으로 기록되므로
     * 여기서도 참조로 센다(원본 URL 을 재사용한 경우는 logo_url 절이 이미 잡는다).
     *
     * <p>soft-delete 행: 이 스캔이 삭제 시 해제(#1153)를 다루는 여섯 곳(club·club_photo(+소속 club)·notice·promotion·
     * global_event·club_event)은 {@code deleted_at IS NULL} 만 참조로 센다 — 복구(undelete) 경로가 없는 테이블만이며, 복구 기능을
     * 붙이는 쪽이 이 조건을 되돌려야 한다. promotion_request(삭제 경로 없음)·federation_inquiry_attachment(보관기간까지
     * 첨부가 살아 있어야 함)는 soft-delete 행도 참조로 센다(보수적).
     * ponytail: 후보(≤500/시)에 대해서만 실행되는 접미 LIKE seq scan — 후보가 상한을 상시 채우면 전용 참조 테이블로.
     */
    @Query(value = """
            SELECT EXISTS (SELECT 1 FROM club WHERE deleted_at IS NULL
                           AND (logo_url LIKE '%/' || :key OR cover_url LIKE '%/' || :key
                                OR logo_thumbnail_url LIKE '%/' || :key))
                OR EXISTS (SELECT 1 FROM club_photo photo JOIN club owner ON owner.id = photo.club_id
                           WHERE photo.deleted_at IS NULL AND owner.deleted_at IS NULL
                           AND (photo.storage_key = :key OR photo.storage_key LIKE '%/' || :key))
                OR EXISTS (SELECT 1 FROM notice WHERE deleted_at IS NULL
                           AND (cover_image_url LIKE '%/' || :key OR content LIKE '%/' || :key || '%'))
                OR EXISTS (SELECT 1 FROM promotion WHERE deleted_at IS NULL AND banner_image_url LIKE '%/' || :key)
                OR EXISTS (SELECT 1 FROM promotion_request WHERE suggested_banner_image_url LIKE '%/' || :key)
                OR EXISTS (SELECT 1 FROM global_event WHERE deleted_at IS NULL AND cover_image_url LIKE '%/' || :key)
                OR EXISTS (SELECT 1 FROM club_event WHERE deleted_at IS NULL AND poster_image_url LIKE '%/' || :key)
                OR EXISTS (SELECT 1 FROM federation_inquiry_attachment WHERE storage_key = :key)
            """, nativeQuery = true)
    boolean isReferenced(@Param("key") String storageKey);
}
