package com.duing.domain.interview.event;

import java.util.Map;

/** 라운드 확정 한 번에 하나 — 확정된 지원마다 배정된 슬롯을 담는다. */
public record InterviewScheduledEvent(Long roundId, Map<Long, Long> slotIdByApplicationId) {}
