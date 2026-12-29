'use client';

import { formatDateTimeKst, formatTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import {
  ROUND_STATUS_BADGE_CLASS,
  ROUND_STATUS_LABEL,
} from '@/components/interview/interviewRoundStatusLabels';

import { assignedMembers, deadlineText, remainingMembers } from '../_lib/roundProgress';
import { roundCounts } from './RoundCountCards';
import { ROUND_STATUS_BANNER_ID, RoundStatusNotices } from './RoundStatusBanner';

type Props = {
  detail: InterviewRoundDetail;
};

type Progress = {
  caption: string | null;
  figures: { value: number; label: string; needsAttention?: boolean }[];
  /** 막대가 채워지는 몫 — 끝난 사람 / 모두(제외된 사람은 뺀다). */
  doneCount: number;
  totalCount: number;
};

function deadlineCaption({ availabilityDeadline, deadlinePassed }: InterviewRoundDetail, now: Date): string | null {
  if (availabilityDeadline === null) return null;
  const { state, daysLeft, dateTime } = deadlineText(availabilityDeadline, now);
  if (deadlinePassed || state === 'passed') return `마감이 지났습니다 · ${dateTime}`;
  return state === 'today' ? `오늘 ${formatTimeKst(availabilityDeadline)} 마감` : `마감까지 ${daysLeft}일 · ${dateTime}`;
}

/** 진행 중인 단계에서 얼마나 왔는지 — 초안과 끝난 라운드는 null(숫자 네 칸을 그린다). */
function roundProgress(detail: InterviewRoundDetail, now: Date): Progress | null {
  if (detail.status === 'ASSIGNING') {
    const assignedCount = assignedMembers(detail).length;
    const remainingCount = remainingMembers(detail).length;
    return {
      caption: '아직 아무에게도 알리지 않았습니다',
      figures: [
        { value: assignedCount, label: '명 시간 정해짐' },
        { value: remainingCount, label: '명 남음', needsAttention: true },
      ],
      doneCount: assignedCount,
      totalCount: assignedCount + remainingCount,
    };
  }
  if (detail.status !== 'COLLECTING') return null;
  const { respondedCount, noAvailableSlotCount, invitedCount } = detail.counts;
  const answeredCount = respondedCount + noAvailableSlotCount;
  return {
    caption: deadlineCaption(detail, now),
    figures: [
      { value: respondedCount, label: '명 답함' },
      ...(noAvailableSlotCount > 0 ? [{ value: noAvailableSlotCount, label: '명 되는 시간 없음' }] : []),
      { value: invitedCount, label: '명 아직', needsAttention: true },
    ],
    doneCount: answeredCount,
    totalCount: answeredCount + invitedCount,
  };
}

/**
 * 모바일(768px 미만)의 맨 위 카드 — 데스크탑의 상태 배너와 숫자 카드를 한 장으로 합친다. 버튼은 아래 고정 바에 있다.
 * id·이름표·포커스 규칙은 배너와 같다(확정·라운드 취소 뒤 포커스를 받는 자리).
 */
export function RoundSummaryCard({ detail }: Props) {
  const { status, title, availabilityDeadline, location } = detail;
  const progress = roundProgress(detail, new Date());
  const meta = progress
    ? progress.caption
    : [availabilityDeadline && `마감 ${formatDateTimeKst(availabilityDeadline)}`, location].filter(Boolean).join(' · ');

  return (
    <div
      id={ROUND_STATUS_BANNER_ID}
      role="group"
      aria-labelledby={`${ROUND_STATUS_BANNER_ID}-status ${ROUND_STATUS_BANNER_ID}-title`}
      tabIndex={-1}
      className="card scroll-mt-16 p-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
    >
      <div className="flex items-start justify-between gap-3">
        <h1
          id={`${ROUND_STATUS_BANNER_ID}-title`}
          className="min-w-0 break-keep text-[20px] font-bold !leading-snug text-ink-deep [overflow-wrap:anywhere]"
        >
          {title}
        </h1>
        <span
          id={`${ROUND_STATUS_BANNER_ID}-status`}
          className={cn(
            'mt-1 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
            ROUND_STATUS_BADGE_CLASS[status],
          )}
        >
          {ROUND_STATUS_LABEL[status]}
        </span>
      </div>
      {meta && <p className="mt-0.5 break-keep text-[13px] text-charcoal-3 [overflow-wrap:anywhere]">{meta}</p>}

      {progress ? <ProgressFigures progress={progress} /> : <CountsAndNotices detail={detail} />}
    </div>
  );
}

function ProgressFigures({ progress: { figures, doneCount, totalCount } }: { progress: Progress }) {
  return (
    <>
      <ul className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[13px] text-charcoal-2">
        {figures.map(({ value, label, needsAttention }) => (
          <li key={label} className={cn('whitespace-nowrap', needsAttention && value > 0 && 'text-coral-deep')}>
            <span
              className={cn(
                'text-[26px] font-bold leading-none tracking-tight tabular-nums',
                needsAttention && value > 0 ? 'text-coral-deep' : 'text-ink-deep',
              )}
            >
              {value}
            </span>
            {label}
          </li>
        ))}
      </ul>
      <div aria-hidden className="mt-2.5 h-2 overflow-hidden rounded-full bg-graysoft forced-colors:border">
        <div
          className="h-full rounded-full bg-ink forced-colors:bg-[CanvasText]"
          style={{ width: `${totalCount === 0 ? 0 : (doneCount / totalCount) * 100}%` }}
        />
      </div>
    </>
  );
}

function CountsAndNotices({ detail }: Props) {
  return (
    <>
      <dl className="mt-3 grid grid-cols-4 rounded-md bg-graysoft py-2.5 text-center">
        {roundCounts(detail).map(({ label, value, needsAttention }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-[13px] text-charcoal-2">{label}</dt>
            <dd
              className={cn(
                'text-lg font-bold tabular-nums',
                needsAttention && value > 0 ? 'text-coral-deep' : 'text-ink-deep',
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <RoundStatusNotices
        detail={detail}
        rescheduleHint="지원자 옆 점 세 개를 누르면 배정된 시간을 바꿀 수 있습니다"
      />
    </>
  );
}
