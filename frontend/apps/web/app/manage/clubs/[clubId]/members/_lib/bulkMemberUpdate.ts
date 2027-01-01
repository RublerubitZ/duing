import type { BulkUpdateClubMembersResult, ClubMember } from '@duing/types';

// 이름을 함께 둔다 — 응답만 끊긴 탈퇴처럼, 실패로 보이지만 다시 받은 명단에는 없는 부원도 이름으로 보인다.
export type BulkMemberFailure = { id: number; name: string; message: string };

export type BulkMemberResult = {
  succeeded: number;
  failed: BulkMemberFailure[];
};

// 백엔드가 한 요청에 받는 상한.
const MEMBERS_PER_REQUEST = 500;

/** 부원 일괄 처리를 보내고 성공 인원과 실패한 부원을 모은다. 요청이 통째로 실패하면 그 요청의 모두가 같은 사유로 실패다. */
export async function bulkMemberUpdate(
  members: readonly ClubMember[],
  send: (memberIds: number[]) => Promise<BulkUpdateClubMembersResult>,
): Promise<BulkMemberResult> {
  const failed: BulkMemberFailure[] = [];
  let succeeded = 0;
  for (let start = 0; start < members.length; start += MEMBERS_PER_REQUEST) {
    const requested = members.slice(start, start + MEMBERS_PER_REQUEST);
    try {
      const { updated, failures } = await send(requested.map((member) => member.memberId));
      succeeded += updated;
      const reasons = new Map(failures.map((failure) => [failure.memberId, failure.reason]));
      for (const { memberId, name } of requested) {
        const reason = reasons.get(memberId);
        if (reason !== undefined) failed.push({ id: memberId, name, message: reason });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '처리 실패';
      failed.push(...requested.map(({ memberId, name }) => ({ id: memberId, name, message })));
    }
  }
  return { succeeded, failed };
}
