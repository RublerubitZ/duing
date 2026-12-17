package com.duing.global.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ClubRegistrationCipherTest {

    // 테스트 yml 더미와 같은 평문 — 공개 더미는 ProdSeedAccountGuard 해시 목록에 실린 이 값 하나만 둔다.
    private static final String KEY = Base64.getEncoder()
            .encodeToString("duing-test-club-registration-key".getBytes(StandardCharsets.UTF_8));
    private static final String PLAINTEXT =
            "{\"members\":[{\"name\":\"홍길동\",\"studentId\":\"20261001\",\"department\":\"컴퓨터공학과\","
                    + "\"phone\":\"010-1234-5678\",\"officerRole\":\"LEADER\"}],\"advisor\":null}";

    private final ClubRegistrationCipher cipher = new ClubRegistrationCipher(KEY);

    @Test
    @DisplayName("같은 동아리 id 로 암호화한 토큰은 원래 평문으로 풀린다")
    void roundTrip() {
        assertThat(cipher.decrypt(cipher.encrypt(PLAINTEXT, 7L), 7L)).isEqualTo(PLAINTEXT);
    }

    @Test
    @DisplayName("같은 평문도 매번 다른 토큰이 되고 토큰에 평문 조각이 보이지 않는다")
    void tokensDifferAndHidePlaintext() {
        String first = cipher.encrypt(PLAINTEXT, 7L);
        String second = cipher.encrypt(PLAINTEXT, 7L);

        assertThat(first).isNotEqualTo(second);
        assertThat(first).doesNotContain("20261001").doesNotContain("010-1234-5678");
    }

    @Test
    @DisplayName("다른 동아리 행에 옮긴 토큰은 AAD 가 달라 풀리지 않는다")
    void tokenMovedToAnotherClubFails() {
        String token = cipher.encrypt(PLAINTEXT, 7L);

        assertThatThrownBy(() -> cipher.decrypt(token, 8L)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("같은 키·같은 동아리 id 라도 회비 계좌 토큰은 영역 접두사가 달라 풀리지 않는다")
    void feeAccountTokenIsNotAccepted() {
        String feeToken = new FeeAccountCipher(KEY).encrypt("352-9999-1111-22", 7L);

        assertThatThrownBy(() -> cipher.decrypt(feeToken, 7L)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("변조된 토큰은 GCM 인증에 실패한다")
    void tamperedTokenFails() {
        byte[] decoded = Base64.getDecoder().decode(cipher.encrypt(PLAINTEXT, 7L));
        decoded[decoded.length - 1] ^= 0x01;
        String tampered = Base64.getEncoder().encodeToString(decoded);

        assertThatThrownBy(() -> cipher.decrypt(tampered, 7L)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("키가 비어 있으면 환경변수 이름을 알려 주며 빈 생성에 실패한다")
    void blankKeyFailsFast() {
        assertThatThrownBy(() -> new ClubRegistrationCipher(" "))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("CLUB_REGISTRATION_ENC_KEY");
    }

    @Test
    @DisplayName("키가 유효한 base64 가 아니면 빈 생성에 실패하고 메시지에 키 값을 싣지 않는다")
    void invalidBase64KeyFailsFast() {
        String invalidKey = "not-base64-key!!";

        assertThatThrownBy(() -> new ClubRegistrationCipher(invalidKey))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("base64")
                .hasMessageNotContaining(invalidKey);
    }

    @Test
    @DisplayName("키가 32바이트가 아니면 빈 생성에 실패한다")
    void shortKeyFailsFast() {
        String shortKey = Base64.getEncoder().encodeToString(new byte[16]);

        assertThatThrownBy(() -> new ClubRegistrationCipher(shortKey))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("32바이트");
    }
}
