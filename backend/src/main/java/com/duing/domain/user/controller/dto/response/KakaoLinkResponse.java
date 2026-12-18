package com.duing.domain.user.controller.dto.response;

import com.duing.domain.user.service.dto.query.KakaoLinkQuery;
import com.duing.global.time.TimeMapper;
import java.time.Instant;

/** linkedAt 은 Event Time — 연결 행의 createdAt(system regime)을 Instant 로 바꿔 낸다(TIMEZONE.md). */
public record KakaoLinkResponse(boolean linked, Instant linkedAt) {

    public static KakaoLinkResponse from(KakaoLinkQuery kakaoLinkQuery) {
        Instant linkedAt = kakaoLinkQuery.linkedAt() == null
                ? null
                : TimeMapper.systemWallClockToInstant(kakaoLinkQuery.linkedAt());
        return new KakaoLinkResponse(kakaoLinkQuery.linked(), linkedAt);
    }
}
