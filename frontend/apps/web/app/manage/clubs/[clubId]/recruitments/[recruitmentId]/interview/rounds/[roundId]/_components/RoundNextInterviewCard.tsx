'use client';

import { formatTimeKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailSlot } from '@duing/types';

import { ROUND_STATUS_LABEL } from '@/components/interview/interviewRoundStatusLabels';

import { assignedMembers, scheduleDays, type ScheduleDay } from '../_lib/roundProgress';
import { ROUND_STATUS_BANNER_ID } from './RoundStatusBanner';

const INTERVIEW_DATE_FORMATTER = kstDateTimeFormatter({ month: 'long', day: 'numeric', weekday: 'long' });

/** 아직 끝나지 않은 첫 면접(진행 중 포함). 시작이 같아도 끝이 다를 수 있어 시간표의 묶음이 아니라 슬롯으로 본다. */
function nextInterviewSlot(detail: InterviewRoundDetail, now: Date): InterviewRoundDetailSlot | undefined {
  const assignedSlotIds = new Set(assignedMembers(detail).map((member) => member.assignedSlotId));
  return detail.slots
    .filter((slot) => assignedSlotIds.has(slot.slotId) && parseKstInstant(slot.endTime) > now)
    .sort((left, right) => left.startTime.localeCompare(right.startTime))[0];
}

/** 일정표가 보일 날 — 고른 날, 고르지 않았으면 다음 면접이 있는 날, 모두 끝났으면 마지막 날. 아무도 없으면 undefined. */
export function shownScheduleDay(detail: InterviewRoundDetail, chosenDateKey: string | null, now: Date): ScheduleDay | undefined {
  const days = scheduleDays(detail);
  const nextDateKey = nextInterviewSlot(detail, now)?.startTime.slice(0, 10);
  return (
    days.find((day) => day.dateKey === chosenDateKey) ?? days.find((day) => day.dateKey === nextDateKey) ?? days.at(-1)
  );
}

/** 모바일 확정 라운드의 맨 위 카드 — 다음 면접이 언제 어디서인지. */
export function RoundNextInterviewCard({ detail }: { detail: InterviewRoundDetail }) {
  const confirmedCount = assignedMembers(detail).length;
  const nextSlot = nextInterviewSlot(detail, new Date());
  const place = `${detail.location || '장소 미정'} · ${confirmedCount}명 확정`;

  if (nextSlot) {
    const date = INTERVIEW_DATE_FORMATTER.format(parseKstInstant(nextSlot.startTime));
    return (
      <ScheduledRoundCard
        roundTitle={detail.title}
        caption="다음 면접"
        headline={`${date} ${formatTimeKst(nextSlot.startTime)}`}
        note={place}
      />
    );
  }
  return (
    <ScheduledRoundCard
      roundTitle={detail.title}
      headline={confirmedCount > 0 ? '면접이 모두 끝났습니다' : '시간이 정해진 사람이 없습니다'}
      note={place}
    />
  );
}

type ScheduledRoundCardProps = {
  roundTitle: string;
  /** 큰 글 위의 한 줄 — 없으면 '{라운드 이름} 확정'. */
  caption?: string;
  headline: string;
  note: string;
};

/** 확정된 라운드의 짙은 카드 — id·이름표·포커스 규칙은 상태 배너와 같다(확정한 뒤 포커스를 받는 자리). */
export function ScheduledRoundCard({ roundTitle, caption, headline, note }: ScheduledRoundCardProps) {
  return (
    <div
      id={ROUND_STATUS_BANNER_ID}
      role="group"
      aria-labelledby={`${ROUND_STATUS_BANNER_ID}-status ${ROUND_STATUS_BANNER_ID}-title`}
      aria-describedby={`${ROUND_STATUS_BANNER_ID}-headline`}
      tabIndex={-1}
      className="relative scroll-mt-16 break-keep rounded-lg bg-ink p-4 text-[13px] text-sage-mist [overflow-wrap:anywhere] forced-colors:border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <div className={caption ? 'sr-only' : 'text-sage-soft'}>
        <h1 id={`${ROUND_STATUS_BANNER_ID}-title`} className="inline !font-normal !leading-normal !tracking-normal !text-inherit">
          {roundTitle}
        </h1>{' '}
        <span id={`${ROUND_STATUS_BANNER_ID}-status`}>{ROUND_STATUS_LABEL.SCHEDULED}</span>
      </div>
      {caption && <p className="text-sage-soft">{caption}</p>}
      <p id={`${ROUND_STATUS_BANNER_ID}-headline`} className="text-[21px] font-bold leading-snug tracking-tight text-paper">
        {headline}
      </p>
      <p className="mt-0.5">{note}</p>
    </div>
  );
}
