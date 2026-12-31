package com.duing.domain.fee.api;

import com.duing.domain.fee.controller.dto.response.FeeSummaryResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "회비 수납 현황 (운영진)", description = "LEADER/OFFICER 회비 수납 현황 집계 대시보드")
@SecurityRequirement(name = "BearerAuth")
public interface LeaderFeeSummaryApi {

    @Operation(summary = "회비 수납 현황 집계 조회 (LEADER/OFFICER)",
            description = "동아리 청구의 총 청구액·총 납부액·미수금·수납률·청구 건수·상태별 건수를 회차·정책·기간 필터로 집계한다. "
                    + "취소(CANCELLED) 청구와 정정(VOID) 납부는 집계에서 제외된다. "
                    + "상태별 건수는 저장 상태가 아니라 조회 시점 기준 표기 축(displayStatus 시멘틱)으로 센다 — "
                    + "마감이 지난 저장 PENDING 은 pendingCount 가 아니라 overdueCount 에 잡힌다. "
                    + "from/to 는 청구 기간 시작일 기준이며 양 끝을 포함한다 — "
                    + "연 회비(1월 1일~12월 31일)는 그해 3월 1일에 시작한 것으로 센다. "
                    + "납부액은 그 기간에 든 청구의 납부 합계라 납부 시점이 기간 밖이어도 포함된다.")
    @GetMapping("/leader/clubs/{clubId}/fee-bills/summary")
    ResponseEntity<ApiResponse<FeeSummaryResponse>> getSummary(
            @PathVariable Long clubId,
            @RequestParam(required = false) String billingPeriod,
            @RequestParam(required = false) Long policyId,
            @Parameter(description = "청구 기간 시작일의 하한 (포함). 생략하면 제한 없음", example = "2026-03-01")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @Parameter(description = "청구 기간 시작일의 상한 (당일 포함). 생략하면 제한 없음", example = "2026-08-31")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
