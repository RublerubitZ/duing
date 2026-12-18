package com.duing.domain.user.controller.dto.response;

import com.duing.domain.user.service.dto.query.LoginResult;

/**
 * 카카오 로그인 결과. 연결된 회원이면 linked=true 와 user(기존 웹 로그인의 user 와 같은 모양),
 * 아니면 linked=false 와 연결 증표·카카오 닉네임(동의하지 않았으면 null)이다.
 */
public record KakaoLoginResponse(
        boolean linked,
        UserResponse user,
        String linkTicket,
        String kakaoNickname
) {
    public static KakaoLoginResponse linked(LoginResult loginResult) {
        return new KakaoLoginResponse(true, UserResponse.from(loginResult.user()), null, null);
    }

    public static KakaoLoginResponse notLinked(String linkTicket, String kakaoNickname) {
        return new KakaoLoginResponse(false, null, linkTicket, kakaoNickname);
    }
}
