package com.duing.domain.assembly.service.dto.command;

/** {@code contact} 는 숫자만. {@code currentToken} 은 이 브라우저의 후원 쿠키(없으면 null). */
public record SponsorTaxiPotCommand(String name, String contact, String currentToken, String clientIp) {
}
