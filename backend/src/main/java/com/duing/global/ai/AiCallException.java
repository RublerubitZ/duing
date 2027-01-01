package com.duing.global.ai;

import lombok.Getter;

/** AI 를 부르지 못했거나 결과를 못 쓴다. 기능과 무관한 실패라 응답 코드와 문구는 각 기능이 정해 바꿔 던진다. */
@Getter
public class AiCallException extends RuntimeException {

    public enum Reason {
        /** 동아리·회원의 하루 몫을 다 썼다. */
        OWNER_LIMIT,
        /** 앱의 하루 상한이나 Cloudflare 무료 할당이 바닥났다. */
        TOTAL_LIMIT,
        /** 모델이 실행되지 않은 것이 확실하다. */
        NOT_EXECUTED,
        /** 모델이 실행됐거나, 실행됐는지 알 수 없다. */
        FAILED
    }

    private final Reason reason;

    public AiCallException(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }

    /** 예약한 횟수를 돌려줘도 되는가 — 애매하면 돌려주지 않는다(무료 할당을 넘지 않는 쪽). */
    public boolean isRefundable() {
        return reason != Reason.FAILED;
    }
}
