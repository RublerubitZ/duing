package com.duing.global.crypto;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * 동아리 등록 신청의 명단·임원·지도교수 JSON 을 AES-256-GCM 으로 암·복호화한다(스펙 §6-2).
 *
 * <p>{@link FeeAccountCipher} 와 같은 방식이지만 회비 쪽 메시지·동작을 건드리지 않도록 형제 클래스로 둔다. 키도 회비 키와
 * 분리한다({@code security.club-registration.encryption-key} ← {@code CLUB_REGISTRATION_ENC_KEY}, base64 32바이트).
 * 잘못된 키면 빈 생성 단계에서 즉시 실패한다(fail fast). 키 회전은 하지 않는다 — 키를 잃으면 진행 중 신청의 명단은 복구할 수 없다.
 *
 * <p>토큰 형식: base64({@code IV(12B) || ciphertext+tag}). AAD = UTF-8 {@code "club-registration:"} ‖ 동아리 id 8바이트
 * big-endian — 다른 동아리 행이나 다른 용도(회비 계좌 토큰)에 끼워 넣으면 GCM 인증이 실패한다.
 */
@Component
public class ClubRegistrationCipher {

    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String KEY_ALGORITHM = "AES";
    private static final int KEY_LENGTH_BYTES = 32;   // AES-256
    private static final int IV_LENGTH_BYTES = 12;    // GCM 권장 96bit
    private static final int TAG_LENGTH_BITS = 128;
    private static final byte[] AAD_PREFIX = "club-registration:".getBytes(StandardCharsets.UTF_8);

    private final SecureRandom secureRandom = new SecureRandom();
    private final SecretKeySpec secretKey;

    public ClubRegistrationCipher(@Value("${security.club-registration.encryption-key}") String base64Key) {
        if (!StringUtils.hasText(base64Key)) {
            throw new IllegalStateException(
                    "동아리 등록 신청 암호화 키(security.club-registration.encryption-key)가 비어 있습니다. "
                            + "CLUB_REGISTRATION_ENC_KEY 환경변수로 base64 인코딩된 32바이트 키를 주입하세요.");
        }
        byte[] keyBytes;
        try {
            keyBytes = Base64.getDecoder().decode(base64Key.trim());
        } catch (IllegalArgumentException invalidBase64) {
            throw new IllegalStateException("동아리 등록 신청 암호화 키가 유효한 base64 가 아닙니다.", invalidBase64);
        }
        if (keyBytes.length != KEY_LENGTH_BYTES) {
            throw new IllegalStateException(
                    "동아리 등록 신청 암호화 키는 32바이트(AES-256)여야 합니다. 실제: " + keyBytes.length + "바이트");
        }
        this.secretKey = new SecretKeySpec(keyBytes, KEY_ALGORITHM);
    }

    /**
     * 평문을 암호화해 base64({@code IV || ciphertext+tag}) 토큰을 반환한다. 같은 {@code clubId} 로만 복호화할 수 있다.
     *
     * @throws IllegalArgumentException 평문이 null 또는 공백일 때
     */
    public String encrypt(String plaintext, long clubId) {
        if (!StringUtils.hasText(plaintext)) {
            throw new IllegalArgumentException("암호화할 평문은 null 또는 공백일 수 없습니다.");
        }
        try {
            byte[] iv = new byte[IV_LENGTH_BYTES];
            secureRandom.nextBytes(iv);

            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, secretKey, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            cipher.updateAAD(aadOf(clubId));
            byte[] cipherTextWithTag = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));

            byte[] token = new byte[iv.length + cipherTextWithTag.length];
            System.arraycopy(iv, 0, token, 0, iv.length);
            System.arraycopy(cipherTextWithTag, 0, token, iv.length, cipherTextWithTag.length);
            return Base64.getEncoder().encodeToString(token);
        } catch (GeneralSecurityException encryptionFailure) {
            throw new IllegalStateException("동아리 등록 신청 자료 암호화에 실패했습니다.", encryptionFailure);
        }
    }

    /**
     * {@link #encrypt(String, long)} 가 만든 토큰을 풀어 평문을 반환한다. 암호화 때와 같은 {@code clubId} 를 넘겨야 한다.
     *
     * @throws IllegalArgumentException 토큰이 null/공백이거나 형식이 잘못됐을 때
     * @throws IllegalStateException 토큰이 변조됐거나 다른 키·다른 동아리·다른 용도로 만들어져 인증이 실패할 때
     */
    public String decrypt(String token, long clubId) {
        if (!StringUtils.hasText(token)) {
            throw new IllegalArgumentException("복호화할 토큰은 null 또는 공백일 수 없습니다.");
        }
        byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(token.trim());
        } catch (IllegalArgumentException invalidBase64) {
            throw new IllegalArgumentException("복호화할 토큰이 유효한 base64 가 아닙니다.", invalidBase64);
        }
        if (decoded.length <= IV_LENGTH_BYTES) {
            throw new IllegalArgumentException("복호화할 토큰 형식이 올바르지 않습니다.");
        }
        try {
            byte[] iv = new byte[IV_LENGTH_BYTES];
            byte[] cipherTextWithTag = new byte[decoded.length - IV_LENGTH_BYTES];
            System.arraycopy(decoded, 0, iv, 0, IV_LENGTH_BYTES);
            System.arraycopy(decoded, IV_LENGTH_BYTES, cipherTextWithTag, 0, cipherTextWithTag.length);

            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            cipher.updateAAD(aadOf(clubId));
            return new String(cipher.doFinal(cipherTextWithTag), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException authenticationFailure) {
            throw new IllegalStateException(
                    "동아리 등록 신청 자료 복호화에 실패했습니다(토큰 변조 또는 키·동아리 불일치).", authenticationFailure);
        }
    }

    /** 영역 접두사 ‖ clubId(8바이트 big-endian) — 결정적이라 합법적인 라운드트립은 그대로 동작한다. */
    private static byte[] aadOf(long clubId) {
        return ByteBuffer.allocate(AAD_PREFIX.length + Long.BYTES).put(AAD_PREFIX).putLong(clubId).array();
    }
}
