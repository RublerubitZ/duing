package com.duing.domain.clubevent.api;

import com.duing.domain.clubevent.controller.dto.response.AdminClubEventCardResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "동아리 일정(내 동아리)", description = "캘린더용 내 동아리 행사 일정 묶음 조회")
@SecurityRequirement(name = "BearerAuth")
public interface MeClubEventApi {

    @Operation(summary = "내 동아리 일정 윈도우 조회",
            description = "로그인 사용자가 회원인(역할 무관) ACTIVE 동아리들의 행사 일정을 동아리명과 함께 한 번에 반환한다. "
                    + "기간과 겹치는 일정을 준다. "
                    + "시작일 오름차순. from·to 생략 시 오늘 기준 과거 30일 ~ 미래 180일, 창은 최대 400일. "
                    + "동아리별 조회(/clubs/{clubId}/events)와 같은 카드 정보만 노출한다.")
    @GetMapping("/me/club-events")
    ResponseEntity<ApiResponse<List<AdminClubEventCardResponse>>> listWindowForMyClubs(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
