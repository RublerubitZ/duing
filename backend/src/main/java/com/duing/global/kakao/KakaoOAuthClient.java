package com.duing.global.kakao;

/**
 * 카카오 인가 코드로 카카오 계정을 확인한다. 구현은 {@code kakao.provider} 로 고른다(KakaoLoginConfig).
 * 카카오를 부르므로 DB 트랜잭션 밖에서 호출한다.
 */
public interface KakaoOAuthClient {

    /**
     * @throws KakaoException.AuthFailedException 코드가 틀렸거나 만료됐거나 이미 쓰였다
     * @throws KakaoException.ProviderUnavailableException 카카오가 응답하지 않거나 설정이 틀렸다
     * @throws KakaoException.LoginDisabledException 기능이 꺼져 있다
     */
    KakaoAccount fetchAccount(String authorizationCode);
}
