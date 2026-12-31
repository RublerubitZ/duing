package com.duing.domain.user.service;

import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.ClubMemberCommandService;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.interview.service.InterviewAssignmentService;
import com.duing.domain.joincode.service.JoinRequestService;
import com.duing.domain.user.entity.AdminUserAction;
import com.duing.domain.user.entity.AdminUserActionLog;
import com.duing.domain.user.entity.PhoneVerification;
import com.duing.domain.user.entity.SessionRevokeReason;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserStatus;
import com.duing.domain.user.entity.VerificationPurpose;
import com.duing.domain.user.exception.PhoneVerificationException;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.profilecheck.service.ProfileCheckConfirmationRecorder;
import com.duing.domain.user.repository.AdminUserActionLogRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.dto.command.ChangePasswordCommand;
import com.duing.domain.user.service.dto.command.ChangePhoneCommand;
import com.duing.domain.user.service.dto.command.ForceLogoutCommand;
import com.duing.domain.user.service.dto.command.IssueSessionCommand;
import com.duing.domain.user.service.dto.command.LoginCommand;
import com.duing.domain.user.service.dto.command.LoginContext;
import com.duing.domain.user.service.dto.command.ResetPasswordCommand;
import com.duing.domain.user.service.dto.command.SignupCommand;
import com.duing.domain.user.service.dto.command.UpdateProfileCommand;
import com.duing.domain.user.service.dto.query.IssuedSession;
import com.duing.domain.user.service.dto.query.LoginResult;
import com.duing.domain.user.service.dto.query.UserQuery;
import com.duing.domain.user.service.dto.query.UserSearchResultQuery;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.frontend.event.ClubPublicPageChangedEvent;
import com.duing.global.monitoring.event.AdminUserActionEvent;
import com.duing.global.monitoring.event.UserRegisteredEvent;
import com.duing.global.persistence.LikeEscapes;
import com.duing.global.web.PageRequestGuard;
import com.duing.global.web.SortWhitelist;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
@Slf4j
public class GeneralUserService implements UserService {

    // V18 partial unique. (student_id) WHERE deleted_at IS NULL.
    private static final String USERS_STUDENT_ID_UNIQUE_CONSTRAINT = "uk_users_student_id_active";
    // V19 partial unique. (phone) WHERE deleted_at IS NULL AND phone <> '010-0000-0000'(플레이스홀더).
    private static final String USERS_PHONE_UNIQUE_CONSTRAINT = "ux_users_phone";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final LoginAttemptRateLimiter loginAttemptRateLimiter;
    private final UnknownStudentLoginLock unknownStudentLoginLock;
    private final StepUpAttemptRateLimiter stepUpAttemptRateLimiter;
    private final AuthSessionService authSessionService;
    private final UserSocialAccountRepository userSocialAccountRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final AdminUserActionLogRepository adminUserActionLogRepository;
    private final PhoneVerificationSessionManager phoneVerificationSessionManager;
    private final Clock clock;
    // 운영 Slack 알림용 이벤트 발행 — 커밋 후(AFTER_COMMIT) 비동기로 소비된다(global/monitoring).
    private final ApplicationEventPublisher eventPublisher;
    private final ClubMemberCommandService clubMemberCommandService;
    private final JoinRequestService joinRequestService;
    private final InterviewAssignmentService interviewAssignmentService;
    // 학기 중 프로필 저장·가입을 그 학기 정보 확인으로 기록한다(학기별 정보 확인 팝업 — 학년 이중 상승 방지).
    private final ProfileCheckConfirmationRecorder profileCheckConfirmationRecorder;
    // 탈퇴 때 열린 동아리 등록 신청을 자동 취소한다 — 신청만 가진 학생도 탈퇴할 수 있게(동아리 등록 신청 스펙 §7-5).
    private final ClubRegistrationService clubRegistrationService;
    private final ReservedNamePolicy reservedNamePolicy = new ReservedNamePolicy();

    private static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    private static final Duration LOGIN_LOCK_DURATION = Duration.ofMinutes(15);
    // 미가입 학번 로그인 직렬화용 pg_advisory_xact_lock 첫 키 — 레포의 다른 advisory 잠금과 겹치지 않게 이름 붙인 값.
    private static final int UNKNOWN_STUDENT_LOGIN_LOCK_NAMESPACE = 1321;
    // BCrypt 는 앞 72바이트(UTF-8)만 해시에 반영하고, Spring Security 6.4.4+ 는 이를 넘는 값의 encode 를
    // IllegalArgumentException(→ 500)으로 거부한다(CVE-2025-22228). encodePassword 가 그 전에 400 으로 거른다.
    private static final int BCRYPT_MAX_PASSWORD_BYTES = 72;

