'use client';

import Link from 'next/link';
import { Ellipsis } from 'lucide-react';

import type { InterviewRoundDetail } from '@duing/types';

import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { toRoute } from '@/app/_lib/route';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { assignedMembers, remindableCount } from '../_lib/roundProgress';
import { ROUND_CONFIRM_BUTTON_ID } from './RoundStatusBanner';

type Props = {
  detail: InterviewRoundDetail;
  clubId: number;
  recruitmentId: number;
  onRemind: () => void;
  onAutoAssign: () => void;
  onConfirm: () => void;
  onOpenManage: () => void;
  onCopyRoster: () => void;
  /** 확정 직후 화면에서만 넘긴다 — 바에는 이 버튼 하나만 남는다. */
  onShowSchedule?: () => void;
  isReminding: boolean;
};

/** 모바일(768px 미만) 아래 고정 바 — 지금 단계에서 할 일과 라운드 관리(⋯). 취소된 라운드에는 그리지 않는다. */
export function RoundBottomBar({
  detail,
  clubId,
  recruitmentId,
  onRemind,
  onAutoAssign,
  onConfirm,
  onOpenManage,
  onCopyRoster,
  onShowSchedule,
  isReminding,
}: Props) {
  const { status, counts } = detail;
  const isAssigning = status === 'ASSIGNING';
  // 마감 전이고 아직 답하지 않은 사람이 있으면 기다리는 일이 먼저다.
  const remindCount = status === 'COLLECTING' ? remindableCount(detail) : 0;
  const isScheduled = status === 'SCHEDULED';
  const hasNobodyAssigned = assignedMembers(detail).length === 0;
  const hasNothingToConfirm = isAssigning && hasNobodyAssigned;

  return (
    <div
      role="region"
      aria-label="라운드 작업"
      data-bottom-bar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)]"
    >
      {/* 다시 알리기는 누르면 바로 나간다 — 보내기 시작·끝난 직후와, 다른 버튼이던 자리에 막 나타났을 때의 누름을 삼킨다. */}
      {status === 'COLLECTING' && <DoubleTapGuard key={`${remindCount > 0}-${isReminding}`} />}
      {/* 확정 → 일정표 보기 → 명단 복사가 같은 자리에 차례로 온다. */}
      {isScheduled && <DoubleTapGuard key={onShowSchedule ? 'result' : 'schedule'} />}
      {hasNothingToConfirm && (
        <p className="mx-auto max-w-3xl break-keep px-4 pt-3 text-[13px] text-charcoal-2">
          시간이 정해진 사람이 없어 아직 확정할 수 없습니다
        </p>
      )}
      {/* 320px 에서도 버튼 글이 낱말 중간에서 꺾이지 않게 좌우 여백을 줄인다 */}
      <div className="mx-auto flex max-w-3xl gap-2 px-4 py-3 [&>.btn]:whitespace-nowrap [&>.btn]:px-2">
        {!onShowSchedule && (
          <button
            type="button"
            aria-label="라운드 관리"
            aria-haspopup="dialog"
            onClick={onOpenManage}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-md border border-line text-charcoal-2 hover:border-sage focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <Ellipsis size={20} aria-hidden />
          </button>
        )}
        <span role="status" className="sr-only">{isReminding ? '재알림 보내는 중' : null}</span>
        {/* key 로 갈라 둔다 — 같은 요소를 다시 쓰면 누른 포커스가 하는 일이 다른 버튼에 남는다. */}
        {onShowSchedule ? (
          <button key="show-schedule" type="button" onClick={onShowSchedule} className="btn btn-primary min-h-12 flex-1">
            면접 일정표 보기
          </button>
        ) : isScheduled ? (
          <button
            key="copy-roster"
            type="button"
            aria-haspopup="dialog"
            onClick={onCopyRoster}
            disabled={hasNobodyAssigned}
            className="btn btn-primary min-h-12 flex-1"
          >
            명단 복사
          </button>
        ) : status === 'DRAFT' ? (
          <Link
            href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`)}
            className="btn btn-primary min-h-12 flex-1"
          >
            {/* 남은 면접 대상이 없는 초안은 이어 쓸 수 없다. */}
            {counts.totalMemberCount === 0 ? '정리하기' : '이어서 작성'}
          </Link>
        ) : remindCount > 0 ? (
          <button
            type="button"
            // 잠겼다 풀리는 버튼이라 disabled 로 초점을 떨어뜨리지 않는다.
            aria-disabled={isReminding || undefined}
            onClick={() => {
              if (!isReminding) onRemind();
            }}
            className="btn btn-primary min-h-12 flex-1 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            {isReminding && <ButtonSpinner />}
            {remindCount}명에게 다시 알리기
          </button>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onAutoAssign}
            className={isAssigning ? 'btn btn-secondary min-h-12 flex-1' : 'btn btn-primary min-h-12 flex-1'}
          >
            {isAssigning ? '자동배정 다시' : '시간 정하기'}
          </button>
        )}
        {isAssigning && (
          <button
            id={ROUND_CONFIRM_BUTTON_ID}
            type="button"
            aria-haspopup="dialog"
            onClick={onConfirm}
            disabled={hasNothingToConfirm}
            className="btn btn-primary min-h-12 flex-1 disabled:opacity-50"
          >
            확정
          </button>
        )}
      </div>
    </div>
  );
}
