package com.duing.domain.user.service;

import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.dto.command.LinkKakaoCommand;
import com.duing.domain.user.service.dto.query.KakaoLinkQuery;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.kakao.KakaoLinkTicketProvider;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
@Slf4j
public class GeneralKakaoLinkService implements KakaoLinkService {

    // V145 partial unique. (provider, provider_user_id) WHERE deleted_at IS NULL.
    private static final String PROVIDER_USER_UNIQUE_CONSTRAINT = "uk_user_social_account_provider_user_active";
    // V145 partial unique. (user_id, provider) WHERE deleted_at IS NULL.
    private static final String USER_PROVIDER_UNIQUE_CONSTRAINT = "uk_user_social_account_user_provider_active";

    private final UserRepository userRepository;
    private final UserSocialAccountRepository userSocialAccountRepository;
    private final KakaoLinkTicketProvider kakaoLinkTicketProvider;
    private final PasswordEncoder passwordEncoder;
    private final StepUpAttemptRateLimiter stepUpAttemptRateLimiter;
    private final Clock clock;

    @Override
    @Transactional
    public void link(LinkKakaoCommand linkKakaoCommand) {
        // 증표가 틀리면 DB 를 건드리기 전에 400.
        String kakaoUserId = kakaoLinkTicketProvider.parseKakaoUserId(linkKakaoCommand.linkTicket());
        // users 행 잠금이 이 트랜잭션의 첫 조회다 — 카카오 로그인·비밀번호 변경·해제와 같은 줄에 선다.
        User user = userRepository.findByIdForUpdate(linkKakaoCommand.userId())
                .orElseThrow(UserException.UserNotFoundException::new);
        // 연결해도 로그인할 수 없다(GeneralUserService.loginWithKakao) — 쓸 수 없는 연결을 만들지 않는다.
        if (user.getRole() == UserRole.ADMIN) {
            throw new UserException.KakaoAdminNotAllowedException();
        }
        LocalDateTime now = LocalDateTime.now(clock);
        // 현재 비밀번호 추측 제한 — 비밀번호·전화번호 변경과 같은 창을 쓴다. 이미 한도면 BCrypt 전에 429.
        stepUpAttemptRateLimiter.assertWithinLimit(user.getId(), now);
        if (!passwordEncoder.matches(linkKakaoCommand.currentPassword(), user.getPasswordHash())) {
            stepUpAttemptRateLimiter.recordFailureOrThrow(user.getId(), now);
            throw new UserException.InvalidCurrentPasswordException();
        }
        // 아래 409 판정은 비밀번호 확인 뒤에 둔다 — 비밀번호 없이 연결 상태를 알아낼 수 없게.
        Optional<UserSocialAccount> linkedAccount =
                userSocialAccountRepository.findByUserIdAndProvider(user.getId(), SocialProvider.KAKAO);
        if (linkedAccount.isPresent()) {
            if (kakaoUserId.equals(linkedAccount.get().getProviderUserId())) {
                return;
            }
            throw new UserException.KakaoLinkExistsException();
        }
        if (userSocialAccountRepository
                .findUserIdByProviderAndProviderUserId(SocialProvider.KAKAO, kakaoUserId).isPresent()) {
            throw new UserException.KakaoAccountAlreadyLinkedException();
        }
        try {
            userSocialAccountRepository.saveAndFlush(
                    UserSocialAccount.link(user.getId(), SocialProvider.KAKAO, kakaoUserId));
        } catch (DataIntegrityViolationException racedLink) {
            // 다른 회원이 같은 카카오 계정을 동시에 연결하면 위 조회를 지나 유일 인덱스에서 걸린다.
            if (PostgresConstraintViolations.isUniqueViolationOf(racedLink, PROVIDER_USER_UNIQUE_CONSTRAINT)) {
                throw new UserException.KakaoAccountAlreadyLinkedException();
            }
            if (PostgresConstraintViolations.isUniqueViolationOf(racedLink, USER_PROVIDER_UNIQUE_CONSTRAINT)) {
                throw new UserException.KakaoLinkExistsException();
            }
            throw racedLink;
        }
        log.info("[카카오 로그인] 연결 userId={}", user.getId());
    }

    @Override
    public KakaoLinkQuery getLink(Long userId) {
        return userSocialAccountRepository.findByUserIdAndProvider(userId, SocialProvider.KAKAO)
                .map(linkedAccount -> new KakaoLinkQuery(true, linkedAccount.getCreatedAt()))
                .orElseGet(KakaoLinkQuery::notLinked);
    }

    @Override
    @Transactional
    public void unlink(Long userId) {
        // users 행 잠금이 이 트랜잭션의 첫 조회다 — 진행 중인 카카오 로그인이 이 해제를 기다렸다가 연결 없음으로 끝난다.
        userRepository.findByIdForUpdate(userId).orElseThrow(UserException.UserNotFoundException::new);
        if (userSocialAccountRepository.unlink(userId, SocialProvider.KAKAO)) {
            log.info("[카카오 로그인] 해제 userId={} 사유=회원 요청", userId);
        }
    }
}
