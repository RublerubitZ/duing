package com.duing.domain.clubmember.service.dto.query;

import java.util.List;

/** 부원 일괄 처리 결과 — 처리한 인원과, 처리하지 못한 부원마다의 사유. */
public record BulkUpdateClubMembersResult(
        int updated,
        List<Failure> failures
) {
    public record Failure(Long memberId, String reason) {
    }
}
