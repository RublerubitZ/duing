package com.duing.domain.application.service.dto.query;

import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import java.time.LocalDateTime;

/**
 * 운영진 지원자 목록의 조회 원본 행 — QueryDSL projection 대상.
 * 응답에 실제로 쓰이는 컬럼만 담아 Application·User 엔티티 전체(비밀번호 해시·전화번호 등)를 읽지 않는다.
 * 답변(jsonb)은 목록에 쓰지 않으므로 읽지 않는다 — 답변은 상세 조회에서만 본다.
 */
public record ApplicantRowQuery(
        Long applicationId,
        ApplicationStatus status,
        LocalDateTime submittedAt,
        Long userId,
        String userName,
        String studentId,
        College college,
        String major,
        Grade grade,
        LocalDateTime interviewStartAt,
        Integer myScore
) {}
