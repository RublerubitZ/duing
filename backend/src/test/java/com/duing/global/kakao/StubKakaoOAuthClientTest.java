package com.duing.global.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StubKakaoOAuthClientTest {

    private final StubKakaoOAuthClient stubKakaoOAuthClient = new StubKakaoOAuthClient();

    @Test
    @DisplayName("stub:<숫자> 코드는 그 숫자를 회원번호로 하는 계정을 돌려준다")
    void stubCodeCarriesMemberNumber() {
        assertThat(stubKakaoOAuthClient.fetchAccount("stub:1001"))
                .isEqualTo(new KakaoAccount("1001", StubKakaoOAuthClient.STUB_NICKNAME));
    }

    @Test
    @DisplayName("stub-nonick:<숫자> 코드는 닉네임 없는 계정을 돌려준다")
    void stubNoNicknameCodeOmitsNickname() {
        assertThat(stubKakaoOAuthClient.fetchAccount("stub-nonick:1001")).isEqualTo(new KakaoAccount("1001", null));
    }

    @Test
    @DisplayName("stub-unavailable 코드는 제공자 장애를 흉내 낸다")
    void stubUnavailableCodeSimulatesOutage() {
        assertThatThrownBy(() -> stubKakaoOAuthClient.fetchAccount("stub-unavailable"))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    @Test
    @DisplayName("형식에 맞지 않는 코드는 인증 실패다")
    void otherCodesFailAuthentication() {
        assertThatThrownBy(() -> stubKakaoOAuthClient.fetchAccount("stub:not-a-number"))
                .isInstanceOf(KakaoException.AuthFailedException.class);
        assertThatThrownBy(() -> stubKakaoOAuthClient.fetchAccount("real-looking-code"))
                .isInstanceOf(KakaoException.AuthFailedException.class);
    }
}
