package com.duing.domain.clubevent.api;

import com.duing.domain.clubevent.controller.dto.request.ChangePublicEventHiddenRequest;
import com.duing.domain.clubevent.controller.dto.request.DeletePublicEventByAdminRequest;
import com.duing.domain.clubevent.controller.dto.request.EditPublicEventByAdminRequest;
import com.duing.domain.clubevent.controller.dto.response.AdminPublicEventResponse;
import com.duing.domain.clubevent.entity.AdminPublicEventStatus;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "동아리 행사(총동연)", description = "공개를 켠 동아리 행사의 관리. 부원 전용 일정은 404")
@SecurityRequirement(name = "BearerAuth")
public interface AdminPublicEventApi {

    @Operation(summary = "동아리 공개 행사 목록", description = "내린 행사도 나온다. id 내림차순")
    @GetMapping("/admin/public-events")
    ResponseEntity<ApiResponse<PageResponse<AdminPublicEventResponse>>> listEvents(
            @RequestParam(required = false) AdminPublicEventStatus status,
            @RequestParam(required = false) String clubName,
            @Parameter(hidden = true) Pageable pageable
    );

    @Operation(summary = "공개 내리기·다시 공개", description = "내릴 때 사유 필수. 사유는 동아리 운영진에게 그대로 보인다.")
    @PatchMapping("/admin/public-events/{eventId}/hidden")
    ResponseEntity<ApiResponse<Void>> changeHidden(
            @PathVariable Long eventId,
            @Valid @RequestBody ChangePublicEventHiddenRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 공개 행사 수정", description = "사유 필수. 사유는 동아리 운영진에게 그대로 보인다.")
    @PatchMapping("/admin/public-events/{eventId}")
    ResponseEntity<ApiResponse<Void>> editEvent(
            @PathVariable Long eventId,
            @Valid @RequestBody EditPublicEventByAdminRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 공개 행사 삭제", description = "사유 필수. 부원 일정에서도 사라지고 되돌릴 수 없다.")
    @PostMapping("/admin/public-events/{eventId}/delete")
    ResponseEntity<ApiResponse<Void>> deleteEvent(
            @PathVariable Long eventId,
            @Valid @RequestBody DeletePublicEventByAdminRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
