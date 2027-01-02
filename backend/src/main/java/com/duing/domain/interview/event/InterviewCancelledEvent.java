package com.duing.domain.interview.event;

import java.util.List;

/** 라운드 취소 한 번에 하나 — 요청을 받은 지원을 모두 담는다. */
public record InterviewCancelledEvent(Long roundId, List<Long> applicationIds) {}
