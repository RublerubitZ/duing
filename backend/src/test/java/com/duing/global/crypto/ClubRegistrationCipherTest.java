package com.duing.global.crypto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ClubRegistrationCipherTest {

    // 테스트 yml 더미와 같은 평문 — 공개 더미는 ProdSeedAccountGuard 해시 목록에 실린 이 값 하나만 둔다.
    private static final String KEY = Base64.getEncoder()
            .encodeToString("duing-test-club-registration-key".getBytes(StandardCharsets.UTF_8));
    private static final String PLAINTEXT =
            "{\"members\":[{\"name\":\"홍길동\",\"studentId\":\"20261001\",\"department\":\"컴퓨터공학과\","
                    + "\"phone\":\"010-1234-5678\",\"officerRole\":\"LEADER\"}],\"advisor\":null}";
    private static final List<String> PLAINTEXT_VALUES = List.of("홍길동", "20261001", "컴퓨터공학과", "010-1234-5678");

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
    @DisplayName("다른 동아리 행에 옮긴 토큰은 AAD 가 달라 풀리지 않고, 예외 메시지에 평문 조각이 없다")
    void tokenMovedToAnotherClubFails() {
        String token = cipher.encrypt(PLAINTEXT, 7L);

        assertFailsWithoutPlaintext(() -> cipher.decrypt(token, 8L), IllegalStateException.class);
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
    @DisplayName("다른 키로는 풀리지 않고, 예외 메시지에 평문 조각이 없다")
    void differentKeyFails() {
        String token = cipher.encrypt(PLAINTEXT, 7L);
        ClubRegistrationCipher otherKeyCipher = new ClubRegistrationCipher(Base64.getEncoder().encodeToString(new byte[32]));

        assertFailsWithoutPlaintext(() -> otherKeyCipher.decrypt(token, 7L), IllegalStateException.class);
    }

    @Test
    @DisplayName("base64 가 아니거나 IV 보다 짧은 토큰은 형식 오류이고, 예외 메시지에 토큰 값이 없다")
    void malformedTokenFails() {
        String nonBase64Token = "not-a-valid-token!!";
        String tooShortToken = Base64.getEncoder().encodeToString(new byte[12]);

        assertFailsWithoutPlaintext(() -> cipher.decrypt(nonBase64Token, 7L), IllegalArgumentException.class);
        assertThatThrownBy(() -> cipher.decrypt(nonBase64Token, 7L)).hasMessageNotContaining(nonBase64Token);
        assertFailsWithoutPlaintext(() -> cipher.decrypt(tooShortToken, 7L), IllegalArgumentException.class);
    }

    @Test
    @DisplayName("IV 한 바이트나 암호문 한 바이트를 바꾼 토큰은 GCM 인증에 실패하고, 예외 메시지에 평문 조각이 없다")
    void tamperedIvOrCiphertextFails() {
        byte[] decoded = Base64.getDecoder().decode(cipher.encrypt(PLAINTEXT, 7L));
        byte[] tamperedIv = decoded.clone();
        tamperedIv[0] ^= 0x01;
        byte[] tamperedCiphertext = decoded.clone();
        tamperedCiphertext[12] ^= 0x01;  // IV(12B) 바로 뒤 첫 암호문 바이트

        assertFailsWithoutPlaintext(() -> cipher.decrypt(Base64.getEncoder().encodeToString(tamperedIv), 7L),
                IllegalStateException.class);
        assertFailsWithoutPlaintext(() -> cipher.decrypt(Base64.getEncoder().encodeToString(tamperedCiphertext), 7L),
                IllegalStateException.class);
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

    /** 예외 종류를 확인하고, 원인 사슬의 어느 메시지에도 평문 값이 없음을 본다(로그·응답으로 새지 않게). */
    private static void assertFailsWithoutPlaintext(ThrowingCallable decryption, Class<? extends Throwable> expectedType) {
        Throwable failure = catchThrowable(decryption);
        assertThat(failure).isInstanceOf(expectedType);
        for (Throwable link = failure; link != null; link = link.getCause()) {
            assertThat(String.valueOf(link.getMessage())).doesNotContain(PLAINTEXT_VALUES);
        }
    }
}