    // 존재하지 않는 학번 분기의 BCrypt 타이밍 평탄화용 더미 해시 (지연 초기화, 비밀 아님).
    private volatile String dummyPasswordHash;

    @Override
    @Transactional
    public Long signup(SignupCommand signupCommand, String clientIp, String userAgent) {
        // 금칙어(400)는 순수 입력 검증이므로 세션 검증(403)·중복(409)보다 먼저 거른다 — 노출되는 정보가 없다.
        reservedNamePolicy.validate(signupCommand.name());

        // 가입 한 건의 시각 필드(세션 판정·phoneVerifiedAt·termsAgreedAt)가 서로 다른 기준을 갖지 않도록
        // 단일 now 를 쓴다. 세션 만료·완료 창 판정은 발급(seoulClock) 과 같은 기준이어야 한다 (prod JVM 은 UTC).
        LocalDateTime now = LocalDateTime.now(clock);

        // 세션 검증(403)을 중복(409)보다 먼저 둔다 — 전화번호가 세션에서 나오므로 순서상 선행이 필수이고,
        // 유효한 인증 없이는 가입 여부(409)를 응답으로 노출하지 않는다 (spec §7.3). 행잠금은 같은 토큰의
        // 동시 가입(이중 소비)을 직렬화한다.
        PhoneVerification verifiedSession = phoneVerificationSessionManager
                .getVerifiedSessionForUpdate(signupCommand.verificationToken(), VerificationPurpose.SIGNUP, now);
        String verifiedPhone = verifiedSession.getPhone();

        // 발급 시점의 existsByPhone(409)은 UX 안내일 뿐 — 인증~가입 사이 창에서 생긴 중복은 여기서
        // 재검증한다(TOCTOU). 최종 방어는 uk_users_student_id_active·ux_users_phone 유니크 인덱스.
        if (userRepository.existsByStudentId(signupCommand.studentId())
                || userRepository.existsByPhone(verifiedPhone)) {
            throw new UserException.DuplicateAccountException();
        }
        // 위 재검증조차 함께 통과한 진짜 동시 가입은 아래 save 의 로컬 catch 가 같은 409 로 수렴시킨다.

        String passwordHash = encodePassword(signupCommand.rawPassword());
        User user = User.create(
                signupCommand.studentId(),
                signupCommand.name(),
                passwordHash,
                UserRole.STUDENT,
                signupCommand.grade(),
                signupCommand.college(),
                signupCommand.major(),
                verifiedPhone,
                now
        );
        user.markPhoneVerified(now);
        Long userId;
        try {
            userId = userRepository.save(user).getId();
            userRepository.flush();
        } catch (DataIntegrityViolationException racedSignup) {
            if (!isDuplicateAccountViolation(racedSignup)) {
                throw racedSignup;
            }
            // 인증~가입 창의 TOCTOU 경합 — 사전 재검증과 같은 409 로 치환만 한다.
            // 23505 로 트랜잭션이 aborted 라 세션 소비 등 후속 작업은 불가능하다(#921).
            throw new UserException.DuplicateAccountException();
        }
        // 학기 중 가입은 그 학기 정보 확인으로 기록한다 — 막 입력한 정보에 확인 팝업을 띄우지 않는다.
        // 학기는 이 가입의 단일 now(서울 벽시계) 날짜로 정하고, 학기 시작 앞 2주의 예외는 recordOnSave 가 판정한다.
        profileCheckConfirmationRecorder.recordOnSave(userId, now.toLocalDate());
        phoneVerificationSessionManager.consume(verifiedSession, userId, clientIp, userAgent);
        // 운영 모니터링 — 커밋 후 Slack 으로 간다. 이름·학번·UserId 만 싣는다(전화번호·비밀번호 제외).
        eventPublisher.publishEvent(new UserRegisteredEvent(userId, user.getStudentId(), user.getName(), now));
        return userId;
    }

