package com.duing.domain.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.duing.domain.user.entity.PhoneVerification;
import com.duing.domain.user.entity.VerificationPurpose;
import com.duing.domain.user.repository.PhoneVerificationRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.dto.command.IssuePhoneVerificationCommand;
import com.duing.global.mo.MoVerificationClient;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** QR 벤더 실패 시 쿼터 반환을 잠그는 목 테스트 — 통합 테스트용 스텁은 QR 실패를 흉내 내지 않는다. */
class QrQuotaReleaseTest {

    private static final String CLIENT_IP = "203.0.113.21";

    private final PhoneVerificationSessionManager sessionManager = mock(PhoneVerificationSessionManager.class);
    private final MoPollThrottle moPollThrottle = mock(MoPollThrottle.class);
    private final MoVerificationClient moVerificationClient = mock(MoVerificationClient.class);

    private final GeneralPhoneVerificationService phoneVerificationService = new GeneralPhoneVerificationService(
            mock(PhoneVerificationRepository.class),
            sessionManager,
            mock(UserRepository.class),
            mock(PhoneVerificationCodeDeriver.class),
            mock(PhoneVerificationRateLimiter.class),
            moPollThrottle,
            moVerificationClient,
            Clock.system(ZoneId.of("Asia/Seoul")),
            "01000000000");

    @BeforeEach
    void setUp() {
        when(sessionManager.upsert(any(), any(), any(), any(), any())).thenReturn(mock(PhoneVerification.class));
    }

    private String issueQrCode() {
        return phoneVerificationService.issue(new IssuePhoneVerificationCommand(
                "010-2345-0001", VerificationPurpose.SIGNUP, true, null), CLIENT_IP).qrCode();
    }

    @Test
    @DisplayName("QR 벤더 호출이 실패하면 예약한 그 IP 의 쿼터를 돌려주고 발급은 QR 없이 성공한다")
    void releasesQuotaOfSameIpWhenQrVendorFails() {
        when(moVerificationClient.createSmsQrCode(any())).thenReturn(Optional.empty());

        assertThat(issueQrCode()).isNull();

        verify(moPollThrottle).reserveDailyQuota(eq(CLIENT_IP), any(LocalDateTime.class));
        verify(moPollThrottle).releaseDailyQuota(eq(CLIENT_IP), any(LocalDateTime.class));
    }

    @Test
    @DisplayName("QR 발급에 성공하면 쿼터를 돌려주지 않는다")
    void keepsQuotaWhenQrIssued() {
        when(moVerificationClient.createSmsQrCode(any())).thenReturn(Optional.of("data:image/png;base64,QR"));

        assertThat(issueQrCode()).isEqualTo("data:image/png;base64,QR");

        verify(moPollThrottle, never()).releaseDailyQuota(any(), any(LocalDateTime.class));
    }
}
