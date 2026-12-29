'use client';

import Link from 'next/link';

import type { InterviewRoundDetail, UnresolvedMembersPayload } from '@duing/types';

import { toRoute } from '@/app/_lib/route';

import { formatDayRange, type ScheduleDay } from '../_lib/roundProgress';
import { ScheduledRoundCard } from './RoundNextInterviewCard';

export type ConfirmedRound = {
  /** 확정 응답이 알린 수 */
  assignedMemberCount: number;
  /** 확정하며 빠진 사람들 — 확정이 거절되며 온 명단 그대로다. 모두 정해졌으면 null. */
  leftOut: UnresolvedMembersPayload | null;
};

type Props = {
  detail: InterviewRoundDetail;
  days: ScheduleDay[];
  clubId: number;
  recruitmentId: number;
  confirmed: ConfirmedRound;
  onCopyNotice: () => void;
};

/** 모바일의 확정 직후 화면 — 몇 명에게 알렸는지와, 못 정한 사람·단체방으로 이어지는 일. */
export function RoundConfirmedResult({ detail, days, clubId, recruitmentId, confirmed, onCopyNotice }: Props) {
  const { assignedMemberCount, leftOut } = confirmed;
  // 거절된 뒤 이어 확정되기 전에 자리를 얻은 사람은 빠지지 않았다 — 지금 상세에서 제외된 사람만 적는다.
  const excludedIds = new Set(
    detail.members.filter((member) => member.status === 'EXCLUDED').map((member) => member.applicationId),
  );
  const leftOutMembers = (leftOut ? [...leftOut.unresponded, ...leftOut.respondedUnassigned] : []).filter((member) =>
    excludedIds.has(member.applicationId),
  );
  const leftOutCount = leftOutMembers.length;
  const shownNames = leftOutMembers.slice(0, 3).map((member) => member.applicantName).join(', ');

  return (
    <>
      <ScheduledRoundCard
        roundTitle={detail.title}
        headline={`${assignedMemberCount}명에게 알렸습니다`}
        note={`${formatDayRange(days)} · ${detail.location || '장소 미정'}`}
        focusesHeadline
      />
      {leftOutCount > 0 && (
        <div className="card break-keep p-4 text-[13px] text-charcoal-2">
          <h2 className="text-[15px] !leading-snug">시간을 못 정한 {leftOutCount}명</h2>
          <p className="mt-1 [overflow-wrap:anywhere]">
            {/* '님'은 늘 '이'를 받는다 — 받침 판별 없이 영문 이름에도 맞다. */}
            {shownNames} {leftOutCount > 3 ? `외 ${leftOutCount - 3}명이` : '님이'} 대기열로 돌아갔습니다.{' '}
            {leftOutCount > 1 ? '이 사람들에게는' : '이 사람에게는'} 알림이 가지 않았습니다.
          </p>
          <Link
            href={toRoute(
              `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new?applicationIds=${leftOutMembers
                .map((member) => member.applicationId)
                .join(',')}`,
            )}
            className="btn btn-secondary mt-3 min-h-12 w-full"
          >
            이 {leftOutCount}명으로 새 라운드 만들기
          </Link>
        </div>
      )}
      <div className="card break-keep p-4 text-[13px] text-charcoal-2">
        <h2 className="text-[15px] !leading-snug">단체방에도 알리기</h2>
        <p className="mt-1">두잉 알림은 앱을 열어야 보입니다.</p>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onCopyNotice}
          className="btn btn-secondary mt-3 min-h-12 w-full"
        >
          안내문 복사
        </button>
      </div>
    </>
  );
}
