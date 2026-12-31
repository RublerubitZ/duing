package com.duing.domain.clubmember.api;

import com.duing.domain.clubmember.controller.dto.request.RecordRosterCheckRequest;
import com.duing.domain.clubmember.controller.dto.response.RosterCheckStatusResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Tag(name = "학기 부원 명단 점검", description = "학기 시작 앞뒤 2주의 부원 명단 점검 상태 조회·끝내기·숨기기 (운영진)")
@SecurityRequirement(name = "BearerAuth")
public interface ClubRosterCheckApi {

    @Operation(summary = "부원 명단 점검 상태 조회 (LEADER/OFFICER)",
            description = "지금 점검할 것이 있으면 pending=true 와 점검 학기·마지막 날(endsOn)을 반환한다. "
                    + "기간(학기 시작 14일 전 ~ 시작 후 13일)이 아니거나, 이 학기에 이미 끝냈거나 숨겼거나, "
                    + "회장 말고 부원이 없으면 pending=false 이고 나머지는 null 이다.")
    @GetMapping("/clubs/{clubId}/roster-check")
    ResponseEntity<ApiResponse<RosterCheckStatusResponse>> getRosterCheck(
            @PathVariable Long clubId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "부원 명단 점검 끝내기(LEADER/OFFICER)·숨기기(LEADER)",
            description = "DONE 은 회장·임원, SKIPPED 는 회장만 보낼 수 있고 둘 다 동아리 전체에 적용된다. "
                    + "그 학기 기록이 이미 있으면 아무 것도 바꾸지 않고 204, "
                    + "기간이 아니거나 지금 점검하는 학기가 아니면 409 ROSTER_CHECK_CLOSED.")
    @PutMapping("/clubs/{clubId}/roster-check")
    ResponseEntity<Void> recordRosterCheck(
            @PathVariable Long clubId,
            @Valid @RequestBody RecordRosterCheckRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
