'use client';

import Link from 'next/link';
import { Ellipsis } from 'lucide-react';

import type { InterviewRoundStatus } from '@duing/types';

import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { toRoute } from '@/app/_lib/route';
import { ButtonSpinner } from '@/components/loading/Spinner';

type Props = {
  status: InterviewRoundStatus;
  clubId: number;
  recruitmentId: number;
  /** 남은 면접 대상이 없는 초안은 이어 쓸 수 없다 — 버튼 이름이 정리하기로 바뀐다. */
  hasNoMembers: boolean;
  onAutoAssign: () => void;
  onConfirm: () => void;
  onOpenManage: () => void;
  confirmPending: boolean;
  remindPending: boolean;
};

/** 모바일(768px 미만) 아래 고정 바 — 지금 단계에서 할 일과 라운드 관리(⋯). 끝난 라운드에는 그리지 않는다. */
export function RoundBottomBar({
  status,
  clubId,
  recruitmentId,
  hasNoMembers,
  onAutoAssign,
  onConfirm,
  onOpenManage,
  confirmPending,
  remindPending,
}: Props) {
  const isAssigning = status === 'ASSIGNING';

  return (
    <div
      role="region"
      aria-label="라운드 작업"
      data-bottom-bar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]"
    >
      {/* 다른 운영진이 단계를 바꾸면 [자동배정 실행]을 누르려던 자리에 [확정]이 온다 — 확정은 바로 알림이 나가고 되돌릴 수 없어, 단계가 바뀐 직후의 누름은 삼킨다. */}
      <DoubleTapGuard key={status} />
      {/* 320px 에서도 버튼 글이 낱말 중간에서 꺾이지 않게 좌우 여백을 줄인다 */}
      <div className="mx-auto flex max-w-3xl gap-2 px-4 py-3 [&>.btn]:whitespace-nowrap [&>.btn]:px-2">
        <button
          type="button"
          aria-label="라운드 관리"
          aria-haspopup="dialog"
          onClick={onOpenManage}
          // 확정 요청 중에 시트를 열면 거절 응답의 창이 그 위에 갑자기 뜬다(자동배정 확인 창도 같다).
          disabled={confirmPending}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-md border border-line text-charcoal-2 hover:border-sage disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {remindPending ? <ButtonSpinner /> : <Ellipsis size={20} aria-hidden />}
        </button>
        <span role="status" className="sr-only">{remindPending ? '재알림 보내는 중' : null}</span>
        {status === 'DRAFT' ? (
          <Link
            href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`)}
            className="btn btn-primary min-h-12 flex-1"
          >
            {hasNoMembers ? '정리하기' : '이어서 작성'}
          </Link>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onAutoAssign}
            disabled={confirmPending}
            className={isAssigning ? 'btn btn-secondary min-h-12 flex-1' : 'btn btn-primary min-h-12 flex-1'}
          >
            자동배정 실행
          </button>
        )}
        {isAssigning && (
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmPending}
            className="btn btn-primary min-h-12 flex-1 disabled:opacity-50"
          >
            {confirmPending && <ButtonSpinner />}확정
          </button>
        )}
      </div>
    </div>
  );
}
