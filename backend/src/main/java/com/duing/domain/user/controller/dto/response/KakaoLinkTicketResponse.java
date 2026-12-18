package com.duing.domain.user.controller.dto.response;

/** 카카오 연결 증표. kakaoNickname 은 연결할 계정을 화면에 보여 주는 데만 쓴다(동의하지 않았으면 null). */
public record KakaoLinkTicketResponse(String linkTicket, String kakaoNickname) {
}