    // 비밀번호 불일치 시 실패 카운터 증가(엔티티 변경)를 커밋해야 하므로 InvalidCredentials 는
    // 롤백 대상에서 제외한다 — 기본 롤백이면 잠금 카운트가 매번 0으로 되돌아가 잠금이 동작하지 않는다.
    // 나머지 인증 예외는 엔티티 변경이 없지만, 향후 흐름 변경에 대비해 함께 롤백 제외로 둔다.
    @Override
    @Transactional(noRollbackFor = {
            UserException.InvalidCredentialsException.class,
            UserException.AccountLockedException.class,
            UserException.TooManyLoginAttemptsException.class,
            UserException.AccountSuspendedException.class
    })
    public LoginResult login(LoginCommand loginCommand, LoginContext loginContext) {
        LocalDateTime now = loginNow();
        // IP 단위 실패 제한(credential stuffing/spraying) — 계정 조회 이전에, 이미 실패 한도를 넘긴 IP 를
        // 차단한다. 성공 로그인은 세지 않으므로 공유 IP(교내 NAT) 의 정상 사용자는 막히지 않는다.
        loginAttemptRateLimiter.assertWithinLimit(loginContext.clientIp(), now);

        // 같은 계정에 대한 동시 실패가 실패 카운터 증가를 덮어쓰지 않도록 행을 잠그고 조회한다.
        User user = userRepository.findByStudentIdForUpdate(loginCommand.studentId()).orElse(null);
        if (user == null) {
            // 실계정은 위 행 잠금(FOR UPDATE)으로 같은 학번 시도가 줄을 선다 — 미가입 학번도 학번 단위 advisory 잠금으로
            // 같은 줄을 세운다. 없으면 동시 실패가 모두 잠금 판정을 통과해 401 만 나와(실계정은 401×5 뒤 429) 가입 여부가
            // 드러난다. 키는 학번의 String 해시 — 충돌하면 다른 학번 둘이 가끔 같은 줄에 설 뿐 판정은 바뀌지 않는다.
            userRepository.acquireUnknownStudentLoginLock(
                    UNKNOWN_STUDENT_LOGIN_LOCK_NAMESPACE, loginCommand.studentId().hashCode());
            // 실계정 잠금 분기와 같은 순서·같은 예외 — 잠겼으면 BCrypt 도 하지 않는다(#1321 L-4).
            if (unknownStudentLoginLock.isLocked(loginCommand.studentId(), now)) {
                loginAttemptRateLimiter.recordFailureOrThrow(loginContext.clientIp(), now);
                throw new UserException.AccountLockedException();
            }
            // 존재하지 않는 학번도 BCrypt 비교 비용을 동일하게 소비해 타이밍 기반 학번 열거를 막는다.
            burnPasswordComparison(loginCommand.rawPassword());
            unknownStudentLoginLock.recordFailure(
                    loginCommand.studentId(), MAX_FAILED_LOGIN_ATTEMPTS, LOGIN_LOCK_DURATION, now);
            loginAttemptRateLimiter.recordFailureOrThrow(loginContext.clientIp(), now);
            throw new UserException.InvalidCredentialsException();
        }

        // 잠긴 계정에 대한 시도도 IP 실패로 센다. 세지 않으면 공격자가 계정 하나를 잠근 뒤 그 계정을
        // 무한히 두드려 IP 볼륨 제한을 완전히 우회할 수 있다(무료 프로브). 계정 카운터(recordFailedLogin)는
        // 이미 잠긴 계정을 다시 잠글 필요가 없어 건드리지 않고, IP 윈도우에만 실패로 기록한다.
        if (user.isLocked(now)) {
            loginAttemptRateLimiter.recordFailureOrThrow(loginContext.clientIp(), now);
            throw new UserException.AccountLockedException();
        }

        if (!passwordEncoder.matches(loginCommand.rawPassword(), user.getPasswordHash())) {
            user.recordFailedLogin(MAX_FAILED_LOGIN_ATTEMPTS, LOGIN_LOCK_DURATION, now);
            loginAttemptRateLimiter.recordFailureOrThrow(loginContext.clientIp(), now);
            throw new UserException.InvalidCredentialsException();
        }

        // 정지 검사는 반드시 비밀번호 검증 뒤에 둔다 — 앞에 두면 학번만 아는 제3자가 로그인 시도만으로
        // "이 계정은 정지 상태"를 알아낼 수 있다(계정 열거 + 상태 노출).
        assertActive(user);

        user.recordSuccessfulLogin(now);
        return issueLoginSession(user, loginContext);
    }

