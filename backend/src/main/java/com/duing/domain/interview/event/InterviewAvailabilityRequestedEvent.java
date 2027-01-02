package com.duing.domain.interview.event;

import java.util.List;

/** 발송·재알림·재초대 한 번에 하나 — 대상 지원을 모두 담는다. */
public record InterviewAvailabilityRequestedEvent(Long roundId, List<Long> applicationIds, int requestSequence) {}
