package com.duing.domain.clubmember.controller.dto.request;

import com.duing.domain.clubmember.service.dto.command.BulkUpdateClubMembersCommand;
import com.duing.domain.clubmember.service.dto.command.ClubMemberBulkAction;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record BulkUpdateClubMembersRequest(
        @NotEmpty(message = "부원 ID 목록은 비어있을 수 없습니다.")
        @Size(max = 500, message = "한 번에 처리할 수 있는 부원 수는 500명 이하입니다.")
        List<@NotNull Long> memberIds,

        @NotNull(message = "처리할 작업은 필수 입력값입니다.")
        ClubMemberBulkAction action,

        @Min(value = 1, message = "기수는 1 이상의 정수여야 합니다.")
        Integer generation
) {
    // 단건은 null 이 "기수 비우기"지만, 일괄에서는 값을 빠뜨린 요청이 여러 명의 기수를 지우지 않게 막는다.
    @AssertTrue(message = "변경할 기수는 필수 입력값입니다.")
    public boolean isGenerationPresentForGenerationChange() {
        return action != ClubMemberBulkAction.CHANGE_GENERATION || generation != null;
    }

    public BulkUpdateClubMembersCommand toCommand(Long clubId, Long requesterId) {
        return new BulkUpdateClubMembersCommand(clubId, memberIds, requesterId, action, generation);
    }
}
