'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@duing/api';
import type { ClubMember, RosterCheckStatus } from '@duing/types';
import {
  clubQueryKeys,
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

export type RemovalFailure = {
  member: ClubMember;
  message: string;
  /** 응답을 받지 못했고 명단도 다시 받지 못했다 — 이미 탈퇴됐을 수 있어 못 했다고 말하지 않는다. */
  isResultUnknown: boolean;
};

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
  const queryClient = useQueryClient();
  const { refetch: refetchManagedClubs } = useManagedClubsQuery();
  const { refetch: refetchMembers } = useClubMembersQuery(clubId);
  const { mutateAsync: removeMember } = useRemoveMemberMutation(clubId);
  const { mutateAsync: recordRosterCheck } = useRecordRosterCheckMutation(clubId);

  const [confirming, setConfirming] = useState<'REMOVE' | 'FINISH' | null>(null);
  // 창을 열 때 고정한다 — 한 명씩 처리될 때마다 명단이 다시 와서 줄어도 창에 보인 사람과 처리하는 사람이 같다.
  const [targets, setTargets] = useState<ClubMember[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [failures, setFailures] = useState<RemovalFailure[]>([]);
  const [finishError, setFinishError] = useState<string | null>(null);
  // 이 화면에서 처리한 사람 전부 — 결과 문구의 인원이고, 명단을 다시 받지 못했을 때 명단에서 뺄 사람이다.
  const removedIdsRef = useRef(new Set<number>());
  // 끝냄이 기록됐다 — 연결이 끊겨 홈으로 못 갔을 때 다시 기록하지 않는다.
  const isRecordedRef = useRef(false);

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

  /** 화면을 떠났으면 화면 안내를 볼 수 없다 — 이미 처리한 사람이 있을 때만 토스트로 남긴다. */
  function notifyUnfinishedIfLeft() {
    const removedCount = removedIdsRef.current.size;
    if (isOnPageRef.current || removedCount === 0) return;
    addToast(`명단 점검을 끝내지 못했어요. ${removedCount}명은 탈퇴 처리됐어요.`, { variant: 'error' });
  }

  /** 403 뒤 — 회장 권한이 없어졌으면 알리고 참. 운영 동아리 목록을 다시 받지 못했으면 권한이 없어졌다고 하지 않는다. */
  async function stopIfNoLongerLeader(): Promise<boolean> {
    const { data: managedClubs, isSuccess } = await refetchManagedClubs();
    if (!isLeader || !isSuccess) return false;
    if (managedClubs.some((club) => club.clubId === clubId && club.myRole === 'LEADER')) return false;

    onSelectionChange(new Set());
    const removedCount = removedIdsRef.current.size;
    // 운영진이 아니게 됐으면 화면이 권한 안내로 바뀐다 — 화면 안 문구 대신 토스트로 남긴다.
    addToast(`회장 권한이 없어져 탈퇴 처리를 멈췄어요.${removedCount > 0 ? ` ${removedCount}명은 처리됐어요.` : ''}`, {
      variant: 'error',
    });
    return true;
  }

  /** 모두 처리됐으면 참. */
  async function removeMembers(membersToRemove: ClubMember[]): Promise<boolean> {
    let refusal: ApiError | undefined;
    const unansweredIds = new Set<number>();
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
          // 4xx 만 처리되지 않은 것이 확실하다. 연결 끊김·타임아웃(status 0)과 5xx 는 처리된 뒤일 수 있다.
          const isRefused = removeError instanceof ApiError && removeError.status >= 400 && removeError.status < 500;
          if (!isRefused) unansweredIds.add(memberId);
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
    if (!isSuccess) {
      // 옛 명단이 남으면 처리된 사람이 아직 부원으로 보인다 — 직접 빼고, 다른 화면에서는 다시 받게 둔다.
      const membersKey = clubQueryKeys.members(clubId);
      queryClient.setQueryData<ClubMember[]>(membersKey, (cached) =>
        cached?.filter(({ memberId }) => !removedIdsRef.current.has(memberId)),
      );
      void queryClient.invalidateQueries({ queryKey: membersKey, refetchType: 'none' });
    }

    if (refusal && (await stopIfNoLongerLeader())) return false;
    onSelectionChange(remainingIds);
    setFailures(
      membersToRemove.flatMap((member) => {
        const failure = remaining.find(({ id }) => id === member.memberId);
        if (!failure) return [];
        return [{ member, message: failure.message, isResultUnknown: !isSuccess && unansweredIds.has(failure.id) }];
      }),
    );
    if (remaining.length === 0) return true;
    notifyUnfinishedIfLeft();
    return false;
  }

  /** 끝냄이 기록됐으면 참. */
  async function recordDone({ semesterYear, semesterTerm }: OpenRosterCheck): Promise<boolean> {
    try {
      await recordRosterCheck({ semesterYear, semesterTerm, result: 'DONE' });
      return true;
    } catch (recordError) {
      const refusal = recordError instanceof ApiError ? recordError : undefined;
      // 점검 기간이 막 끝났다 — 더 할 일이 없으니 끝난 것으로 본다. 잠금 충돌 같은 다른 409 는 기록 실패다.
      if (refusal?.code === 'ROSTER_CHECK_CLOSED') return true;
      if (refusal?.status === 403 && (await stopIfNoLongerLeader())) return false;
      const removedCount = removedIdsRef.current.size;
      const reason = recordError instanceof Error ? recordError.message : '';
      setFinishError(
        `${removedCount > 0 ? `${removedCount}명은 탈퇴 처리됐어요. ` : ''}점검을 끝내지 못했어요. ${reason}`.trim(),
      );
      notifyUnfinishedIfLeft();
      return false;
    }
  }

  function goHome() {
    // 이동하는 동안 다시 눌리지 않게 잠가 둔다. 오프라인이면 이동이 막히고 이유가 토스트로 뜨니(useGuardedRouter) 푼다.
    setIsRunning(navigator.onLine);
    router.push(toRoute(`/manage/clubs/${clubId}`));
  }

  async function run(membersToRemove: ClubMember[]) {
    if (openCheck === null) return;
    setIsRunning(true);
    clearResult();
    const isFinished =
      (membersToRemove.length === 0 || (await removeMembers(membersToRemove))) &&
      (isRecordedRef.current || (await recordDone(openCheck)));

    // 임원의 확인 창은 실패해도 열어 두고 이유를 창 안에 보인다.
    if (isFinished || membersToRemove.length > 0) setConfirming(null);
    if (!isFinished) {
      setIsRunning(false);
      return;
    }
    isRecordedRef.current = true;
    const removedCount = removedIdsRef.current.size;
    addToast(`명단 점검을 끝냈어요.${removedCount > 0 ? ` ${removedCount}명을 탈퇴 처리했어요.` : ''}`);
    if (isOnPageRef.current) goHome();
  }

  return {
    confirming,
    targets,
    isRunning,
    failures,
    finishError,
    /** 아래 버튼 — 회장이 아무도 고르지 않았으면 바로 끝내고, 나머지는 확인 창을 연다. */
    start: (selectedMembers: ClubMember[]) => {
      if (isRunning) return;
      clearResult();
      if (selectedMembers.length > 0) {
        setTargets(selectedMembers);
        setConfirming('REMOVE');
      } else if (isRecordedRef.current) {
        goHome();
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
