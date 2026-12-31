package com.duing.domain.user.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.global.exception.PostgresConstraintViolations;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class UserSocialAccountRepositoryTest extends IntegrationTestBase {

    private static final String KAKAO_USER_ID = "1001";

    @Autowired UserRepository userRepository;
    @Autowired UserSocialAccountRepository userSocialAccountRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("해제하면 카카오 회원번호가 지워지고 같은 카카오 계정을 다시 연결할 수 있다")
    void unlinkClearsProviderUserIdAndAllowsRelink() {
        User member = userRepository.saveAndFlush(UserFixture.unique());
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        boolean unlinked = userSocialAccountRepository.unlink(member.getId(), SocialProvider.KAKAO);

        assertThat(unlinked).isTrue();
        Map<String, Object> unlinkedRow = jdbcTemplate.queryForMap(
                "SELECT provider_user_id, deleted_at FROM user_social_account WHERE user_id = ?", member.getId());
        assertThat(unlinkedRow.get("provider_user_id")).isNull();
        assertThat(unlinkedRow.get("deleted_at")).isNotNull();
        assertThat(userSocialAccountRepository.findUserIdByProviderAndProviderUserId(
                SocialProvider.KAKAO, KAKAO_USER_ID)).isEmpty();
        assertThat(userSocialAccountRepository.findByUserIdAndProvider(member.getId(), SocialProvider.KAKAO))
                .isEmpty();

        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
        assertThat(userSocialAccountRepository.findUserIdByProviderAndProviderUserId(
                SocialProvider.KAKAO, KAKAO_USER_ID)).contains(member.getId());
        assertThat(userSocialAccountRepository.existsByUserIdAndProviderAndProviderUserId(
                member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID)).isTrue();
    }

    @Test
    @DisplayName("연결이 없는 회원을 해제하면 아무 일도 일어나지 않는다")
    void unlinkWithoutLinkDoesNothing() {
        User member = userRepository.saveAndFlush(UserFixture.unique());

        assertThat(userSocialAccountRepository.unlink(member.getId(), SocialProvider.KAKAO)).isFalse();
    }

    @Test
    @DisplayName("한 카카오 계정은 한 회원에게만 연결된다")
    void oneKakaoAccountLinksToOneMember() {
        User firstMember = userRepository.saveAndFlush(UserFixture.unique());
        User secondMember = userRepository.saveAndFlush(UserFixture.unique());
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(firstMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        assertThatThrownBy(() -> userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(secondMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID)))
                .isInstanceOfSatisfying(DataIntegrityViolationException.class, violation ->
                        assertThat(PostgresConstraintViolations.isUniqueViolationOf(
                                violation, "uk_user_social_account_provider_user_active")).isTrue());
    }

    @Test
    @DisplayName("한 회원에게는 카카오 계정이 하나만 연결된다")
    void oneMemberHoldsOneKakaoAccount() {
        User member = userRepository.saveAndFlush(UserFixture.unique());
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        assertThatThrownBy(() -> userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, "2002")))
                .isInstanceOfSatisfying(DataIntegrityViolationException.class, violation ->
                        assertThat(PostgresConstraintViolations.isUniqueViolationOf(
                                violation, "uk_user_social_account_user_provider_active")).isTrue());
    }

    @Test
    @DisplayName("회원번호 없는 활성 연결은 저장되지 않는다")
    void activeLinkWithoutProviderUserIdIsRejected() {
        User member = userRepository.saveAndFlush(UserFixture.unique());

        assertThatThrownBy(() -> userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, null)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause().hasMessageContaining("chk_user_social_account_provider_user_id");
    }
}
