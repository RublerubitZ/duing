package com.duing.domain.clubevent.controller;

import com.duing.domain.clubevent.api.AdminPublicEventApi;
import com.duing.domain.clubevent.controller.dto.request.ChangePublicEventHiddenRequest;
import com.duing.domain.clubevent.controller.dto.request.DeletePublicEventByAdminRequest;
import com.duing.domain.clubevent.controller.dto.request.EditPublicEventByAdminRequest;
import com.duing.domain.clubevent.controller.dto.response.AdminPublicEventResponse;
import com.duing.domain.clubevent.entity.AdminPublicEventStatus;
import com.duing.domain.clubevent.service.AdminPublicEventService;
import com.duing.domain.clubevent.service.dto.query.AdminPublicEventSearchCondition;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminPublicEventController implements AdminPublicEventApi {

    private final AdminPublicEventService adminPublicEventService;

    @Override
    public ResponseEntity<ApiResponse<PageResponse<AdminPublicEventResponse>>> listEvents(
            AdminPublicEventStatus status, String clubName, Pageable pageable
    ) {
        return ResponseEntity.ok(ApiResponse.success(PageResponse.from(
                adminPublicEventService.search(new AdminPublicEventSearchCondition(status, clubName), pageable))));
    }

    @Override
    public ResponseEntity<ApiResponse<Void>> changeHidden(
            Long eventId, ChangePublicEventHiddenRequest request, @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        adminPublicEventService.changeHidden(request.toCommand(eventId, currentUser.id()));
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<Void>> editEvent(
            Long eventId, EditPublicEventByAdminRequest request, @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        adminPublicEventService.edit(request.toCommand(eventId, currentUser.id()));
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<Void>> deleteEvent(
            Long eventId, DeletePublicEventByAdminRequest request, @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        adminPublicEventService.delete(request.toCommand(eventId, currentUser.id()));
        return ResponseEntity.noContent().build();
    }
}
