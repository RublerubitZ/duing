package com.duing.domain.clubregistration.exception;

import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class ClubRegistrationException extends ApplicationException {

    protected ClubRegistrationException(String message, HttpStatus status) {
        super(message, status);
    }

    public static class OpenRegistrationExists extends ClubRegistrationException {
        private static final String MESSAGE = "심사 중인 동아리 등록 신청이 있습니다. 결과가 나온 뒤 다시 신청해 주세요.";

        public OpenRegistrationExists() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    /** 요건 미달 — 메시지는 행 번호와 항목 이름만 담는다(WARN 로그에 남으므로 이름·학번·전화번호 값 금지, 스펙 §5). */
    public static class RequirementNotMet extends ClubRegistrationException {
        public RequirementNotMet(String message) {
            super(message, HttpStatus.BAD_REQUEST);
        }
    }

    public static class NotFound extends ClubRegistrationException {
        private static final String MESSAGE = "동아리 등록 신청을 찾을 수 없습니다.";

        public NotFound() {
            super(MESSAGE, HttpStatus.NOT_FOUND);
        }
    }

    public static class AlreadyApproved extends ClubRegistrationException {
        private static final String MESSAGE = "이미 승인된 동아리 등록 신청은 취소할 수 없습니다.";

        public AlreadyApproved() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    public static class InvalidLogo extends ClubRegistrationException {
        private static final String MESSAGE = "로고는 두잉에 올린 동아리 로고 이미지만 쓸 수 있습니다.";

        public InvalidLogo() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }
}
