package com.duing.domain.user.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.SessionPlatform;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.repository.AuthSessionRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.dto.command.ChangePasswordCommand;
import com.duing.domain.user.service.dto.command.LoginContext;
import com.duing.domain.user.service.dto.query.LoginResult;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 비밀번호 변경이 회원 행을 잠그고 카카오 연결을 지우는 동안 들어온 카카오 로그인이 세션을 받지 않는지 검증한다 —
 * "잠금 안에서 연결을 다시 조회한다"(loginWithKakao)의 회귀 감지기.
 *
 * <p>다시 조회하지 않으면 카카오 로그인은 잠금 전에 읽은 옛 연결을 믿고, 비밀번호 변경이 커밋된 직후 세션을 발급한다.
 * 비밀번호를 바꿔 남의 카카오를 떼어 내려던 회원에게 그 카카오의 새 세션이 남는다.
 *
 * <p>경합 창을 확률에 맡기지 않기 위해 비밀번호 변경은 테스트가 소유한 트랜잭션 안에서 실행해(REQUIRED 전파로 합류)
 * "행을 잠그고 연결을 지웠지만 아직 커밋하지 않은" 지점에서 멈춘다(TokenVersionLockRaceTest 와 같은 방식).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class KakaoLoginPasswordChangeRaceTest extends IntegrationTestBase {

    private static final String RAW_PASSWORD = "Abcd1234!";
    private static final String NEW_PASSWORD = "New5678!";
    private static final String KAKAO_USER_ID = "1001";
    private static final LoginContext LOGIN_CONTEXT =
            new LoginContext("127.0.0.1", "race-test", SessionPlatform.WEB, "race-test", false);
    /** 카카오 로그인이 시작된 뒤 비밀번호 변경이 커밋을 미루는 시간 — 그동안 카카오 로그인은 행잠금을 기다린다. */
    private static final Duration COMMIT_DELAY_AFTER_KAKAO_LOGIN_STARTED = Duration.ofMillis(500);
    private static final long LATCH_TIMEOUT_SECONDS = 15;
    private static final long TASK_TIMEOUT_SECONDS = 30;

    @Autowired private UserService userService;
    @Autowired private UserRepository userRepository;
    @Autowired private UserSocialAccountRepository userSocialAccountRepository;
    @Autowired private AuthSessionRepository authSessionRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private TransactionTemplate transactionTemplate;

    private ExecutorService executor;

    @AfterEach
    void tearDown() {
        if (executor != null) {
            executor.shutdownNow();
        }
    }

    @Test
    @DisplayName("비밀번호 변경이 끝나기를 기다린 카카오 로그인은 세션을 받지 못한다")
    void kakaoLoginWaitingOnPasswordChangeGetsNoSession() throws Exception {
        User member = userRepository.saveAndFlush(User.create(
                "20269001", "경합대상", passwordEncoder.encode(RAW_PASSWORD), UserRole.STUDENT,
                Grade.JUNIOR, College.IT_ENGINEERING, "컴퓨터정보공학부", "010-9001-0001", LocalDateTime.now()));
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        CountDownLatch memberLockedByPasswordChange = new CountDownLatch(1);
        CountDownLatch kakaoLoginStarted = new CountDownLatch(1);
        executor = Executors.newFixedThreadPool(2);

        Future<?> passwordChange = executor.submit(() -> transactionTemplate.executeWithoutResult(
                transactionStatus -> {
                    userService.changePassword(
                            new ChangePasswordCommand(member.getId(), RAW_PASSWORD, NEW_PASSWORD));
                    memberLockedByPasswordChange.countDown();
                    awaitOrThrow(kakaoLoginStarted);
                    sleepQuietly(COMMIT_DELAY_AFTER_KAKAO_LOGIN_STARTED);
                }));
        Future<Optional<LoginResult>> kakaoLogin = executor.submit(() -> {
            awaitOrThrow(memberLockedByPasswordChange);
            kakaoLoginStarted.countDown();
            return userService.loginWithKakao(KAKAO_USER_ID, LOGIN_CONTEXT);
        });

        passwordChange.get(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        assertThat(kakaoLogin.get(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS))
                .as("비밀번호 변경이 지운 연결로는 로그인되지 않아야 한다").isEmpty();
        assertThat(authSessionRepository.findByUserIdAndRevokedAtIsNullOrderByLastUsedAtAsc(member.getId()))
                .as("비밀번호 변경 뒤에 살아 있는 세션이 없어야 한다").isEmpty();
    }

    private void awaitOrThrow(CountDownLatch latch) {
        try {
            if (!latch.await(LATCH_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                throw new IllegalStateException("상대 스레드를 기다리다 시간이 지났습니다.");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }

    private void sleepQuietly(Duration duration) {
        try {
            Thread.sleep(duration.toMillis());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }
}
