package com.duing.domain.user.service.dto.query;

import java.time.LocalDateTime;

/** 카카오 연결 상태. linkedAt 은 연결 행의 createdAt(system regime 벽시계)이고, 연결이 없으면 null 이다. */
public record KakaoLinkQuery(boolean linked, LocalDateTime linkedAt) {

    public static KakaoLinkQuery notLinked() {
        return new KakaoLinkQuery(false, null);
    }
}
