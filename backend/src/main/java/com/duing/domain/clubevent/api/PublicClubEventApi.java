package com.duing.domain.clubevent.api;

import com.duing.domain.clubevent.controller.dto.response.PublicClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventDetailResponse;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "동아리 공개 행사 (공개)")
public interface PublicClubEventApi {

    @Operation(summary = "공개 행사 윈도우 조회 (공개)",
            description = "기간과 겹치는 행사를 준다. 기본은 오늘-180일 ~ 오늘+180일, 최대 400일")
    @GetMapping("/public-events")
    ResponseEntity<ApiResponse<List<PublicClubEventCardResponse>>> listWindow(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to
    );

    @Operation(summary = "공개 행사 상세 (공개)", description = "공개가 아니면 이유를 가리지 않고 404")
    @GetMapping("/public-events/{eventId}")
    ResponseEntity<ApiResponse<PublicClubEventDetailResponse>> getDetail(@PathVariable Long eventId);
}