    @Override
    @Transactional
    public Optional<LoginResult> loginWithKakao(String kakaoUserId, LoginContext loginContext) {
        // 회원 id 만 먼저 읽는다 — 회원 엔티티를 올리지 않아야 아래 잠금 조회가 이 트랜잭션의 첫 조회가 된다.
        Long linkedUserId = userSocialAccountRepository
                .findUserIdByProviderAndProviderUserId(SocialProvider.KAKAO, kakaoUserId)
                .orElse(null);
        if (linkedUserId == null) {
            return Optional.empty();
        }
        User user = userRepository.findByIdForUpdate(linkedUserId).orElse(null);
        if (user == null) {
            // 연결 해제 처리가 없던 이전 이미지에서 탈퇴한 회원의 연결 — 남기지 않고 지운다.
            userSocialAccountRepository.unlink(linkedUserId, SocialProvider.KAKAO);
            log.info("[카카오 로그인] 해제 userId={} 사유=탈퇴 회원의 남은 연결", linkedUserId);
            return Optional.empty();
        }
        // 잠금을 기다리는 사이 비밀번호 변경·해제가 연결을 지웠을 수 있다 — 잠금 안에서 다시 확인한다.
        if (!userSocialAccountRepository.existsByUserIdAndProviderAndProviderUserId(
                linkedUserId, SocialProvider.KAKAO, kakaoUserId)) {
            return Optional.empty();
        }
        LocalDateTime now = loginNow();
        // 비밀번호 오입력 잠금은 카카오 로그인도 막는다 — 학번 로그인과 같은 응답, 같은 순서(잠금 → 정지).
        // 실패 횟수·잠금은 건드리지 않고 IP 실패로도 세지 않는다(카카오 요청은 KakaoAuthRateLimiter 가 이미 센다).
        if (user.isLocked(now)) {
            throw new UserException.AccountLockedException();
        }
        assertActive(user);
        // 공용 PC 에서는 두잉을 로그아웃해도 브라우저의 카카오 로그인이 남아, 다음 사람이 비밀번호 없이 들어올 수 있다.
        // 회원 개인정보를 다루는 관리자 계정은 막는다 — 지정할 때 연결을 해제하지만, 그 처리가 생기기 전에 지정됐거나 DB 로 역할이 바뀐 계정에는 남아 있을 수 있다.
        if (user.getRole() == UserRole.ADMIN) {
            throw new UserException.KakaoAdminNotAllowedException();
        }

        user.recordSocialLogin(now);
        return Optional.of(issueLoginSession(user, loginContext));
    }

    // 로그인 시각 칸(last_login_at·locked_until)의 기준 — JVM 기본 존 벽시계. 비밀번호·카카오 로그인이 함께 쓴다.
    // 같은 칸에 다른 시계를 섞으면 9시간 어긋나므로 이 한 곳에서만 읽는다(ClocklessNowGuardTest 허용 1).
    private LocalDateTime loginNow() {
        return LocalDateTime.now();
    }

    /** 이용 정지 회원이면 정지 사유를 실어 막는다 — 비밀번호·카카오 로그인이 같은 응답을 낸다. */
    private void assertActive(User user) {
        if (user.isActive()) {
            return;
        }
        String suspensionReason = adminUserActionLogRepository
                .findTopByTargetUserIdAndActionOrderByIdDesc(user.getId(), AdminUserAction.ACCOUNT_SUSPENDED)
                .map(AdminUserActionLog::getReason)
                .orElse(null);
        throw new UserException.AccountSuspendedException(suspensionReason);
    }

    /**
     * 세션을 발급하고 로그인 토큰을 만든다 — 인증 이벤트(LOGIN)는 세션 발급이 기록한다.
     * 호출하는 쪽이 이 트랜잭션에서 user 행을 잠근 상태여야 한다 — LRU 상한 계산의 동시성 보호 전제 (spec §13).
     */
    private LoginResult issueLoginSession(User user, LoginContext loginContext) {
        IssuedSession issuedSession = authSessionService.issue(new IssueSessionCommand(
                user.getId(), loginContext.platform(), loginContext.deviceLabel(),
                loginContext.userAgent(), loginContext.clientIp(), loginContext.rememberMe()));
        String accessToken = jwtTokenProvider.createToken(
                user.getId(), user.getRole().name(), user.getTokenVersion(), issuedSession.sessionId());
        return new LoginResult(accessToken, issuedSession.refreshToken(), UserQuery.from(user));
    }

    /**
     * 자격이 바뀌거나 사라질 때 카카오 연결을 끊는다. 비밀번호를 아는 사람이 자기 카카오를 붙여 뒀다면,
     * 주인이 비밀번호를 바꿔도 카카오로 계속 들어올 수 있기 때문이다. 호출하는 쪽은 users 행을 잠근 상태여야 한다 —
     * 진행 중인 카카오 로그인이 이 해제를 기다렸다가 연결 없음으로 끝난다.
     */
    private void releaseKakaoLink(Long userId, String reason) {
        if (userSocialAccountRepository.unlink(userId, SocialProvider.KAKAO)) {
            log.info("[카카오 로그인] 해제 userId={} 사유={}", userId, reason);
        }
    }

    /** 존재하지 않는 학번 분기에서도 BCrypt 비교 비용을 소비해 타이밍 오라클을 제거한다. */
    private void burnPasswordComparison(String rawPassword) {
        String hash = dummyPasswordHash;
        if (hash == null) {
            hash = passwordEncoder.encode("login-timing-equalizer");
            dummyPasswordHash = hash;
        }
        passwordEncoder.matches(rawPassword, hash);
    }

    /** 비밀번호를 해시한다. BCrypt 한도를 넘으면 encode 예외(500) 대신 400 으로 거부한다. */
    private String encodePassword(String rawPassword) {
        if (rawPassword.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_PASSWORD_BYTES) {
            throw new UserException.PasswordTooLongException();
        }
        return passwordEncoder.encode(rawPassword);
    }

