package com.duing.domain.user.service;

import com.duing.domain.user.service.dto.command.LinkKakaoCommand;

/** 회원 계정과 카카오 계정의 연결 관리. 카카오를 부르지 않는다 — 카카오 로그인이 꺼져 있어도 조회·해제는 된다. */
public interface KakaoLinkService {

    /** 연결 증표의 카카오 계정을 회원 계정에 연결한다. 현재 비밀번호로 계정 소유를 확인한다. */
    void link(LinkKakaoCommand linkKakaoCommand);
}
