package com.duing.domain.recruitment.exception;

import com.duing.global.ai.AiCallException;
import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class AiDraftException extends ApplicationException {

    protected AiDraftException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static AiDraftException from(AiCallException callFailure) {
        return switch (callFailure.getReason()) {
            case OWNER_LIMIT -> new ClubLimitException();
            case TOTAL_LIMIT -> new QuotaExhaustedException();
            case NOT_EXECUTED, FAILED -> new FailedException();
        };
    }

    public static class DisabledException extends AiDraftException {
        private static final String MESSAGE = "지금은 AI 초안을 쓸 수 없습니다.";

        public DisabledException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "AI_DRAFT_DISABLED");
        }
    }

    public static class ClubLimitException extends AiDraftException {
        private static final String MESSAGE =
                "이 동아리에서 하루에 쓸 수 있는 횟수를 모두 썼습니다. 다음 오전 9시에 다시 채워집니다.";

        public ClubLimitException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS, "AI_DRAFT_CLUB_LIMIT");
        }
    }

    public static class QuotaExhaustedException extends AiDraftException {
        // Cloudflare 는 오전 9시(UTC 자정)가 지나도 한동안 계속 막을 때가 있어 시각을 약속하지 않는다.
        private static final String MESSAGE =
                "준비된 AI 초안이 모두 쓰였습니다. 매일 오전 9시에 다시 채워지지만 늦어질 수 있습니다.";

        public QuotaExhaustedException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "AI_DRAFT_QUOTA_EXHAUSTED");
        }
    }

    public static class FailedException extends AiDraftException {
        private static final String MESSAGE =
                "초안을 만들지 못했습니다. 잠시 뒤 다시 시도하거나 직접 작성해 주세요.";

        public FailedException() {
            super(MESSAGE, HttpStatus.BAD_GATEWAY, "AI_DRAFT_FAILED");
        }
    }
}
