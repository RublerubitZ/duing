package com.duing.domain.club.service;

import com.duing.domain.club.service.dto.command.CloseClubCommand;

public interface ClubClosureService {
    void close(CloseClubCommand command);

    /**
     * 학생 동아리 등록 신청 취소(스펙 §7-3) — 승인 대기·반려 동아리만. 호출자가 users → club 잠금과 상태 확인을 먼저 하고,
     * 신청 자료의 cancelled_at 도 부르기 전에 기록한다(끝의 flush·clear 로 함께 저장된다). Slack 폐쇄 알림은 보내지 않는다.
     */
    void cancelRegistration(Long clubId, Long requesterUserId);
}
