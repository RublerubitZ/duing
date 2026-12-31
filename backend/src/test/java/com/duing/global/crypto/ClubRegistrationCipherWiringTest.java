package com.duing.global.crypto;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.TestcontainersConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** {@code @Value("${security.club-registration.encryption-key}")} 가 실제로 빈에 주입돼 부팅되는지 본다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationCipherWiringTest {

    @Autowired ClubRegistrationCipher clubRegistrationCipher;

    @Test
    @DisplayName("@Value 로 주입된 키로 ClubRegistrationCipher 빈이 부팅되어 암복호화 라운드트립이 동작한다")
    void cipherBeanIsWiredWithInjectedKey() {
        String plaintext = "{\"members\":[],\"advisor\":{\"name\":\"김지도\",\"department\":\"컴퓨터공학과\"}}";

        assertThat(clubRegistrationCipher.decrypt(clubRegistrationCipher.encrypt(plaintext, 1L), 1L))
                .isEqualTo(plaintext);
    }
}
