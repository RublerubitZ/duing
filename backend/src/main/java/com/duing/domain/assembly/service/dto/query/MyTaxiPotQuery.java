package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import com.fasterxml.jackson.annotation.JsonUnwrapped;

/** 매칭 당사자에게만 나가는 응답 — 오픈채팅 링크가 실린다. {@code sponsorName} 은 매칭 전이면 null. */
public record MyTaxiPotQuery(@JsonUnwrapped TaxiPotQuery pot, String role, String openChatUrl, String sponsorName) {

    public static MyTaxiPotQuery of(AssemblyTaxiPot pot, String role, String sponsorName) {
        return new MyTaxiPotQuery(TaxiPotQuery.from(pot), role, pot.getOpenChatUrl(), sponsorName);
    }
}