    @Override
    @Transactional
    public void logout(Long userIdOrNull, String rawRefreshTokenOrNull, Long sessionIdOrNull) {
        boolean sessionRevoked =
                authSessionService.revokeCurrent(userIdOrNull, rawRefreshTokenOrNull, sessionIdOrNull);
        if (sessionRevoked) {
            return; // 현재 기기만 로그아웃 — tokenVersion 불변 (spec §13.2)
        }
        if (userIdOrNull == null) {
            return; // 식별 수단 없음(만료 쿠키 등) — 멱등 무시
        }
        // 전환기 폴백: 세션 없는 구 토큰 사용자는 기존 의미(전 기기 무효화)로 처리한다.
        // 동시 로그아웃의 token_version lost update 를 막기 위해 행을 잠그고 조회한다(changePassword/withdraw 와 동일).
        User user = userRepository.findByIdForUpdate(userIdOrNull)
                .orElseThrow(UserException.UserNotFoundException::new);
        user.bumpTokenVersion();
    }

    @Override
    @Transactional
    public void logoutAll(Long userId) {
        // 범프의 lost update 방지 — 행잠금 후 세션 일괄 폐기(기존 자격 변경 경로와 동일 순서)
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(UserException.UserNotFoundException::new);
        user.bumpTokenVersion();
        authSessionService.revokeAll(userId, SessionRevokeReason.LOGOUT_ALL);
    }

    @Override
    @Transactional
    public void forceLogout(ForceLogoutCommand forceLogoutCommand) {
        // 관리자가 대상 사용자의 모든 토큰을 즉시 무효화한다 — logout 과 동일하게 행을 잠가
        // token_version lost update 를 막는다. bump 즉시 인증 필터의 버전 비교에서 기존 토큰이 401 이 된다.
        User user = userRepository.findByIdForUpdate(forceLogoutCommand.targetUserId())
                .orElseThrow(UserException.UserNotFoundException::new);
        user.bumpTokenVersion();
        authSessionService.revokeAll(user.getId(), SessionRevokeReason.ADMIN_FORCE);
        // reason 은 null 이다 — 강제 로그아웃은 사유를 받지 않는다(정지와 달리 입력 칸이 없다).
        adminUserActionLogRepository.save(AdminUserActionLog.of(
                forceLogoutCommand.actorUserId(), user.getId(), AdminUserAction.FORCE_LOGOUT, null));
        eventPublisher.publishEvent(new AdminUserActionEvent(
                AdminUserAction.FORCE_LOGOUT, user.getId(), forceLogoutCommand.actorUserId()));
        log.info("Admin force logout. actorId={}, targetUserId={}",
                forceLogoutCommand.actorUserId(), forceLogoutCommand.targetUserId());
    }

    @Override
    @Transactional
    public void updateProfile(UpdateProfileCommand updateProfileCommand) {
        reservedNamePolicy.validate(updateProfileCommand.name());
        // 행잠금 — @DynamicUpdate 가 교차 컬럼 되돌림은 막지만, 같은 행에 대한 정지·토큰 폐기와의 순서
        // (감사 로그와 실제 상태 일치)는 잠금이 보장한다.
        User user = userRepository.findByIdForUpdate(updateProfileCommand.userId())
                .orElseThrow(UserException.UserNotFoundException::new);
        String previousName = user.getName();
        user.updateProfile(updateProfileCommand.name(), updateProfileCommand.grade(),
                updateProfileCommand.college(), updateProfileCommand.major(), clock.instant());
        // 학기 시작 앞 2주를 빼면 프로필 저장은 ON/OFF 와 무관하게 그 학기 정보 확인으로 기록한다 — 이미 새 학년으로 고친
        // 사람에게 확인 팝업이 +1 을 다시 제안해 학년이 두 번 오르는 경로를 막는다. 앞 2주에는 새 학기 팝업이 켜져 있으면
        // 새 학기, 꺼져 있으면 지난 학기로 남긴다. 같은 트랜잭션이라 저장이 실패하면 기록도 없다.
        profileCheckConfirmationRecorder.recordOnSave(user.getId(), LocalDate.now(clock));
        // 회장 이름은 동아리 상세 정보 탭("동아리 회장")의 서버 HTML 에 실린다 — 이름이 실제로 바뀌었을 때만, 이 회원이
        // 이끄는 동아리마다 커밋 뒤 상세 재생성을 요청한다(#1388). 학년·전공만 바꾼 저장은 상세에 보이지 않는다.
        if (!Objects.equals(previousName, user.getName())) {
            clubMemberRepository.findAllByUserIdAndRole(user.getId(), ClubMemberRole.LEADER)
                    .forEach(leaderMembership -> eventPublisher.publishEvent(
                            new ClubPublicPageChangedEvent(leaderMembership.getClub().getId())));
        }
    }

