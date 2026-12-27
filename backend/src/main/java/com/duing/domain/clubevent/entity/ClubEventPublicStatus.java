package com.duing.domain.clubevent.entity;

/** 동아리 화면의 일정 배지. 총동연이 내린 사실은 운영진에게만 알린다 — 부원에게는 부원 전용 일정과 같다. */
public enum ClubEventPublicStatus {
    PRIVATE,
    PUBLIC,
    HIDDEN;

    public static ClubEventPublicStatus of(ClubEvent event, boolean managerView) {
        if (event.getPublicHiddenAt() != null) return managerView ? HIDDEN : PRIVATE;
        return event.isPublicEvent() ? PUBLIC : PRIVATE;
    }
}
