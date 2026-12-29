'use client';

import { formatDateTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import {
  ROUND_STATUS_BADGE_CLASS,
  ROUND_STATUS_LABEL,
} from '@/components/interview/interviewRoundStatusLabels';

import { roundCounts } from './RoundCountCards';
import { ROUND_STATUS_BANNER_ID, RoundStatusNotices } from './RoundStatusBanner';

type Props = {
  detail: InterviewRoundDetail;
};

/**
 * 모바일(768px 미만)의 맨 위 카드 — 데스크탑의 상태 배너와 숫자 카드를 한 장으로 합친다. 버튼은 아래 고정 바에 있다.
 * id·이름표·포커스 규칙은 배너와 같다(확정·라운드 취소 뒤 포커스를 받는 자리).
 */
export function RoundSummaryCard({ detail }: Props) {
  const { status, title, availabilityDeadline, location } = detail;
  const meta = [availabilityDeadline && `마감 ${formatDateTimeKst(availabilityDeadline)}`, location].filter(Boolean);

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
      {meta.length > 0 && (
        <p className="mt-0.5 break-keep text-[13px] text-charcoal-3 [overflow-wrap:anywhere]">{meta.join(' · ')}</p>
      )}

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
    </div>
  );
}
