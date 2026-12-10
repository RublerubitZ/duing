package com.duing.domain.recruitment.service;

import com.duing.domain.recruitment.service.dto.command.CreateRecruitmentCommand;
import com.duing.domain.recruitment.service.dto.command.UpdateRecruitmentCommand;
import com.duing.domain.recruitment.service.dto.query.RecruitmentClosedViaQuery;
import com.duing.domain.recruitment.service.dto.query.RecruitmentDetailQuery;
import com.duing.domain.recruitment.service.dto.query.RecruitmentSummaryQuery;
import java.time.LocalDate;
import java.util.List;

public interface RecruitmentService {

    Long create(CreateRecruitmentCommand createRecruitmentCommand);

    /**
     * [from, to] 와 기간이 겹치는 공개 모집을 시작일순으로 반환한다. 양끝 포함, 창은 최대
     * {@code 92}일 — from 이 to 보다 늦거나 창이 넘치면 InvalidCalendarRangeException(400).
     */
    List<RecruitmentSummaryQuery> getCalendar(LocalDate from, LocalDate to);

    RecruitmentDetailQuery getById(Long recruitmentId);

    List<RecruitmentSummaryQuery> getByClubId(Long clubId);

    /**
     * 운영진 전용 — 그 동아리에서 마감 경로가 기록된 모집의 경로(#1583). 마감한 사람은 싣지 않는다.
     * 운영진(LEADER/OFFICER)·ACTIVE 동아리만 — 아니면 requireManager 가 403 으로 막는다.
     */
    List<RecruitmentClosedViaQuery> getClosedViaByClubId(Long clubId, Long currentUserId);

    void update(UpdateRecruitmentCommand updateRecruitmentCommand);

    void close(Long recruitmentId, Long currentUserId);

    void stopIntake(Long recruitmentId, Long currentUserId);

    void delete(Long recruitmentId, Long currentUserId);

    /** 동아리 폐쇄 시 OPEN 모집을 마감한다. actorUserId = 폐쇄한 총동연(마감 기록 CLUB_CLOSURE, #1583). */
    List<Long> closeAllOnClubClosure(Long clubId, Long actorUserId);

    /**
     * 동아리 운영 중단(INACTIVE) 전환 시 OPEN 모집을 일괄 마감한다.
     * 폐쇄(closeAllOnClubClosure)와 달리 soft delete 는 하지 않는다 — 되돌릴 수 있는 상태이므로 기록 보존.
     * actorUserId = 상태를 바꾼 총동연(마감 기록 CLUB_DEACTIVATION, #1583).
     * @return 마감된 모집 수
     */
    int closeAllOnClubDeactivation(Long clubId, Long actorUserId);

    void softDeleteAllOnClubClosure(List<Long> recruitmentIds);
}
