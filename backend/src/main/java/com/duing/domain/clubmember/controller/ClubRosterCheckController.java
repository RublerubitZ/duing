package com.duing.domain.clubmember.controller;

import com.duing.domain.clubmember.api.ClubRosterCheckApi;
import com.duing.domain.clubmember.controller.dto.request.RecordRosterCheckRequest;
import com.duing.domain.clubmember.controller.dto.response.RosterCheckStatusResponse;
import com.duing.domain.clubmember.service.ClubRosterCheckService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class ClubRosterCheckController implements ClubRosterCheckApi {

    private final ClubRosterCheckService clubRosterCheckService;

    @Override
    public ResponseEntity<ApiResponse<RosterCheckStatusResponse>> getRosterCheck(
            Long clubId,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        RosterCheckStatusResponse response =
                RosterCheckStatusResponse.from(clubRosterCheckService.getStatus(clubId, currentUser.id()));
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Override
    public ResponseEntity<Void> recordRosterCheck(
            Long clubId,
            @Valid @RequestBody RecordRosterCheckRequest request,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        clubRosterCheckService.record(request.toCommand(clubId, currentUser.id()));
        return ResponseEntity.noContent().build();
    }
}
