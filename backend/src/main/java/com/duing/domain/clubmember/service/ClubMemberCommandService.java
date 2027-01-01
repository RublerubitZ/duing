package com.duing.domain.clubmember.service;

import com.duing.domain.clubmember.service.dto.command.BulkUpdateClubMembersCommand;
import com.duing.domain.clubmember.service.dto.command.LeaveClubCommand;
import com.duing.domain.clubmember.service.dto.command.RemoveMemberCommand;
import com.duing.domain.clubmember.service.dto.command.TransferLeaderCommand;
import com.duing.domain.clubmember.service.dto.command.UpdateMemberGenerationCommand;
import com.duing.domain.clubmember.service.dto.command.UpdateMemberRoleCommand;
import com.duing.domain.clubmember.service.dto.query.BulkUpdateClubMembersResult;
import com.duing.domain.clubmember.service.dto.query.TransferLeaderQuery;

public interface ClubMemberCommandService {

    void updateRole(UpdateMemberRoleCommand command);

    void updateGeneration(UpdateMemberGenerationCommand command);

    void removeMember(RemoveMemberCommand command);

    /** 여러 부원의 승급·강등·기수 변경·강퇴를 한 트랜잭션으로 처리한다. 규칙에 걸린 부원만 실패로 돌려주고 나머지는 반영한다. */
    BulkUpdateClubMembersResult bulkUpdate(BulkUpdateClubMembersCommand command);

    void leave(LeaveClubCommand command);

    TransferLeaderQuery transferLeader(TransferLeaderCommand command);

    void removeAllOnClubClosure(Long clubId, Long actorUserId, String reason);

    /** 계정 탈퇴 시 그 회원의 활성 멤버십 전부를 LEFT 이력과 함께 soft-delete 한다. 회장 멤버십이 남아 있으면 거부. */
    void leaveAllOnWithdrawal(Long userId);
}
