package com.duing.global.kakao;

/** 카카오 로그인이 꺼져 있을 때의 구현 — 모든 호출에 503. */
public class DisabledKakaoOAuthClient implements KakaoOAuthClient {

    @Override
    public KakaoAccount fetchAccount(String authorizationCode) {
        throw new KakaoException.LoginDisabledException();
    }
}
