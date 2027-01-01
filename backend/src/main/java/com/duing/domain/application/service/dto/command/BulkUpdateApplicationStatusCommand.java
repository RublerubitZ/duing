package com.duing.domain.application.service.dto.command;

import com.duing.domain.application.entity.ApplicationStatus;
import java.util.List;

/**
 * 운영진이 N건의 지원서를 동일 status 로 일괄 전환할 때 쓰는 입력.
 * 규칙에 막히거나 다른 처리와 겹친 건은 그 건만 실패하고 나머지는 저장된다.
 */
public record BulkUpdateApplicationStatusCommand(
        List<Long> applicationIds,
        Long currentUserId,
        ApplicationStatus status
) {
}