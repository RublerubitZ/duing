'use client';

import { formatTimeKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { ROUND_STATUS_LABEL } from '@/components/interview/interviewRoundStatusLabels';

import { assignedMembers } from '../_lib/roundProgress';
import { attendingMembers, nextInterviewSlot } from '../_lib/roundSchedule';
import { ROUND_STATUS_BANNER_ID } from './RoundStatusBanner';

const INTERVIEW_DATE_FORMATTER = kstDateTimeFormatter({ month: 'long', day: 'numeric', weekday: 'long' });

/** 모바일 확정 라운드의 맨 위 카드 — 다음 면접이 언제 어디서인지. */
export function RoundNextInterviewCard({ detail, now }: { detail: InterviewRoundDetail; now: Date }) {
  const nextSlot = nextInterviewSlot(detail, now);
  const place = `${detail.location || '장소 미정'} · ${attendingMembers(detail).length}명 확정`;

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
      headline={assignedMembers(detail).length > 0 ? '면접이 모두 끝났습니다' : '시간이 정해진 사람이 없습니다'}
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
  /** 카드 대신 큰 글이 포커스를 받는다 — 확정 직후에는 토스트가 없어 알린 수를 낭독기가 바로 읽어야 한다. */
  focusesHeadline?: boolean;
};

/** 확정된 라운드의 짙은 카드 — id·이름표·포커스 규칙은 상태 배너와 같다(확정한 뒤 포커스를 받는 자리). */
export function ScheduledRoundCard({ roundTitle, caption, headline, note, focusesHeadline = false }: ScheduledRoundCardProps) {
  const headlineId = focusesHeadline ? ROUND_STATUS_BANNER_ID : `${ROUND_STATUS_BANNER_ID}-headline`;
  return (
    <div
      id={focusesHeadline ? undefined : ROUND_STATUS_BANNER_ID}
      role="group"
      aria-labelledby={`${ROUND_STATUS_BANNER_ID}-status ${ROUND_STATUS_BANNER_ID}-title`}
      aria-describedby={headlineId}
      tabIndex={focusesHeadline ? undefined : -1}
      className="relative scroll-mt-16 break-keep rounded-lg bg-ink p-4 text-[13px] text-sage-mist [overflow-wrap:anywhere] forced-colors:border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <div className={caption ? 'sr-only' : 'text-sage-soft'}>
        <h1 id={`${ROUND_STATUS_BANNER_ID}-title`} className="inline !font-normal !leading-normal !tracking-normal !text-inherit">
          {roundTitle}
        </h1>{' '}
        <span id={`${ROUND_STATUS_BANNER_ID}-status`}>{ROUND_STATUS_LABEL.SCHEDULED}</span>
      </div>
      {caption && <p className="text-sage-soft">{caption}</p>}
      <h2
        id={headlineId}
        tabIndex={focusesHeadline ? -1 : undefined}
        className="scroll-mt-28 text-[21px] !leading-snug !tracking-tight !text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
      >
        {headline}
      </h2>
      <p className="mt-0.5">{note}</p>
    </div>
  );
}
