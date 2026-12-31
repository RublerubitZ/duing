package com.duing.domain.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.SessionPlatform;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.dto.command.ChangePasswordCommand;
import com.duing.domain.user.service.dto.command.LoginContext;
import java.time.LocalDateTime;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class KakaoLinkReleaseTest extends IntegrationTestBase {

    private static final String RAW_PASSWORD = "Abcd1234!";
    private static final String NEW_PASSWORD = "New5678!";
    private static final String KAKAO_USER_ID = "1001";
    private static final LoginContext LOGIN_CONTEXT =
            new LoginContext("127.0.0.1", "release-test", SessionPlatform.WEB, "release-test", false);

    @Autowired private UserService userService;
    @Autowired private UserRepository userRepository;
    @Autowired private UserSocialAccountRepository userSocialAccountRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @Test
    @DisplayName("비밀번호를 바꾸면 카카오 연결이 해제돼 카카오로 로그인되지 않는다")
    void changingPasswordReleasesKakaoLink() {
        User member = saveLinkedMember();

        userService.changePassword(new ChangePasswordCommand(member.getId(), RAW_PASSWORD, NEW_PASSWORD));

        assertThat(userService.loginWithKakao(KAKAO_USER_ID, LOGIN_CONTEXT)).isEmpty();
        assertThat(storedKakaoUserIdCount()).isZero();
    }

    @Test
    @DisplayName("비밀번호 변경이 실패하면 카카오 연결은 그대로다")
    void failedPasswordChangeKeepsKakaoLink() {
        User member = saveLinkedMember();

        assertThatThrownBy(() -> userService.changePassword(
                new ChangePasswordCommand(member.getId(), "Wrong-password1!", NEW_PASSWORD)))
                .isInstanceOf(UserException.InvalidCurrentPasswordException.class);

        assertThat(userService.loginWithKakao(KAKAO_USER_ID, LOGIN_CONTEXT)).isPresent();
    }

    @Test
    @DisplayName("탈퇴하면 카카오 연결이 해제되고 카카오 회원번호가 남지 않는다")
    void withdrawingReleasesKakaoLink() {
        User member = saveLinkedMember();

        userService.withdraw(member.getId());

        // 카카오 로그인보다 먼저 본다 — 로그인은 탈퇴 회원의 남은 연결을 스스로 치워서, 뒤에 보면 탈퇴가 해제하지 않아도 통과한다.
        assertThat(storedKakaoUserIdCount()).isZero();
        assertThat(userService.loginWithKakao(KAKAO_USER_ID, LOGIN_CONTEXT)).isEmpty();
    }

    @Test
    @DisplayName("탈퇴한 회원이 쓰던 카카오 계정을 다른 회원이 연결할 수 있다")
    void withdrawnMembersKakaoAccountCanBeLinkedByAnotherMember() {
        User withdrawnMember = saveLinkedMember();
        userService.withdraw(withdrawnMember.getId());
        User otherMember = saveMember();

        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(otherMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        assertThat(userService.loginWithKakao(KAKAO_USER_ID, LOGIN_CONTEXT)).isPresent();
    }

    private int storedKakaoUserIdCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_social_account WHERE provider_user_id IS NOT NULL", Integer.class);
    }

    private User saveLinkedMember() {
        User member = saveMember();
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
        return member;
    }

    private User saveMember() {
        long unique = sequence.incrementAndGet();
        return userRepository.save(User.create(
                String.format("%08d", unique % 100_000_000L),
                "카카오테스터",
                passwordEncoder.encode(RAW_PASSWORD),
                UserRole.STUDENT,
                Grade.JUNIOR,
                College.IT_ENGINEERING,
                "컴퓨터정보공학부",
                String.format("010-%04d-%04d", (unique / 10_000) % 10_000, unique % 10_000),
                LocalDateTime.now()));
    }
}
