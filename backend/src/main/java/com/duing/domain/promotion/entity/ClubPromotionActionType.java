package com.duing.domain.promotion.entity;

public enum ClubPromotionActionType {
    EDIT,
    DELETE,
    HIDE,
    /** 다시 공개 — 유일하게 사유 없이 할 수 있다. */
    RESTORE
}
