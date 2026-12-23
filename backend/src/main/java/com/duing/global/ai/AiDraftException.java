package com.duing.global.ai;

import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class AiDraftException extends ApplicationException {

    protected AiDraftException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    /** 모델이 실행되지 않은 것이 확실해 예약한 횟수를 돌려줘도 되는 실패인가. */
    public boolean isRefundable() {
        return false;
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

    /** 앱 하루 상한 소진과 Cloudflare 무료 할당 소진(3036). 둘 다 모델이 실행되지 않았다. */
    public static class QuotaExhaustedException extends AiDraftException {
        // Cloudflare 는 오전 9시(UTC 자정)가 지나도 한동안 계속 막을 때가 있어 시각을 약속하지 않는다.
        private static final String MESSAGE =
                "준비된 AI 초안이 모두 쓰였습니다. 매일 오전 9시에 다시 채워지지만 늦어질 수 있습니다.";

        public QuotaExhaustedException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "AI_DRAFT_QUOTA_EXHAUSTED");
        }

        @Override
        public boolean isRefundable() {
            return true;
        }
    }

    public static class FailedException extends AiDraftException {
        private static final String MESSAGE =
                "초안을 만들지 못했습니다. 잠시 뒤 다시 시도하거나 직접 작성해 주세요.";

        private final boolean refundable;

        /** @param refundable 모델이 실행되지 않은 것이 확실하면 true — 애매하면 false 로 둔다(무료 할당을 넘지 않는 쪽). */
        public FailedException(boolean refundable) {
            super(MESSAGE, HttpStatus.BAD_GATEWAY, "AI_DRAFT_FAILED");
            this.refundable = refundable;
        }

        @Override
        public boolean isRefundable() {
            return refundable;
        }
    }
}
