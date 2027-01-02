package com.duing.domain.clubevent.repository;

import com.duing.domain.clubevent.entity.ClubEvent;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClubEventRepository extends JpaRepository<ClubEvent, Long>, ClubEventRepositoryCustom {

    /**
     * 공개 행사의 조건은 여기 하나다(별칭 e = ClubEvent, c = Club). 동아리 상태는 공개한 뒤 운영 중단된 동아리를 가린다.
     * c.deletedAt 은 아래 findWindowAllClubs 와 같은 이유로 명시하고, 일정은 FROM 루트라 생략한다.
     */
    String PUBLIC_EVENT_CONDITION = """
            e.publicEvent = TRUE
            AND e.publicHiddenAt IS NULL
            AND c.status = com.duing.domain.club.entity.ClubStatus.ACTIVE
            AND c.deletedAt IS NULL
            """;

    String FROM_PUBLIC_EVENT = """
            FROM ClubEvent e JOIN Club c ON c.id = e.clubId
            WHERE
            """ + PUBLIC_EVENT_CONDITION;

    // 창과 겹치면 나온다 — 며칠 이어지는 전시가 창 시작 전에 시작했다고 빠지지 않게.
    @Query("""
            SELECT new com.duing.domain.clubevent.repository.PublicClubEventCardRow(
                       e.id, c.id, c.name, c.logoUrl, c.logoThumbnailUrl, e.title,
                       e.startAt, e.endAt, e.location, e.posterImageUrl)
            """ + FROM_PUBLIC_EVENT
            + " AND e.endAt >= :from AND e.startAt <= :to ORDER BY e.startAt ASC, e.id ASC")
    List<PublicClubEventCardRow> findPublicWindow(@Param("from") LocalDateTime from, @Param("to") LocalDateTime to);

    @Query("""
            SELECT new com.duing.domain.clubevent.repository.PublicClubEventRow(
                       e.id, c.id, c.name, c.logoUrl, c.logoThumbnailUrl, e.title, e.description,
                       e.startAt, e.endAt, e.location, e.posterImageUrl, e.linkUrl)
            """ + FROM_PUBLIC_EVENT + " AND e.id = :eventId")
    Optional<PublicClubEventRow> findPublicById(@Param("eventId") Long eventId);

    /** 동아리 운영 중단·재개 때 다시 만들 공개 상세 — 지난 행사는 24시간 주기와 브라우저 재조회에 맡긴다. */
    @Query("""
        SELECT e.id FROM ClubEvent e
        WHERE e.clubId = :clubId
          AND e.publicEvent = TRUE
          AND e.publicHiddenAt IS NULL
          AND e.endAt >= :now
    """)
    List<Long> findUnfinishedPublicEventIds(@Param("clubId") Long clubId, @Param("now") LocalDateTime now);

    /**
     * 일정을 바꾸는 모든 쓰기의 첫 조회. 저장이 모든 열을 덮어쓰므로, 잠그지 않으면 운영진 수정과 총동연 내리기가
     * 겹칠 때 내린 표시가 조용히 지워진다. 그 트랜잭션 안에서 이 행의 첫 조회여야 한다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM ClubEvent e WHERE e.id = :eventId")
    Optional<ClubEvent> findByIdForUpdate(@Param("eventId") Long eventId);

    /** 동아리 폐쇄용 — 잠그고 읽어야 겹친 포스터 교체의 새 파일을 놓치지 않고, 행사 → 포스터 파일 잠금 순서도 지켜진다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM ClubEvent e WHERE e.clubId = :clubId ORDER BY e.id ASC")
    List<ClubEvent> findAllByClubIdForUpdate(@Param("clubId") Long clubId);

    @Query("""
        SELECT e FROM ClubEvent e
        WHERE e.clubId = :clubId
          AND e.startAt >= :from
          AND e.startAt <= :to
        ORDER BY e.startAt ASC
    """)
    List<ClubEvent> findWindow(@Param("clubId") Long clubId,
                                @Param("from") LocalDateTime from,
                                @Param("to") LocalDateTime to);

    // 총동연 캘린더: 전 동아리 일정을 동아리명과 함께 한 번에 조회한다(ACTIVE 동아리만).
    // 캘린더가 달 단위로 부르므로 창과 겹치면 준다 — 지난달에 시작해 이번 달에 끝나는 일정이 빠지지 않게.
    // c.deletedAt IS NULL 은 현 Hibernate 에서 Club 의 @SQLRestriction 과 중복이지만 의도적으로 명시한다 —
    // @SQLRestriction 의 조인 자동 적용은 문맥별·버전 의존적이라, 기대고 쓰면 업그레이드 시 소리 없이
    // fail-open(삭제된 동아리의 내부 일정이 총동연 화면에 노출) 이 된다.
    // ClubEvent 는 조인이 아니라 FROM 루트라 자체 @SQLRestriction 이 안정적으로 적용되므로 중복 명시하지 않는다.
    @Query("""
        SELECT new com.duing.domain.clubevent.repository.AdminClubEventRow(
                   e.id, c.id, c.name, e.title, e.startAt, e.endAt, e.location)
        FROM ClubEvent e JOIN Club c ON c.id = e.clubId
        WHERE e.endAt >= :from
          AND e.startAt <= :to
          AND c.status = com.duing.domain.club.entity.ClubStatus.ACTIVE
          AND c.deletedAt IS NULL
        ORDER BY e.startAt ASC
    """)
    List<AdminClubEventRow> findWindowAllClubs(@Param("from") LocalDateTime from,
                                               @Param("to") LocalDateTime to);

    // 학생 캘린더 묶음 조회 — 노출 기준은 requireActiveMember 와 같다(역할 무관, ACTIVE 동아리만).
    // 창과 겹치면 주는 기준도 findWindowAllClubs 와 같다.
    // Club·ClubMember 의 deletedAt 은 findWindowAllClubs 와 같은 이유로 명시하고, 일정은 FROM 루트라 위 메서드와 같은 이유로 deletedAt 을 생략한다.
    // 멤버십은 JOIN 이 아니라 IN 으로 걸러 재가입 이력이 있어도 행이 겹치지 않게 한다.
    @Query("""
        SELECT new com.duing.domain.clubevent.repository.AdminClubEventRow(
                   e.id, c.id, c.name, e.title, e.startAt, e.endAt, e.location)
        FROM ClubEvent e JOIN Club c ON c.id = e.clubId
        WHERE e.endAt >= :from
          AND e.startAt <= :to
          AND c.status = com.duing.domain.club.entity.ClubStatus.ACTIVE
          AND c.deletedAt IS NULL
          AND e.clubId IN (SELECT cm.club.id FROM ClubMember cm
                           WHERE cm.user.id = :userId AND cm.deletedAt IS NULL)
        ORDER BY e.startAt ASC, e.id ASC
    """)
    List<AdminClubEventRow> findWindowMyClubs(@Param("userId") Long userId,
                                              @Param("from") LocalDateTime from,
                                              @Param("to") LocalDateTime to);
}