    @Override
    @Transactional
    public void changePassword(ChangePasswordCommand changePasswordCommand) {
        // token_version lost update 를 막기 위해 행을 잠그고 조회한다(logout/withdraw 와 동일).
        User user = userRepository.findByIdForUpdate(changePasswordCommand.userId())
                .orElseThrow(UserException.UserNotFoundException::new);
        LocalDateTime now = LocalDateTime.now(clock);
        // 현재 비밀번호 추측 제한(#1321 L-5) — 이미 한도면 BCrypt 전에 429. 번호 변경과 같은 창을 쓴다.
        stepUpAttemptRateLimiter.assertWithinLimit(user.getId(), now);
        if (!passwordEncoder.matches(changePasswordCommand.currentPassword(), user.getPasswordHash())) {
            stepUpAttemptRateLimiter.recordFailureOrThrow(user.getId(), now);
            throw new UserException.InvalidCurrentPasswordException();
        }
        if (passwordEncoder.matches(changePasswordCommand.newPassword(), user.getPasswordHash())) {
            throw new UserException.SamePasswordException();
        }
        user.changePassword(encodePassword(changePasswordCommand.newPassword()));
        // 아래에서 재로그인을 요구하므로, 그 사이 남이 틀려 걸린 잠금이 새 비밀번호의 로그인까지 막지 않게 푼다(#1440).
        user.clearLoginLock();
        // 변경 후 재로그인 강제 — 발급된 모든 토큰을 무효화한다(탈취된 세션 차단).
        user.bumpTokenVersion();
        authSessionService.revokeAll(user.getId(), SessionRevokeReason.CREDENTIAL_CHANGE);
        releaseKakaoLink(user.getId(), "비밀번호 변경");
    }

    @Override
    @Transactional
    public void changePhone(ChangePhoneCommand changePhoneCommand, String clientIp, String userAgent) {
        LocalDateTime now = LocalDateTime.now(clock);

        // 세션 검증(403)이 최우선 — 미존재·미인증·완료 창(10분) 초과·용도 불일치 전부 사유 미특정 403.
        PhoneVerification verifiedSession = phoneVerificationSessionManager.getVerifiedSessionForUpdate(
                changePhoneCommand.verificationToken(), VerificationPurpose.PHONE_CHANGE, now);
        // 세션 대상과 요청자가 다르면 동일하게 403 — 타인 세션 토큰 탈취로 내 계정 번호를 바꾸는 경로 차단.
        if (!changePhoneCommand.userId().equals(verifiedSession.getTargetUserId())) {
            throw new PhoneVerificationException.PhoneNotVerifiedException();
        }

        String verifiedPhone = verifiedSession.getPhone();
        // 발급 시 검사했더라도 인증~완료 사이 창의 선점을 재검증한다(TOCTOU) — 최종 방어는 ux_users_phone.
        if (userRepository.existsByPhoneAndIdNot(verifiedPhone, changePhoneCommand.userId())) {
            throw new UserException.DuplicateAccountException();
        }

        User user = userRepository.findByIdForUpdate(changePhoneCommand.userId())
                .orElseThrow(UserException.UserNotFoundException::new);
        // 복구 수단(전화번호) 교체는 비밀번호 변경과 동급 — 현재 비밀번호로 step-up 인증한다.
        // 세션 소비 전에 실패시키므로 비밀번호 오입력 시 인증 세션은 살아있어 재시도만 하면 된다.
        // 그 재시도는 비밀번호 변경과 같은 실패 창으로 제한한다(#1321 L-5) — 이미 한도면 BCrypt 전에 429.
        stepUpAttemptRateLimiter.assertWithinLimit(user.getId(), now);
        if (!passwordEncoder.matches(changePhoneCommand.currentPassword(), user.getPasswordHash())) {
            stepUpAttemptRateLimiter.recordFailureOrThrow(user.getId(), now);
            throw new UserException.InvalidCurrentPasswordException();
        }
        user.changePhone(verifiedPhone, now);
        // 복구 수단 변경 후 재로그인 강제 — 발급된 모든 토큰을 무효화한다(changePassword 와 동일).
        user.bumpTokenVersion();
        authSessionService.revokeAll(user.getId(), SessionRevokeReason.CREDENTIAL_CHANGE);
        phoneVerificationSessionManager.consume(verifiedSession, user.getId(), clientIp, userAgent);
        try {
            // UPDATE 를 지금 내보내 번호 선점 경합을 이 자리에서 분류한다 — 커밋 시점 flush 로 미루면
            // 이 catch 밖(커밋 예외 경유 500)으로 새어 나간다.
            userRepository.flush();
        } catch (DataIntegrityViolationException racedPhoneChange) {
            if (!PostgresConstraintViolations.isUniqueViolationOf(racedPhoneChange, USERS_PHONE_UNIQUE_CONSTRAINT)) {
                throw racedPhoneChange;
            }
            throw new UserException.DuplicateAccountException();
        }
    }

