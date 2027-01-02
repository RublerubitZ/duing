import { ApiError } from '@duing/api';
import type { BulkUpdateClubMembersResult, ClubMember } from '@duing/types';
import { runBulkMemberAction } from './runBulkMemberAction';

// 이름을 함께 둔다 — 실패로 보이지만 나중에 받은 명단에는 없는 부원도 이름으로 보인다.
export type BulkMemberFailure = { id: number; name: string; message: string };

type BulkMemberResult = {
  succeeded: number;
  failed: BulkMemberFailure[];
};

type BulkMemberRequests = {
  /** 일괄 API. */
  send: (memberIds: number[]) => Promise<BulkUpdateClubMembersResult>;
  /** 같은 작업의 단건 API — 일괄 API 가 없는 서버에서만 쓴다. */
  sendOne: (memberId: number) => Promise<void>;
  /** 다시 받은 명단의 그 부원(빠졌으면 undefined)이 이미 이 작업을 거친 상태인가. */
  isApplied: (freshMember: ClubMember | undefined) => boolean;
  /** 명단을 다시 받는다. 받지 못하면 undefined. */
  refetchMembers: () => Promise<ClubMember[] | undefined>;
};

// 백엔드가 한 요청에 받는 상한.
const MEMBERS_PER_REQUEST = 500;

/** 부원 일괄 처리를 보내고 성공 인원과 실패한 부원을 모은다. */
export async function bulkMemberUpdate(
  members: readonly ClubMember[],
  { send, sendOne, isApplied, refetchMembers }: BulkMemberRequests,
): Promise<BulkMemberResult> {
  const failed: BulkMemberFailure[] = [];
  let succeeded = 0;

  function collectFailures(requested: readonly ClubMember[], reasons: ReadonlyMap<number, string>) {
    for (const { memberId, name } of requested) {
      const message = reasons.get(memberId);
      if (message !== undefined) failed.push({ id: memberId, name, message });
    }
  }

  for (let start = 0; start < members.length; start += MEMBERS_PER_REQUEST) {
    const requested = members.slice(start, start + MEMBERS_PER_REQUEST);
    const memberIds = requested.map((member) => member.memberId);
    try {
      const { updated, failures } = await send(memberIds);
      succeeded += updated;
      collectFailures(requested, new Map(failures.map(({ memberId, reason }) => [memberId, reason])));
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 405) {
        // 일괄 API 가 없는 서버다(화면이 먼저 나갔거나 서버만 되돌린 때) — 아무도 바뀌지 않았으니 한 명씩 보낸다.
        // 일괄 API 를 실은 릴리스의 다음 릴리스가 나가면(롤백 대상 서버에도 API 가 있다) 이 분기와 sendOne 을 지운다.
        const oneByOne = await runBulkMemberAction(memberIds, sendOne);
        succeeded += oneByOne.succeeded;
        collectFailures(requested, new Map(oneByOne.failed.map(({ id, message }) => [id, message])));
        continue;
      }
      // 4xx 만 처리되지 않은 것이 확실하다. 연결 끊김·타임아웃(0)과 5xx 는 처리된 뒤일 수 있어 새 명단으로 가린다.
      const isRefused = status >= 400 && status < 500;
      const freshMembers = isRefused ? undefined : await refetchMembers();
      const unapplied = freshMembers
        ? requested.filter(({ memberId }) => !isApplied(freshMembers.find((fresh) => fresh.memberId === memberId)))
        : requested;
      succeeded += requested.length - unapplied.length;
      const message = error instanceof Error ? error.message : '처리 실패';
      failed.push(...unapplied.map(({ memberId, name }) => ({ id: memberId, name, message })));
    }
  }
  return { succeeded, failed };
}
