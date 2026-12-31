package com.duing.domain.clubmember.service;

import com.duing.domain.clubmember.entity.ClubRosterCheckResult;
import com.duing.domain.clubmember.exception.ClubMemberException;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.repository.ClubRosterCheckRepository;
import com.duing.domain.clubmember.service.dto.command.RecordRosterCheckCommand;
import com.duing.domain.clubmember.service.dto.query.RosterCheckStatusQuery;
import com.duing.domain.user.profilecheck.entity.Semester;
import java.time.Clock;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubRosterCheckService implements ClubRosterCheckService {

    private final ClubAuthService clubAuthService;
    private final ClubMemberRepository clubMemberRepository;
    private final ClubRosterCheckRepository rosterCheckRepository;
    private final Clock clock;

    @Override
    public RosterCheckStatusQuery getStatus(Long clubId, Long requesterId) {
        clubAuthService.requireManager(requesterId, clubId);
        LocalDate today = LocalDate.now(clock);
        Semester semester = Semester.forCheck(today);
        LocalDate endsOn = endsOn(semester);
        if (today.isAfter(endsOn)
                || isRecorded(clubId, semester)
                || !clubMemberRepository.existsNonLeaderByClubId(clubId)) {
            return RosterCheckStatusQuery.none();
        }
        return new RosterCheckStatusQuery(true, semester, endsOn);
    }

    @Override
    @Transactional
    public void record(RecordRosterCheckCommand command) {
        if (command.result() == ClubRosterCheckResult.DONE) {
            clubAuthService.requireManager(command.requesterId(), command.clubId());
        } else {
            clubAuthService.requireLeader(command.requesterId(), command.clubId());
        }
        // 기간 검사보다 먼저 본다 — 이미 끝난 학기에 다시 보낸 요청(재시도·다른 운영진)은 기간이 지났어도 성공이다.
        if (isRecorded(command.clubId(), command.semester())) {
            return;
        }
        LocalDate today = LocalDate.now(clock);
        Semester semester = Semester.forCheck(today);
        if (today.isAfter(endsOn(semester)) || !command.semester().equals(semester)) {
            throw new ClubMemberException.RosterCheckClosedException();
        }
        rosterCheckRepository.insertIfAbsent(command.clubId(), semester.year(), semester.term(),
                command.result().name(), command.requesterId(), clock.instant());
    }

    /** 점검 마지막 날 — 학기 시작일을 포함해 2주. 앞쪽 경계는 점검 학기의 정의({@link Semester#forCheck})가 보장한다. */
    private static LocalDate endsOn(Semester semester) {
        return semester.startDate().plusDays(Semester.CHECK_WINDOW_DAYS - 1);
    }

    private boolean isRecorded(Long clubId, Semester semester) {
        return rosterCheckRepository.existsByClubIdAndSemesterYearAndSemesterTerm(
                clubId, semester.year(), semester.term());
    }
}
