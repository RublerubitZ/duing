package com.duing.domain.assembly.entity;

public enum AssemblyTaxiPotStatus {
    OPEN,
    MATCHED,
    /** 만든 사람이 취소. */
    CANCELLED,
    /** 관리자가 강제 종료. */
    CLOSED
}