    /**
     * 동시 가입 경합으로 인한 학번·전화번호 unique 위반 only true.
     * 그 외 무결성 위반은 그대로 위로 전파한다 (club_member 23505 처리 전례).
     */
    private static boolean isDuplicateAccountViolation(DataIntegrityViolationException exception) {
        return PostgresConstraintViolations.isUniqueViolationOf(exception, USERS_STUDENT_ID_UNIQUE_CONSTRAINT)
                || PostgresConstraintViolations.isUniqueViolationOf(exception, USERS_PHONE_UNIQUE_CONSTRAINT);
    }

    @Override
    @Transactional
    public void resetPassword(ResetPasswordCommand resetPasswordCommand, String clientIp, String userAgent) {
        // 이용 정지 검사를 여기에 두지 않는 것은 의도다 — 비로그인 경로라 정지 여부를 확인해주는 순간
        // 학번·번호를 아는 제3자가 재설정 시도만으로 계정 상태를 알아낸다(로그인이 비밀번호 검증 뒤에
        // 검사하는 것과 같은 이유). 재설정에 성공해도 로그인 단계에서 막히므로 실익도 없다.
        LocalDateTime now = LocalDateTime.now(clock);

        // 잠금 순서는 세션 행 → 유저 행 — signup·changePhone 소비 경로와 같은 방향이라 순환 대기(데드락)가 없다.
        // 세션 검증(403)이 최우선: 미존재·미인증·완료 창(10분) 초과·용도 불일치 전부 사유 미특정 403.
        PhoneVerification verifiedSession = phoneVerificationSessionManager.getVerifiedSessionForUpdate(
                resetPasswordCommand.verificationToken(), VerificationPurpose.PASSWORD_RESET, now);

        Long targetUserId = verifiedSession.getTargetUserId();
        if (targetUserId == null) {
            throw new UserException.PasswordResetNotAllowedException();
        }
        // 인증~완료 사이에 탈퇴하면 @SQLRestriction 으로 조회되지 않는다 — 사유 미특정 400 으로 수렴.
        User user = userRepository.findByIdForUpdate(targetUserId)
                .orElseThrow(UserException.PasswordResetNotAllowedException::new);

        // 인증~완료 사이에 계정 번호가 바뀌면 세션 번호는 더 이상 "그 계정의 등록 번호"가 아니다 (spec §10.2
        // 성공 조건 = 등록 번호 실소유). 번호 변경으로 방어한 피해자의 계정을 구 세션으로 재설정하는 경로를 닫는다.
        if (!user.getPhone().equals(verifiedSession.getPhone())) {
            throw new UserException.PasswordResetNotAllowedException();
        }
        if (passwordEncoder.matches(resetPasswordCommand.newPassword(), user.getPasswordHash())) {
            throw new UserException.SamePasswordException();
        }

        user.changePassword(encodePassword(resetPasswordCommand.newPassword()));
        // 비밀번호를 잊어(또는 남이 일부러 틀려) 잠긴 사람이 재설정을 마치고도 남은 시간 동안 못 들어가지 않게 잠금을 푼다(#1440).
        user.clearLoginLock();
        // 재설정 = 계정 탈취 대응 경로일 수 있다 — 발급된 모든 토큰을 무효화한다(전 기기 로그아웃).
        user.bumpTokenVersion();
        authSessionService.revokeAll(user.getId(), SessionRevokeReason.CREDENTIAL_CHANGE);
        releaseKakaoLink(user.getId(), "비밀번호 재설정");
        phoneVerificationSessionManager.consume(verifiedSession, user.getId(), clientIp, userAgent);
    }

