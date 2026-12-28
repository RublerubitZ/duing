package com.duing.domain.assembly.service.dto.query;

/** {@code token} 원문은 쿠키로만 나간다 — 저장하는 것은 해시뿐이다. */
public record IssuedSponsorshipQuery(String token, MyTaxiPotQuery pot) {
}
