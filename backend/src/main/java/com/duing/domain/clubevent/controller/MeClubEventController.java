package com.duing.domain.clubevent.controller;

import com.duing.domain.clubevent.api.MeClubEventApi;
import com.duing.domain.clubevent.controller.dto.response.AdminClubEventCardResponse;
import com.duing.domain.clubevent.service.ClubEventService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class MeClubEventController implements MeClubEventApi {

    private final ClubEventService eventService;

    @Override
    public ResponseEntity<ApiResponse<List<AdminClubEventCardResponse>>> listWindowForMyClubs(
            LocalDate from, LocalDate to,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        return ResponseEntity.ok(ApiResponse.success(
                eventService.listWindowForMyClubs(currentUser.id(), from, to)));
    }
}
