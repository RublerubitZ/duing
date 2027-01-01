'use client';

import type { InterviewRoundDetail } from '@duing/types';

import { assignedMembers } from '../_lib/roundProgress';

// 카운트 카드 — 응답 완료·응답 대기/미응답(마감 기준 라벨 전환)·가능없음·배정됨.

/** 아직 응답하지 않은 인원 — 마감 전에는 초대 중인 사람, 마감 뒤에는 미응답으로 센다. */
export function pendingResponseCount({ counts, deadlinePassed }: InterviewRoundDetail): number {
  return deadlinePassed ? counts.unrespondedCount : counts.invitedCount;
}

/** 숫자 넷 — needsAttention 은 0 이 아니면 운영진이 챙겨야 할 수다(모바일 요약 카드가 색으로 드러낸다). */
export function roundCounts(detail: InterviewRoundDetail) {
  const { status, counts, deadlinePassed } = detail;
  return [
    { label: '응답 완료', value: counts.respondedCount, needsAttention: false },
    { label: deadlinePassed ? '미응답' : '응답 대기', value: pendingResponseCount(detail), needsAttention: true },
    { label: '가능없음', value: counts.noAvailableSlotCount, needsAttention: true },
    {
      label: '배정됨',
      // 서버의 수는 확정한 뒤에야 오른다 — 배정 검토 중에는 자리를 가진 사람을 직접 센다.
      value: status === 'ASSIGNING' ? assignedMembers(detail).length : counts.assignedCount,
      needsAttention: false,
    },
  ];
}

export function RoundCountCards({ detail }: { detail: InterviewRoundDetail }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {roundCounts(detail).map(({ label, value }) => (
        <div
          key={label}
          className="rounded-xl bg-white px-4 py-3 text-center forced-colors:border"
        >
          <p className="text-xs text-charcoal-3">{label}</p>
          <p className="text-2xl font-bold text-ink-deep">{value}</p>
        </div>
      ))}
    </div>
  );
}
