package com.duing.global.kakao;

import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class KakaoException extends ApplicationException {

    protected KakaoException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static class AuthFailedException extends KakaoException {
        private static final String MESSAGE = "카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.";

        public AuthFailedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "KAKAO_AUTH_FAILED");
        }
    }

    public static class ProviderUnavailableException extends KakaoException {
        private static final String MESSAGE = "카카오와 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";

        public ProviderUnavailableException() {
            super(MESSAGE, HttpStatus.BAD_GATEWAY, "KAKAO_PROVIDER_UNAVAILABLE");
        }
    }

    public static class LoginDisabledException extends KakaoException {
        private static final String MESSAGE = "지금은 카카오 로그인을 쓸 수 없습니다.";

        public LoginDisabledException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "KAKAO_LOGIN_DISABLED");
        }
    }

    public static class LinkTicketInvalidException extends KakaoException {
        private static final String MESSAGE = "시간이 지났습니다. 카카오 로그인을 다시 시도해 주세요.";

        public LinkTicketInvalidException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "KAKAO_LINK_TICKET_INVALID");
        }
    }
}
