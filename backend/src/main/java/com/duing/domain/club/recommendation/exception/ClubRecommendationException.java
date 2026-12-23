package com.duing.domain.club.recommendation.exception;

import com.duing.global.ai.AiCallException;
import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class ClubRecommendationException extends ApplicationException {

    protected ClubRecommendationException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static ClubRecommendationException from(AiCallException callFailure) {
        return switch (callFailure.getReason()) {
            case OWNER_LIMIT -> new UserLimitException();
            case TOTAL_LIMIT -> new QuotaExhaustedException();
            case NOT_EXECUTED, FAILED -> new FailedException();
        };
    }

    public static class WishTooShortException extends ClubRecommendationException {
        private static final String MESSAGE = "하고 싶은 것을 2자 이상 적어 주세요.";

        public WishTooShortException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "AI_RECOMMENDATION_WISH_TOO_SHORT");
        }
    }

    public static class ReligiousWishException extends ClubRecommendationException {
        // 이 문구는 서버 로그에도 남는다 — 종교 때문에 막혔다는 것을 적지 않는다.
        private static final String MESSAGE = "이 글로는 AI 추천을 받을 수 없습니다. 탐색에서 찾아보세요.";

        public ReligiousWishException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST, "AI_RECOMMENDATION_RELIGIOUS_WISH");
        }
    }

    public static class DisabledException extends ClubRecommendationException {
        private static final String MESSAGE = "지금은 AI 추천을 쓸 수 없습니다.";

        public DisabledException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "AI_RECOMMENDATION_DISABLED");
        }
    }

    public static class UserLimitException extends ClubRecommendationException {
        private static final String MESSAGE = "오늘은 모두 썼습니다. 다음 오전 9시에 다시 채워집니다.";

        public UserLimitException() {
            super(MESSAGE, HttpStatus.TOO_MANY_REQUESTS, "AI_RECOMMENDATION_USER_LIMIT");
        }
    }

    public static class QuotaExhaustedException extends ClubRecommendationException {
        // Cloudflare 는 오전 9시(UTC 자정)가 지나도 한동안 계속 막을 때가 있어 시각을 약속하지 않는다.
        private static final String MESSAGE =
                "준비된 AI 추천이 모두 쓰였습니다. 매일 오전 9시에 다시 채워지지만 늦어질 수 있습니다.";

        public QuotaExhaustedException() {
            super(MESSAGE, HttpStatus.SERVICE_UNAVAILABLE, "AI_RECOMMENDATION_QUOTA_EXHAUSTED");
        }
    }

    public static class FailedException extends ClubRecommendationException {
        private static final String MESSAGE = "추천을 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요.";

        public FailedException() {
            super(MESSAGE, HttpStatus.BAD_GATEWAY, "AI_RECOMMENDATION_FAILED");
        }
    }
}
