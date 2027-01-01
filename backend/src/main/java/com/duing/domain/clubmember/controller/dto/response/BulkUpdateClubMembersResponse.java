package com.duing.domain.clubmember.controller.dto.response;

import com.duing.domain.clubmember.service.dto.query.BulkUpdateClubMembersResult;
import java.util.List;

public record BulkUpdateClubMembersResponse(
        int updated,
        List<FailureResponse> failures
) {
    public record FailureResponse(Long memberId, String reason) {
        public static FailureResponse from(BulkUpdateClubMembersResult.Failure failure) {
            return new FailureResponse(failure.memberId(), failure.reason());
        }
    }

    public static BulkUpdateClubMembersResponse from(BulkUpdateClubMembersResult bulkResult) {
        return new BulkUpdateClubMembersResponse(
                bulkResult.updated(),
                bulkResult.failures().stream().map(FailureResponse::from).toList()
        );
    }
}
