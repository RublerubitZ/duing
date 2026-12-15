package com.duing.domain.clubregistration.controller;

import com.duing.domain.clubregistration.api.ClubRegistrationApi;
import com.duing.domain.clubregistration.controller.dto.request.SubmitClubRegistrationRequest;
import com.duing.domain.clubregistration.controller.dto.response.ClubRegistrationNameAvailabilityResponse;
import com.duing.domain.clubregistration.controller.dto.response.MyClubRegistrationDetailResponse;
import com.duing.domain.clubregistration.controller.dto.response.MyClubRegistrationSummaryResponse;
import com.duing.domain.clubregistration.controller.dto.response.SubmitClubRegistrationResponse;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class ClubRegistrationController implements ClubRegistrationApi {

    private final ClubRegistrationService clubRegistrationService;

    @Override
    public ResponseEntity<ApiResponse<SubmitClubRegistrationResponse>> submit(
            @Valid @RequestBody SubmitClubRegistrationRequest request,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        Long clubId = clubRegistrationService.submit(request.toCommand(currentUser.id()));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(new SubmitClubRegistrationResponse(clubId)));
    }

    @Override
    public ResponseEntity<ApiResponse<ClubRegistrationNameAvailabilityResponse>> checkNameAvailability(
            @RequestParam String name,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        boolean available = clubRegistrationService.isNameAvailable(currentUser.id(), name);
        return ResponseEntity.ok(ApiResponse.success(new ClubRegistrationNameAvailabilityResponse(available)));
    }

    @Override
    public ResponseEntity<ApiResponse<MyClubRegistrationSummaryResponse>> getMyRegistration(
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        // 신청이 없으면 data null — FE jsonOkNullable 규약과 정합(Nullable API 계약).
        MyClubRegistrationSummaryResponse response = clubRegistrationService.findMySummary(currentUser.id())
                .map(MyClubRegistrationSummaryResponse::from)
                .orElse(null);
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Override
    public ResponseEntity<ApiResponse<MyClubRegistrationDetailResponse>> getMyRegistrationDetails(
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        // 신청이 없으면 data null — FE jsonOkNullable 규약과 정합(Nullable API 계약).
        MyClubRegistrationDetailResponse response = clubRegistrationService.findMyDetail(currentUser.id())
                .map(MyClubRegistrationDetailResponse::from)
                .orElse(null);
        // 명단(이름·학번·전화번호)·지도교수가 든다 — 캐시에 남기지 않는다(ClubMemberController 와 같은 규약).
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(response));
    }

    @Override
    public ResponseEntity<Void> cancelMyRegistration(@AuthenticationPrincipal UserPrincipal currentUser) {
        clubRegistrationService.cancelMine(currentUser.id());
        return ResponseEntity.noContent().build();
    }
}
