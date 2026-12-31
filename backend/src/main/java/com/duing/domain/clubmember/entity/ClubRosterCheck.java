package com.duing.domain.clubmember.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 동아리의 학기별 부원 명단 점검 기록 — (동아리, 학기)당 1행, 삽입 전용(UNIQUE 로 강제).
 *
 * <p>쓰기는 전부 {@link com.duing.domain.clubmember.repository.ClubRosterCheckRepository#insertIfAbsent} 가 하므로
 * 생성자를 두지 않는다(ClubViewEvent 전례). BaseEntity 를 상속하지 않는다(수정·삭제가 없다 — ProfileCheckConfirmation 전례).
 */
@Getter
@Entity
@Table(name = "club_roster_check")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ClubRosterCheck {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "club_id", nullable = false, updatable = false)
    private Long clubId;

    @Column(name = "semester_year", nullable = false, updatable = false)
    private int semesterYear;

    @Column(name = "semester_term", nullable = false, updatable = false)
    private int semesterTerm;

    @Enumerated(EnumType.STRING)
    @Column(name = "result", nullable = false, updatable = false, length = 20)
    private ClubRosterCheckResult result;

    @Column(name = "acted_by", nullable = false, updatable = false)
    private Long actedBy;

    @Column(name = "acted_at", nullable = false, updatable = false)
    private Instant actedAt;
}
