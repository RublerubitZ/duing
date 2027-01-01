package com.duing.domain.assembly.service.dto.query;

/** 하루 안에 후원 의사를 밝힌 졸업생 수와, 이 브라우저도 밝혔는지. */
public record SponsorIntentQuery(long count, boolean mine) {
}
