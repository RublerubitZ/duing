package com.duing.domain.assembly.entity;

public enum AssemblyDonationStatus {
    /** 운영자가 진행 여부를 아직 확인하지 못했다 — 소진·종료로 짐작하지 않는다. */
    NEEDS_CHECK,
    PLANNED,
    ONGOING,
    SOLD_OUT,
    ENDED
}
