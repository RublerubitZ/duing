package com.duing.domain.application.service.dto.query;

import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import java.time.LocalDateTime;

public record ApplicantQuery(
        Long applicationId,
        Long userId,
        String userName,
        String studentId,
        College college,
        String major,
        Grade grade,
        ApplicationStatus status,
        LocalDateTime submittedAt,
        LocalDateTime interviewStartAt,
        Integer myScore
) {
    /**
     * {@code row} 의 interviewStartAt 은 ASSIGNED InterviewSchedule 이 가리키는 슬롯의 startTime 으로
     * QueryDSL repository 에서 직접 채워 넘긴다. ASSIGNED schedule 이 없으면 null.
     * 더 이상 {@code Application.getInterviewAt()} 스칼라 필드를 읽지 않는다.
     */
    public static ApplicantQuery of(ApplicantRowQuery row) {
        return new ApplicantQuery(
                row.applicationId(),
                row.userId(),
                row.userName(),
                row.studentId(),
                row.college(),
                row.major(),
                row.grade(),
                row.status(),
                row.submittedAt(),
                row.interviewStartAt(),
                row.myScore()
        );
    }
}
