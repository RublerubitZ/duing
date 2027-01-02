package com.duing.domain.clubevent.repository;

import com.duing.domain.clubevent.service.dto.query.AdminPublicEventSearchCondition;
import java.time.LocalDateTime;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface ClubEventRepositoryCustom {
    /** 공개를 켠 행사만 — 부원 전용 일정은 총동연에게도 보이지 않는다. */
    Page<AdminPublicEventRow> searchPublicForAdmin(
            AdminPublicEventSearchCondition condition, LocalDateTime now, Pageable pageable);
}