    @Override
    @Transactional
    public void withdraw(Long userId) {
        // logout 과 동일하게 행을 잠가 token_version lost update 를 막고, @SQLDelete 로 soft-delete 한다.
        // bumpTokenVersion 으로 발급된 모든 토큰이 즉시 무효화되고, soft-delete 로 이후 인증이 차단된다.
        // 소속 멤버십은 LEFT 이력과 함께 soft-delete 한다 — 회원 수·회비 발행·감사 집계가 같은 기준을 본다(#911).
        // 멤버십 행은 deleted_at 으로 남아 가입 이력이 보존된다. 행 자체엔 PII 가 없어(user_id·club_id·role)
        // 잔존해도 무방하고, 물리 파기가 필요해지면 PiiRetentionJob 을 확장한다(현재 잡은 club_member 를 다루지 않는다).
        // 지원서 등 잔여 데이터·PII 물리 파기는 보관기간 파기 잡(PIPA)이 맡는다.
        // users 행 잠금이 이 트랜잭션의 첫 조회다 — 아래 등록 신청 자동 취소가 같은 잠금 순서(users → club → …)를 따른다.
        userRepository.findByIdForUpdate(userId).orElseThrow(UserException.UserNotFoundException::new);
        // 승인 대기·반려 동아리 등록 신청은 탈퇴와 함께 취소한다 — 그 동아리의 회장 행도 지워져 아래 회장 검사를 통과한다.
        // 잠근 뒤 승인됐으면 건너뛰고, 아래 회장 검사가 탈퇴 전체를 롤백한다(동아리 등록 신청 스펙 §7-5).
        clubRegistrationService.cancelOpenOnWithdrawal(userId);
        // 취소의 연쇄 정리가 영속성 컨텍스트를 비웠을 수 있어 다시 읽는다(행 잠금은 트랜잭션 끝까지 유지된다).
        User user = userRepository.findById(userId)
                .orElseThrow(UserException.UserNotFoundException::new);
        // 동아리 회장이 탈퇴하면 회장직이 공석이 되어 운영이 막힌다. 회장 인계(succession) 후 탈퇴하도록 막는다.
        if (clubMemberRepository.existsByUserIdAndRole(userId, ClubMemberRole.LEADER)) {
            throw new UserException.LeaderCannotWithdrawException();
        }
        user.bumpTokenVersion();
        // 탈퇴도 계정 자격 소멸 계열로 CREDENTIAL_CHANGE 로 묶는다(전용 사유 분리는 감사 수요 생기면 후속).
        authSessionService.revokeAll(user.getId(), SessionRevokeReason.CREDENTIAL_CHANGE);
        clubMemberCommandService.leaveAllOnWithdrawal(user.getId());
        // 본인 PENDING 가입 요청은 자동 거절하고 확보했던 자리를 환급한다(#1142) — 잠금 순서 users → club_member → club_join_code.
        joinRequestService.rejectAllPendingOnWithdrawal(user.getId());
        // 면접 라운드의 가능 시간 응답·배정을 지우고 멤버를 제외한다 — 탈퇴자는 운영진 인원 목록에 없어
        // 자동 배정·정원·확정에 남으면 아무도 치울 수 없다(#1637). 잠금은 위 뒤에 interview_round_member(id 순).
        interviewAssignmentService.releaseAllOnWithdrawal(user.getId());
        releaseKakaoLink(user.getId(), "탈퇴");
        userRepository.delete(user);
    }

    @Override
    public UserQuery getById(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(UserException.UserNotFoundException::new);
        return UserQuery.from(user);
    }

    // 관리자 사용자 검색에서 정렬 가능한 필드. 클라이언트 sort 가 JPQL @Query 의 ORDER BY 로 그대로
    // 들어가므로, 허용 목록 밖 속성은 SortWhitelist 가 400 으로 거부한다(임의 필드 정렬·오류 쿼리 차단).
    private static final Set<String> ALLOWED_ADMIN_USER_SORT =
            Set.of("studentId", "name", "createdAt");

    private static final Sort DEFAULT_ADMIN_USER_SORT =
            Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));

    @Override
    public Page<UserSearchResultQuery> searchForAdmin(String queryOrNull, UserStatus statusOrNull,
                                                      UserRole roleOrNull, Pageable pageable) {
        SortWhitelist.assertAllowed(pageable.getSort(), ALLOWED_ADMIN_USER_SORT);
        PageRequestGuard.assertOffsetWithinInt(pageable);
        // 검색어는 선택이다 — 상태 필터만으로 목록을 훑는 경로(정지 회원 찾기)가 필요하다.
        // 리포지토리가 CONCAT 으로 LIKE 패턴을 조립하므로 여기서 와일드카드를 죽여 넘긴다(ESCAPE '!' 와 한 쌍).
        String normalizedQuery = StringUtils.hasText(queryOrNull)
                ? LikeEscapes.escape(queryOrNull.strip())
                : null;
        return userRepository.searchForAdmin(normalizedQuery, statusOrNull, roleOrNull, withStableSort(pageable))
                .map(UserSearchResultQuery::from);
    }

    /**
     * 정렬이 지정되지 않으면 최근 가입순, 지정됐으면 그 뒤에 id DESC 를 덧붙인다.
     * tie-breaker 가 없으면 같은 createdAt 을 가진 행들의 순서가 매 쿼리마다 달라져 페이징이 새거나 겹친다.
     */
    private Pageable withStableSort(Pageable pageable) {
        Sort sort = pageable.getSort().isSorted()
                ? pageable.getSort().and(Sort.by(Sort.Order.desc("id")))
                : DEFAULT_ADMIN_USER_SORT;
        return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(), sort);
    }
}
