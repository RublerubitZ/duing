package com.duing.domain.clubregistration.api;

import com.duing.domain.clubregistration.controller.dto.response.AdminClubRegistrationResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

@Tag(name = "동아리 등록 신청(총동연)", description = "총동연 전용 동아리 등록 신청 자료 조회 API")
@SecurityRequirement(name = "BearerAuth")
public interface AdminClubRegistrationApi {

    @Operation(summary = "동아리 등록 신청 자료 조회 (ADMIN)",
            description = "학생이 등록 신청한 동아리의 신청 자료 — 신청자(탈퇴했으면 null)·제출 당시 중앙 여부·회원 수·최소 인원·명단·지도교수·"
                    + "회칙과 3항목 체크·종교 명단 별도 동의 여부(sensitiveConsent — 제출 당시 종교 동아리만 true)·"
                    + "요건 점검(MEMBERS/OFFICERS/ADVISOR/BYLAWS 마다 MET/NOT_MET/PURGED/NOT_REQUIRED/UNAVAILABLE)·"
                    + "동의·심사·파기 시각·파기 예정 시각. 명단·지도교수는 복호화해 싣는다. "
                    + "파기됐으면(purged=true) members·advisor 가 모두 null 이고 중앙 신청의 임원·지도교수 점검은 PURGED, "
                    + "자료를 불러오지 못하면(detailsUnavailable=true — 복호화 실패, 또는 중앙 신청인데 파기 표시 없이 명단이 없음) "
                    + "members·advisor 가 모두 null 이고 중앙 신청의 임원·지도교수 점검은 UNAVAILABLE(판정 불가 — 미충족이 아니다)이다"
                    + "(단과대는 두 경우 모두 NOT_REQUIRED). "
                    + "단과대는 members 가 늘 null 이고, 지도교수를 적지 않았으면 advisor 도 null 이다 — 보관 기간 전에는 두 플래그가 false, "
                    + "보관 기간이 지나 파기 잡이 돌면 적을 자료가 없었어도 purged=true 다. "
                    + "회원 수·회칙 점검은 파기·복호화 실패와 무관하게 계산하며, 요건 점검은 제출 당시의 중앙 여부 기준이다. "
                    + "requester 는 신청자가 탈퇴했으면 null 이다. purgeScheduledAt 은 심사 대기이거나 이미 파기됐으면 null 이다. "
                    + "data 가 null 이면 총동연이 직접 만든(학생 신청이 아닌) 동아리다(200). 없거나 삭제된(신청 취소·폐쇄) 동아리는 404. "
                    + "명단 개인정보가 들어 응답은 캐시하지 않는다(Cache-Control: no-store). "
                    + "명단·지도교수를 실어 보낸 조회는 감사 이력(club_audit_event, CLUB_REGISTRATION_VIEWED)에 남는다(명단 값은 남기지 않는다).")
    @GetMapping("/admin/clubs/{clubId}/registration")
    ResponseEntity<ApiResponse<AdminClubRegistrationResponse>> getClubRegistration(
            @PathVariable Long clubId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
