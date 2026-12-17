package com.duing.domain.clubregistration.controller;

import com.duing.domain.clubregistration.api.AdminClubRegistrationApi;
import com.duing.domain.clubregistration.controller.dto.response.AdminClubRegistrationResponse;
import com.duing.domain.clubregistration.service.AdminClubRegistrationQueryService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminClubRegistrationController implements AdminClubRegistrationApi {

    private final AdminClubRegistrationQueryService adminClubRegistrationQueryService;

    @Override
    public ResponseEntity<ApiResponse<AdminClubRegistrationResponse>> getClubRegistration(
            @PathVariable Long clubId,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        // 학생 신청이 아니면 data null — FE jsonOkNullable 규약과 정합(LeaderPromotionController#getLatestRequest 전례).
        AdminClubRegistrationResponse response = adminClubRegistrationQueryService.findByClubId(clubId, currentUser.id())
                .map(AdminClubRegistrationResponse::from)
                .orElse(null);
        // 명단 이름·학번·전화번호가 브라우저·중간 캐시에 남지 않게 한다(ClubJoinRequestController.getJoinRequestPhone 전례).
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(response));
    }
}
