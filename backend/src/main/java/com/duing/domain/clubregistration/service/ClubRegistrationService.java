package com.duing.domain.clubregistration.service;

import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationDetail;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationSummary;
import java.util.Optional;

public interface ClubRegistrationService {

    /** 동아리 등록 신청 제출 — 만든 승인 대기 동아리의 id 를 돌려준다. */
    Long submit(SubmitClubRegistrationCommand command);

    /** 이름 확인 — 제출과 같은 정규화(strip·1~100자·제어 문자 거부). 본인의 열린 반려 신청 이름은 다시 신청 때 풀리므로 쓸 수 있다고 본다. */
    boolean isNameAvailable(Long userId, String name);

    /** 내 '최근 신청' 요약 — 없으면 빈 값. */
    Optional<MyClubRegistrationSummary> findMySummary(Long userId);

    /** 내 '최근 신청' 상세 — 명단·지도교수를 복호화한다. 없으면 빈 값. */
    Optional<MyClubRegistrationDetail> findMyDetail(Long userId);

    /** 내 열린 신청 취소 — 없고 최근 신청이 승인·운영 중단이면 409, 둘 다 없으면 404. */
    void cancelMine(Long userId);

    /**
     * 회원 탈퇴 때 열린 신청(승인 대기·반려)을 취소한다(스펙 §7-5). 호출자가 users 행을 먼저 잠근다.
     * 잠근 뒤 승인됐거나 삭제된 건은 예외 없이 건너뛴다 — 이어지는 회장 검사가 탈퇴를 막는다.
     */
    void cancelOpenOnWithdrawal(Long userId);
}
