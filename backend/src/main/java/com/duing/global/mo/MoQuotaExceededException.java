package com.duing.global.mo;

/** 벤더가 호출 한도 초과(429)로 조회를 거절함 — 일시 장애와 달리 기다려도 안 풀릴 수 있어 호출부가 사용자에게 알린다. */
public class MoQuotaExceededException extends MoProviderException {

    public MoQuotaExceededException(String message, Throwable cause) {
        super(message, cause);
    }
}
