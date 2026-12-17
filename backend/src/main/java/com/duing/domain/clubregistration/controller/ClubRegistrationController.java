package com.duing.domain.clubregistration.controller;

import com.duing.domain.clubregistration.api.ClubRegistrationApi;
import com.duing.domain.clubregistration.controller.dto.request.SubmitClubRegistrationRequest;
import com.duing.domain.clubregistration.controller.dto.response.ClubRegistrationNameAvailabilityResponse;
import com.duing.domain.clubregistration.controller.dto.response.SubmitClubRegistrationResponse;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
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
}
