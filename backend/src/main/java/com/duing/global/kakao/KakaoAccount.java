package com.duing.global.kakao;

/** 카카오가 확인해 준 계정. nickname 은 동의를 받지 못했거나 비어 있으면 null 이다. 어느 값도 로그에 남기지 않는다. */
public record KakaoAccount(String providerUserId, String nickname) {
}
