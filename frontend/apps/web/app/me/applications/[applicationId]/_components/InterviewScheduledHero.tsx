import Link from 'next/link';

import { CalendarPlus } from 'lucide-react';

import { daysUntilKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks/datetime';
import type { ApplicantInterviewScheduled } from '@duing/types';

import { downloadTextFile } from '@/app/_lib/downloadFile';
import { toRoute } from '@/app/_lib/route';
import { uniformSlotMinutes } from '@/components/interview/_utils/localDateTime';

import { buildInterviewIcs } from '../../_lib/interviewCalendar';

type Props = {
  applicationId: number;
  clubId: number;
  clubName: string;
  interview: ApplicantInterviewScheduled;
};

const DATE_FORMATTER = kstDateTimeFormatter({ month: 'long', day: 'numeric', weekday: 'long' });
const TIME_FORMATTER = kstDateTimeFormatter({ hour: 'numeric', minute: '2-digit', hour12: true });

/** 확정된 면접 — 모바일 지원 상세 맨 위. 언제·어디서·며칠 남았는지와 못 갈 때 할 일을 먼저 보인다. */
export function InterviewScheduledHero({ applicationId, clubId, clubName, interview }: Props) {
  const { startTime, endTime, location } = interview;
  const now = new Date();
  const start = parseKstInstant(startTime);
  const daysLeft = daysUntilKst(startTime, now);
  const isOver = now >= parseKstInstant(endTime);

  return (
    <section aria-labelledby="interview-scheduled-title" className="mb-4 space-y-2.5">
      <div className="rounded-lg border border-line p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="pill">일정 확정</span>
          {!isOver && (
            <span className="text-[13px] font-semibold text-ink">{daysLeft > 0 ? `${daysLeft}일 남음` : '오늘'}</span>
          )}
        </div>
        <h3 id="interview-scheduled-title" className="mt-3 text-[26px] font-bold leading-snug tracking-tight text-ink-deep">
          {DATE_FORMATTER.format(start)} <br />
          {TIME_FORMATTER.format(start)}
        </h3>
        <p className="mt-1 text-sm text-charcoal-2 [overflow-wrap:anywhere]">
          {uniformSlotMinutes([interview])}분 · {location || '장소 미정'}
        </p>
      </div>

      {!isOver && (
        <>
          <button
            type="button"
            className="btn btn-secondary w-full"
            onClick={() =>
              downloadTextFile(
                '면접-일정.ics',
                buildInterviewIcs({ applicationId, clubName, startTime, endTime, location, now: new Date() }),
                'text/calendar;charset=utf-8',
              )
            }
          >
            <CalendarPlus size={18} aria-hidden />내 캘린더에 넣기
          </button>
          {/KAKAOTALK/i.test(navigator.userAgent) && (
            <p className="text-[13px] text-charcoal-2 break-keep">카카오톡에서 열었다면 사파리나 크롬에서 눌러 주세요</p>
          )}

          <div className="rounded-lg border border-line p-4">
            <p className="text-[15px] font-bold text-ink-deep">못 가게 됐나요?</p>
            <p className="mt-1 text-sm text-charcoal-2 break-keep">빨리 알릴수록 다른 시간으로 바꾸기 쉽습니다.</p>
            <Link href={toRoute(`/clubs/${clubId}`)} className="btn btn-secondary mt-3 w-full">
              동아리 연락처 보기
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
