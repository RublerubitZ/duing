package com.duing.domain.clubevent.controller;

import com.duing.domain.clubevent.api.PublicClubEventApi;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventCardResponse;
import com.duing.domain.clubevent.controller.dto.response.PublicClubEventDetailResponse;
import com.duing.domain.clubevent.service.ClubEventService;
import com.duing.global.response.ApiResponse;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PublicClubEventController implements PublicClubEventApi {

    private final ClubEventService eventService;

    @Override
    public ResponseEntity<ApiResponse<List<PublicClubEventCardResponse>>> listWindow(LocalDate from, LocalDate to) {
        return ResponseEntity.ok(ApiResponse.success(eventService.listPublicWindow(from, to)));
    }

    @Override
    public ResponseEntity<ApiResponse<PublicClubEventDetailResponse>> getDetail(Long eventId) {
        return ResponseEntity.ok(ApiResponse.success(eventService.getPublicDetail(eventId)));
    }
}
