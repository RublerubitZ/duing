package com.duing.domain.user.exception;

import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class UserException extends ApplicationException {

    protected UserException(String message, HttpStatus status) {
        super(message, status);
    }

    protected UserException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static class UserNotFoundException extends UserException {
        private static final String MESSAGE = "사용자를 찾을 수 없습니다.";

        public UserNotFoundException() {
            super(MESSAGE, HttpStatus.NOT_FOUND);
        }
    }

    // 학번/전화번호 중 무엇이 중복인지 응답으로 드러내지 않는 단일 예외 — 회원가입 응답으로
    // 특정 값의 가입 여부를 알아내는 계정 열거(account enumeration)를 막는다.
    public static class DuplicateAccountException extends UserException {
        private static final String MESSAGE = "이미 가입된 정보가 있습니다. 입력 내용을 다시 확인해주세요.";

        public DuplicateAccountException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    public static class InvalidCredentialsException extends UserException {
        private static final String MESSAGE = "학번 또는 비밀번호가 올바르지 않습니다.";

        public InvalidCredentialsException() {
            super(MESSAGE, HttpStatus.UNAUTHORIZED);
        }
    }

    public static class LeaderCannotWithdrawException extends UserException {
        private static final String MESSAGE = "동아리 회장은 회장직을 인계한 뒤 탈퇴할 수 있습니다.";

        public LeaderCannotWithdrawException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    public static class AccountLockedException extends UserException {
        private static final String MESSAGE = "로그인 시도가 너무 많아 계정이 일시적으로 잠겼습니다. 잠시 후 다시 시도해주세요.";

        public AccountLockedException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    /**
     * 관리자가 이용 정지한 계정. 잠금(AccountLocked, 자동 해제)과 달리 관리자 해제 전까지 풀리지 않는다.
     * 정지 사유는 감사 로그에만 있으므로 호출부가 최신 정지 로그의 사유를 넘긴다 — 로그가 없으면(옛 데이터·
     * DB 직접 정지) 사유 없이 문의처만 안내한다.
     */
    public static class AccountSuspendedException extends UserException {

        private static final String CONTACT = "문의: duing.official@gmail.com";

        public AccountSuspendedException(String reason) {
            super(buildMessage(reason), HttpStatus.FORBIDDEN, "ACCOUNT_SUSPENDED");
        }

        private static String buildMessage(String reason) {
            if (reason == null || reason.isBlank()) {
                return "정지된 계정입니다. " + CONTACT;
            }
            return "정지된 계정입니다. 사유: " + reason + " — " + CONTACT;
        }
    }

    public static class TooManyLoginAttemptsException extends UserException {
        private static final String MESSAGE = "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요.";

        public TooManyLoginAttemptsException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    public static class TooManyStepUpAttemptsException extends UserException {
        private static final String MESSAGE = "비밀번호 확인 시도가 너무 많습니다. 잠시 후 다시 시도해주세요.";

        public TooManyStepUpAttemptsException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    public static class KakaoRateLimitedException extends UserException {
        private static final String MESSAGE = "요청이 많습니다. 잠시 뒤 다시 시도해 주세요.";

        public KakaoRateLimitedException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS, "KAKAO_RATE_LIMITED");
        }
    }

    public static class KakaoAdminNotAllowedException extends UserException {
        private static final String MESSAGE =
                "총동연 관리자 계정은 카카오 로그인을 사용할 수 없습니다. 학번과 비밀번호로만 로그인할 수 있습니다.";

        public KakaoAdminNotAllowedException() {
            super(MESSAGE, HttpStatus.FORBIDDEN, "KAKAO_ADMIN_NOT_ALLOWED");
        }
    }

    public static class KakaoAccountAlreadyLinkedException extends UserException {
        private static final String MESSAGE = "이미 다른 계정에 연결된 카카오 계정입니다.";

        public KakaoAccountAlreadyLinkedException() {
            super(MESSAGE, HttpStatus.CONFLICT, "KAKAO_ACCOUNT_ALREADY_LINKED");
        }
    }

    public static class KakaoLinkExistsException extends UserException {
        private static final String MESSAGE = "이미 다른 카카오 계정이 연결돼 있습니다. 설정에서 해제한 뒤 다시 연결해 주세요.";

        public KakaoLinkExistsException() {
            super(MESSAGE, HttpStatus.CONFLICT, "KAKAO_LINK_EXISTS");
        }
    }

    public static class InvalidCurrentPasswordException extends UserException {
        private static final String MESSAGE = "현재 비밀번호가 일치하지 않습니다.";

        public InvalidCurrentPasswordException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "INVALID_CURRENT_PASSWORD");
        }
    }

    public static class SamePasswordException extends UserException {
        private static final String MESSAGE = "새 비밀번호는 기존 비밀번호와 달라야 합니다.";

        public SamePasswordException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }

    /**
     * 새 비밀번호가 BCrypt 한도(UTF-8 72바이트)를 넘는다. DTO 규칙(8~20자)은 문자 수만 보므로 이모지 같은 4바이트
     * 문자가 많으면 20자 안에서도 넘는다 — 화면 입력(최대 56바이트)으로는 닿지 않고 API 직접 호출에서만 생긴다.
     */
    public static class PasswordTooLongException extends UserException {
        private static final String MESSAGE = "비밀번호가 너무 깁니다. 이모지 등 일부 문자는 더 많은 공간을 차지합니다.";

        public PasswordTooLongException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }

    /** 재설정 완료 단계의 대상 계정 소실(미존재·탈퇴·번호 변경) — 사유 미특정 단일 400 (spec §7.8). */
    public static class PasswordResetNotAllowedException extends UserException {
        private static final String MESSAGE = "등록된 정보를 확인할 수 없습니다.";

        public PasswordResetNotAllowedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "PASSWORD_RESET_NOT_ALLOWED");
        }
    }

    public static class SessionNotFoundException extends UserException {
        private static final String MESSAGE = "해당 세션을 찾을 수 없습니다.";

        public SessionNotFoundException() {
            super(MESSAGE, HttpStatus.NOT_FOUND);
        }
    }

    /** 관리자가 자기 계정을 정지하는 것을 막는다 — 자기 자신을 잠그는 사고 방지. */
    public static class SelfSuspendNotAllowedException extends UserException {

        private static final String MESSAGE = "자기 자신의 계정은 정지할 수 없습니다.";

        public SelfSuspendNotAllowedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "SELF_SUSPEND_NOT_ALLOWED");
        }
    }

    /** ADMIN 계정은 정지 대상이 아니다 — 관리자 전원이 잠기는 상황을 구조적으로 배제한다. */
    public static class AdminSuspendNotAllowedException extends UserException {

        private static final String MESSAGE = "관리자 계정은 정지할 수 없습니다.";

        public AdminSuspendNotAllowedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "ADMIN_SUSPEND_NOT_ALLOWED");
        }
    }

    /** 역할 관리자가 자기 역할을 바꾸는 것을 막는다 — 스스로 관리자를 내려놓아 지정 권한이 사라지는 사고 방지. */
    public static class SelfRoleChangeNotAllowedException extends UserException {

        private static final String MESSAGE = "자기 자신의 역할은 바꿀 수 없습니다.";

        public SelfRoleChangeNotAllowedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "SELF_ROLE_CHANGE_NOT_ALLOWED");
        }
    }

    /** 정지된 계정은 관리자 정지 금지 정책 때문에 관리자가 되면 다시 정지할 수 없어 지정 자체를 막는다. */
    public static class SuspendedAdminGrantNotAllowedException extends UserException {

        private static final String MESSAGE = "이용 정지된 계정은 관리자로 지정할 수 없습니다.";

        public SuspendedAdminGrantNotAllowedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "SUSPENDED_ADMIN_GRANT_NOT_ALLOWED");
        }
    }

    public static class ReservedNameException extends UserException {
        private static final String MESSAGE = "사용할 수 없는 이름입니다. 다른 이름을 입력해 주세요.";

        public ReservedNameException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }
}
