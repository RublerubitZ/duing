'use client';

import { useCreateAdminAssemblyPostMutation } from '@duing/hooks';
import type { AdminAssembly } from '@duing/types';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import {
  formatAssemblyDateTime,
  formatCount,
  QUORUM_REACHED_NOTICE_TITLE,
} from '@/app/assembly/_lib/assemblyView';
import { findQuorumReached } from '../_lib/assemblyForms';

/** 정족수를 처음 채운 기록이 있고 아직 공지하지 않았을 때만 — 누르면 충족 시각이 공지와 맨 위 화면에 나온다. */
export function QuorumReachedNotice({ assembly }: { assembly: AdminAssembly }) {
  const createMutation = useCreateAdminAssemblyPostMutation();
  const { addToast } = useToast();
  const reached = findQuorumReached(assembly.quorumHistory);
  const isAnnounced = assembly.notices.some(({ title }) => title === QUORUM_REACHED_NOTICE_TITLE);
  if (reached === null || reached.target === null || isAnnounced) return null;

  const reachedAt = formatAssemblyDateTime(reached.changedAt);
  const body = `${reachedAt}에 ${formatCount(reached.current)}명이 모여 개회 정족수 ${formatCount(reached.target)}명을 채웠습니다.`;

  const announce = () =>
    createMutation.mutate(
      { type: 'NOTICE', title: QUORUM_REACHED_NOTICE_TITLE, body, visible: true },
      {
        onSuccess: () => addToast('정족수 충족 시각을 공지했어요.'),
        onError: (error) =>
          addToast(extractErrorMessage(error) ?? '공지하지 못했어요. 다시 시도해주세요.', {
            variant: 'error',
          }),
      },
    );

  return (
    <div className="mt-5 rounded-md bg-sage-mist p-4">
      <p className="break-keep text-[14px] text-ink-deep">{body}</p>
      <button
        type="button"
        onClick={announce}
        disabled={createMutation.isPending}
        className="btn btn-primary mt-3 min-h-11"
      >
        충족 시각 공지하기
      </button>
      <p className="mt-2 break-keep text-[13px] text-charcoal-2">
        시각은 인원을 저장한 때입니다. 실제와 다르면 누르지 말고, ‘공지·FAQ’에서 제목을 ‘
        {QUORUM_REACHED_NOTICE_TITLE}’, 본문을 ‘20:05에 …’처럼 적어 직접 올려 주세요.
      </p>
    </div>
  );
}
