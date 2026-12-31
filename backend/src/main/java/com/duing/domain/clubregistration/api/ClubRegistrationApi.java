package com.duing.domain.clubregistration.api;

import com.duing.domain.clubregistration.controller.dto.request.SubmitClubRegistrationRequest;
import com.duing.domain.clubregistration.controller.dto.response.ClubRegistrationNameAvailabilityResponse;
import com.duing.domain.clubregistration.controller.dto.response.MyClubRegistrationDetailResponse;
import com.duing.domain.clubregistration.controller.dto.response.MyClubRegistrationSummaryResponse;
import com.duing.domain.clubregistration.controller.dto.response.SubmitClubRegistrationResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "동아리 등록 신청", description = "학생이 동아리 등록을 신청하고 자기 신청을 보는 API — 총동연 심사는 동아리 관리 API")
@SecurityRequirement(name = "BearerAuth")
public interface ClubRegistrationApi {

    @Operation(summary = "동아리 등록 신청 제출",
            description = "승인 대기 동아리를 만들고 신청자를 회장으로 등록한다. 명단·지도교수는 암호화해 저장한다. "
                    + "단과대 동아리는 지도교수를 적지 않아도 되며, 이름·소속을 모두 비우면 적지 않은 것으로 처리한다. "
                    + "요건 미달 400(메시지에 행 번호·항목 이름만), 로고가 본인이 올린 동아리 로고가 아니면 400(반려된 신청의 로고를 그대로 쓰면 제외), "
                    + "심사 중인 신청이 있으면 409, 같은 이름 동아리가 있으면 409. "
                    + "반려된 신청이 열려 있으면 그 신청을 취소하고 새로 받는다.")
    @PostMapping("/club-registrations")
    ResponseEntity<ApiResponse<SubmitClubRegistrationResponse>> submit(
            @Valid @RequestBody SubmitClubRegistrationRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 이름 사용 가능 여부",
            description = "제출과 같은 정규화(앞뒤 공백 제거·100자)로 삭제되지 않은 동아리 이름과 겹치는지 본다. "
                    + "본인의 열린 반려 신청 이름은 다시 신청 때 그 건이 취소되므로 사용 가능으로 본다. "
                    + "왜 안 되는지는 알려 주지 않는다. 빈 이름·100자 초과·줄바꿈 등 제어 문자 포함은 400. "
                    + "true 는 이름이 비어 있다는 뜻일 뿐 제출 가능을 보장하지 않는다(심사 중인 신청이 있으면 제출은 409).")
    @GetMapping("/club-registrations/name-availability")
    ResponseEntity<ApiResponse<ClubRegistrationNameAvailabilityResponse>> checkNameAvailability(
            @RequestParam String name,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "내 동아리 등록 신청 요약",
            description = "취소되지 않았고 동아리가 삭제되지 않은 내 신청 중 가장 최근 1건의 상태·반려 사유·제출/심사 시각. "
                    + "명단은 싣지 않는다. status 는 승인 대기·반려 외에 운영(ACTIVE)·운영 중단(INACTIVE)일 수 있다 — 승인된 신청은 "
                    + "동아리가 폐쇄되거나 새 신청을 낼 때까지 계속 보인다. 새 신청을 취소하면 그 전에 승인된 신청이 다시 보일 수 있다. "
                    + "없으면 200 + null.")
    @GetMapping("/me/club-registration")
    ResponseEntity<ApiResponse<MyClubRegistrationSummaryResponse>> getMyRegistration(
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "내 동아리 등록 신청 상세",
            description = "요약과 같은 1건의 제출 내용 전부 — 동아리 기본 정보, 명단·지도교수(복호화), 체크 결과, 회칙. "
                    + "명단이 파기됐으면 purged=true·명단 null, 풀지 못하면 detailsUnavailable=true·명단 null(200). "
                    + "purged·detailsUnavailable 이 true 면 명단(members)·지도교수(advisor)가 모두 null 이다. "
                    + "단과대는 명단이 null 이고, 지도교수를 적지 않았으면 advisor 도 null(두 플래그는 false). 없으면 200 + null.")
    @GetMapping("/me/club-registration/details")
    ResponseEntity<ApiResponse<MyClubRegistrationDetailResponse>> getMyRegistrationDetails(
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "내 동아리 등록 신청 취소",
            description = "승인 대기·반려 신청을 취소한다 — 동아리와 회원 행을 지우고 로고를 해제한다. "
                    + "성공은 본문 없는 204. 열린 신청이 없고 최근 신청이 승인(운영·운영 중단)됐으면 409, 신청이 없으면 404.")
    @DeleteMapping("/me/club-registration")
    ResponseEntity<Void> cancelMyRegistration(
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
