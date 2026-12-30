'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@duing/api';
import type { ClubMember, RosterCheckStatus } from '@duing/types';
import {
  useClubMembersQuery,
  useManagedClubsQuery,
  useRecordRosterCheckMutation,
  useRemoveMemberMutation,
} from '@duing/hooks';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { toRoute } from '@/app/_lib/route';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { runBulkMemberAction } from '../../_lib/runBulkMemberAction';

export type OpenRosterCheck = Extract<RosterCheckStatus, { pending: true }>;

type Params = {
  clubId: number;
  openCheck: OpenRosterCheck | null;
  isLeader: boolean;
  onSelectionChange: (memberIds: ReadonlySet<number>) => void;
};

/** 고른 부원을 탈퇴 처리하고 점검을 끝낸다. 한 명이라도 처리하지 못했으면 끝냄을 기록하지 않는다. */
export function useFinishRosterCheck({ clubId, openCheck, isLeader, onSelectionChange }: Params) {
  const router = useGuardedRouter();
  const { addToast } = useToast();
  const { refetch: refetchManagedClubs } = useManagedClubsQuery();
  const { refetch: refetchMembers } = useClubMembersQuery(clubId);
  const { mutateAsync: removeMember } = useRemoveMemberMutation(clubId);
  const { mutateAsync: recordRosterCheck } = useRecordRosterCheckMutation(clubId);

  const [confirming, setConfirming] = useState<'REMOVE' | 'FINISH' | null>(null);
  // 창을 열 때 고정한다 — 한 명씩 처리될 때마다 명단이 다시 와서 줄어도 창에 보인 사람과 처리하는 사람이 같다.
  const [targets, setTargets] = useState<ClubMember[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [failures, setFailures] = useState<{ member: ClubMember; message: string }[]>([]);
  const [finishError, setFinishError] = useState<string | null>(null);
  // 이 화면에서 처리한 사람 전부. 명단을 다시 받지 못해 같은 사람을 또 처리해도(404) 두 번 세지 않게 id 로 모은다.
  const removedIdsRef = useRef(new Set<number>());

  const isOnPageRef = useRef(false);
  useEffect(() => {
    isOnPageRef.current = true;
    return () => {
      isOnPageRef.current = false;
    };
  }, []);

  function clearResult() {
    setFailures([]);
    setFinishError(null);
  }

  /** 403 뒤 — 더는 회장이 아니면 알리고 참. 운영 동아리 목록을 다시 받지 못했으면 회장이 바뀌었다고 하지 않는다. */
  async function stopIfNoLongerLeader(): Promise<boolean> {
    const { data: managedClubs } = await refetchManagedClubs();
    if (!isLeader || managedClubs === undefined) return false;
    if (managedClubs.some((club) => club.clubId === clubId && club.myRole === 'LEADER')) return false;

    onSelectionChange(new Set());
    const removedCount = removedIdsRef.current.size;
    // 운영진이 아니게 됐으면 화면이 권한 안내로 바뀐다 — 화면 안 문구 대신 토스트로 남긴다.
    addToast(`회장이 바뀌어 탈퇴 처리를 멈췄어요.${removedCount > 0 ? ` ${removedCount}명은 처리됐어요.` : ''}`, {
      variant: 'error',
    });
    return true;
  }

  /** 모두 처리됐으면 참. */
  async function removeMembers(membersToRemove: ClubMember[]): Promise<boolean> {
    let refusal: ApiError | undefined;
    const { failed } = await runBulkMemberAction(
      membersToRemove.map((member) => member.memberId),
      async (memberId) => {
        // 권한이 없다는 답은 남은 사람도 같다 — 더 보내지 않는다.
        if (refusal) throw refusal;
        try {
          await removeMember(memberId);
        } catch (removeError) {
          if (removeError instanceof ApiError && removeError.status === 404) return; // 이미 나간 사람
          if (removeError instanceof ApiError && removeError.status === 403) refusal = removeError;
          throw removeError;
        }
      },
    );

    // 응답만 끊기고 처리된 사람은 새 명단에 없다. 명단을 다시 받지 못하면 알 수 없으니 실패로 남긴다.
    const { data: freshMembers, isSuccess } = await refetchMembers();
    const remaining = isSuccess
      ? failed.filter(({ id }) => freshMembers.some((member) => member.memberId === id))
      : failed;
    const remainingIds = new Set(remaining.map(({ id }) => id));
    for (const { memberId } of membersToRemove) {
      if (!remainingIds.has(memberId)) removedIdsRef.current.add(memberId);
    }

    if (refusal && (await stopIfNoLongerLeader())) return false;
    onSelectionChange(remainingIds);
    setFailures(
      membersToRemove.flatMap((member) => {
        const failure = remaining.find(({ id }) => id === member.memberId);
        return failure ? [{ member, message: failure.message }] : [];
      }),
    );
    return remaining.length === 0;
  }

  /** 끝냄이 기록됐으면 참. */
  async function recordDone({ semesterYear, semesterTerm }: OpenRosterCheck): Promise<boolean> {
    try {
      await recordRosterCheck({ semesterYear, semesterTerm, result: 'DONE' });
      return true;
    } catch (recordError) {
      const status = recordError instanceof ApiError ? recordError.status : undefined;
      // 점검 기간이 막 끝났다 — 더 할 일이 없으니 끝난 것으로 본다.
      if (status === 409) return true;
      if (status === 403 && (await stopIfNoLongerLeader())) return false;
      setFinishError(`점검을 끝내지 못했어요. ${recordError instanceof Error ? recordError.message : ''}`.trim());
      return false;
    }
  }

  async function run(membersToRemove: ClubMember[]) {
    if (openCheck === null) return;
    setIsRunning(true);
    clearResult();
    const isFinished =
      (membersToRemove.length === 0 || (await removeMembers(membersToRemove))) && (await recordDone(openCheck));

    // 임원의 확인 창은 실패해도 열어 두고 이유를 창 안에 보인다.
    if (isFinished || membersToRemove.length > 0) setConfirming(null);
    if (!isFinished) {
      setIsRunning(false);
      return;
    }
    // 끝났으면 잠금을 풀지 않는다 — 홈으로 옮겨 가는 동안 다시 눌리지 않게.
    const removedCount = removedIdsRef.current.size;
    addToast(`명단 점검을 끝냈어요.${removedCount > 0 ? ` ${removedCount}명을 탈퇴 처리했어요.` : ''}`);
    if (isOnPageRef.current) router.push(toRoute(`/manage/clubs/${clubId}`));
  }

  return {
    confirming,
    targets,
    isRunning,
    failures,
    finishError,
    /** 아래 버튼 — 회장이 아무도 고르지 않았으면 바로 끝내고, 나머지는 확인 창을 연다. */
    start: (selectedMembers: ClubMember[]) => {
      clearResult();
      if (selectedMembers.length > 0) {
        setTargets(selectedMembers);
        setConfirming('REMOVE');
      } else if (isLeader) {
        void run([]);
      } else {
        setConfirming('FINISH');
      }
    },
    // 닫히는 중인 창에 남은 버튼이 눌릴 수 있다 — 다시 처리하지도, 방금 나온 실패 안내를 지우지도 않는다.
    confirm: () => {
      if (confirming === null) return;
      void run(confirming === 'REMOVE' ? targets : []);
    },
    cancel: () => {
      if (confirming === null) return;
      setConfirming(null);
      clearResult();
    },
  };
}
