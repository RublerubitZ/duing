package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import java.time.LocalDateTime;

/** 공개 목록용 — 오픈채팅 링크와 참여자 정보를 싣지 않는다. */
public record TaxiPotQuery(Long id, String origin, String destination, String direction, String transport,
                           LocalDateTime departAt, Integer fare, String note, String status, int currentMembers, int maxMembers, LocalDateTime createdAt) {

    public static TaxiPotQuery from(AssemblyTaxiPot pot) {
        return new TaxiPotQuery(pot.getId(), pot.getOrigin(), pot.getDestination(), pot.getDirection().name(),
                pot.getTransport().name(), pot.getDepartAt(), pot.getFare(), pot.getNote(), pot.getStatus().name(), pot.currentMembers(), AssemblyTaxiPot.MAX_MEMBERS,
                AssemblyTimes.toKst(pot.getCreatedAt()));
    }
}
