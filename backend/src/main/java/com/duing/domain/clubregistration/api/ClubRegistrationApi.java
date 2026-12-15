package com.duing.domain.clubregistration.api;

import com.duing.domain.clubregistration.controller.dto.request.SubmitClubRegistrationRequest;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Tag(name = "동아리 등록 신청", description = "학생이 동아리 등록을 신청하고 자기 신청을 보는 API — 총동연 심사는 동아리 관리 API")
@SecurityRequirement(name = "BearerAuth")
public interface ClubRegistrationApi {

    @Operation(summary = "동아리 등록 신청 제출",
            description = "승인 대기 동아리를 만들고 신청자를 회장으로 등록한다. 명단·지도교수는 암호화해 저장한다. "
                    + "단과대 동아리는 지도교수를 적지 않아도 되며, 이름·소속을 모두 비우면 적지 않은 것으로 처리한다. "
                    + "요건 미달 400(메시지에 행 번호·항목 이름만), 로고가 본인이 올린 동아리 로고가 아니면 400, "
                    + "심사 중인 신청이 있으면 409, 같은 이름 동아리가 있으면 409. "
                    + "반려된 신청이 열려 있으면 그 신청을 취소하고 새로 받는다.")
    @PostMapping("/club-registrations")
    ResponseEntity<ApiResponse<SubmitClubRegistrationResponse>> submit(
            @Valid @RequestBody SubmitClubRegistrationRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
