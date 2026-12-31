'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { formatTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailMember } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';

import { scheduleDays } from '../_lib/roundProgress';
import { decidedResultBadge } from './memberStatusLabels';
import { MemberActionsButton, roundMemberRowId } from './RoundMemberTable';
import { RoundPills } from './RoundPills';

type Props = {
  detail: InterviewRoundDetail;
  clubId: number;
  recruitmentId: number;
  /** 고른 날 — 고르지 않았거나 그날 면접이 없어졌으면 첫날을 보인다. */
  dateKey: string | null;
  onDateKeyChange: (dateKey: string) => void;
  onOpenActions: (member: InterviewRoundDetailMember) => void;
};

/** 모바일 시간표 — 하루씩, 시간순으로 누가 오는지. 이름을 누르면 지원서로 간다. */
export function RoundTimetable({ detail, clubId, recruitmentId, dateKey, onDateKeyChange, onOpenActions }: Props) {
  const days = scheduleDays(detail);
  const shownDay = days.find((day) => day.dateKey === dateKey) ?? days[0];

  if (!shownDay) {
    return (
      <p className="rounded-xl bg-white p-4 text-[13px] text-charcoal-2 forced-colors:border">
        아직 시간이 정해진 사람이 없습니다
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {days.length > 1 && (
        <RoundPills
          label="면접 날짜"
          options={days.map((day) => ({ value: day.dateKey, label: `${day.label} ${day.count}` }))}
          value={shownDay.dateKey}
          onChange={onDateKeyChange}
        />
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white forced-colors:border">
        {shownDay.times.map(({ startTime, members }) => (
          <li key={startTime} className="grid grid-cols-[3.625rem_minmax(0,1fr)] px-4 py-1.5">
            <span className="pt-2.5 text-[15px] font-bold tabular-nums text-ink-deep">{formatTimeKst(startTime)}</span>
            <div>
              {members.map((member) => {
                const rowId = roundMemberRowId(member.memberId);
                const resultBadge = decidedResultBadge(member.applicationResult);
                return (
                  // id·이름표·포커스 규칙은 멤버 표의 행과 같다.
                  <div
                    key={member.memberId}
                    id={rowId}
                    role="group"
                    aria-labelledby={`${rowId}-name ${rowId}-student`}
                    tabIndex={-1}
                    className="flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                  >
                    <Link
                      href={toRoute(
                        `/manage/clubs/${clubId}/recruitments/${recruitmentId}/applicants/${member.applicationId}`,
                      )}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md outline-none hover:bg-graysoft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
                    >
                      <span className="min-w-0 flex-1 break-keep text-[13px] text-charcoal-3 [overflow-wrap:anywhere]">
                        <span id={`${rowId}-name`} className="text-[15px] font-semibold text-ink-deep">
                          {member.userName}
                        </span>{' '}
                        <span id={`${rowId}-student`}>{member.studentId}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden className="shrink-0 text-charcoal-3" />
                    </Link>
                    {resultBadge && (
                      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', resultBadge.className)}>
                        {resultBadge.label}
                      </span>
                    )}
                    <MemberActionsButton member={member} roundStatus={detail.status} onOpenActions={onOpenActions} />
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
