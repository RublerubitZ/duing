package com.duing.domain.clubmember.repository;

import com.duing.domain.clubmember.entity.ClubRosterCheck;
import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClubRosterCheckRepository extends JpaRepository<ClubRosterCheck, Long> {

    boolean existsByClubIdAndSemesterYearAndSemesterTerm(Long clubId, int semesterYear, int semesterTerm);

    /**
     * 점검 기록 삽입. 그 학기 기록이 이미 있으면 조용히 버린다 — 회장과 임원이 동시에 눌러도 먼저 온 기록만 남고
     * 둘 다 성공한다(ClubViewEventRepository#insertIgnoringDuplicate 전례).
     *
     * @return 실제로 삽입됐으면 1, 이미 있으면 0
     */
    @Modifying
    @Query(value = """
            INSERT INTO club_roster_check (club_id, semester_year, semester_term, result, acted_by, acted_at)
            VALUES (:clubId, :semesterYear, :semesterTerm, :result, :actorId, :actedAt)
            ON CONFLICT (club_id, semester_year, semester_term) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("clubId") Long clubId,
                       @Param("semesterYear") int semesterYear,
                       @Param("semesterTerm") int semesterTerm,
                       @Param("result") String result,
                       @Param("actorId") Long actorId,
                       @Param("actedAt") Instant actedAt);
}
