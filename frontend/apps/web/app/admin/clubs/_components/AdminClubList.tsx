'use client';

import Link from 'next/link';
import { Ellipsis } from 'lucide-react';

import type { AdminClubSignal, AdminClubSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { clubCategoryLabel } from '@/app/clubs/[clubId]/_lib/clubCategoryLabel';

import { STATUS_BADGE_CLASS, STATUS_LABEL, shownRegistration } from '../_lib/clubStatus';
import { pendingCleanupCounts, pendingCleanupRowText } from '../_lib/pendingCleanup';
import { SignalWatchPoints } from './AdminClubsTable';

type Props = {
  clubs: ReadonlyArray<AdminClubSummary>;
  /** 신호 화면이면 그 신호 — 상태 배지와 관리 버튼을 빼고 살펴볼 점을 붙인다(표와 같은 규칙). */
  signal?: AdminClubSignal;
  onManage: (club: AdminClubSummary) => void;
};

/** 모바일(768px 미만) 동아리 목록. 분류·회장 학번·최근 변경과 할 일은 관리 시트에서 본다. */
export function AdminClubList({ clubs, signal, onManage }: Props) {
  if (clubs.length === 0) {
    return (
      <p className="rounded-lg bg-paper py-10 text-center text-sm text-charcoal-3 forced-colors:border">
        조건에 맞는 동아리가 없습니다.
      </p>
    );
  }

  const isSignalView = signal !== undefined;
  const now = new Date();

  return (
    <ul className="card divide-y divide-line/60">
      {clubs.map((club) => {
        const registration = shownRegistration(club);
        const cleanupCounts = pendingCleanupCounts(club);
        const marks = [club.centralClub && '중앙', club.facilitySecuredTimeTarget && '확보'].filter(Boolean).join('·');
        return (
          <li key={club.id} className="py-1 pl-4 pr-1.5">
            <div className="flex items-center gap-1">
              <Link
                href={`/admin/clubs/${club.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                <span
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sage-mist text-[13px] font-semibold text-ink"
                >
                  {Array.from(club.name)[0]}
                </span>
                <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
                  <span className="block text-[15px] font-semibold leading-snug text-ink-deep">
                    {club.name}
                    {registration && (
                      <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-sky/10 px-1.5 py-0.5 align-middle text-[11px] font-semibold leading-none text-sky-deep">
                        학생 신청
                      </span>
                    )}
                  </span>{' '}
                  <span className="mt-0.5 block text-[13px] text-charcoal-2">
                    {clubCategoryLabel(club.category)}
                    {registration && ` · 신청 시 ${registration.memberCount}명`}
                    {' · '}
                    {club.leaderName ? (
                      `${club.leaderName}${isSignalView && club.leaderStudentId ? `(${club.leaderStudentId})` : ''}`
                    ) : (
                      // 신호 화면은 어느 줄에도 경고색을 쓰지 않는다(표와 같다).
                      <span className={cn(!isSignalView && 'text-coral-deep')}>회장 정보 없음</span>
                    )}
                    {marks && ` · ${marks}`}
                  </span>
                </span>
              </Link>
              {!isSignalView && (
                <>
                  <span
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                      STATUS_BADGE_CLASS[club.status],
                    )}
                  >
                    {STATUS_LABEL[club.status]}
                  </span>
                  <button
                    type="button"
                    aria-label={`${club.name} 관리`}
                    aria-haspopup="dialog"
                    onClick={() => onManage(club)}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    <Ellipsis size={20} aria-hidden />
                  </button>
                </>
              )}
            </div>
            {/* 링크 밖에 둔다 — 살펴볼 점에는 모집으로 가는 링크가 따로 있다. 왼쪽 여백 = 머리글자 원 36px + 간격 12px. */}
            {!isSignalView && cleanupCounts && (
              <p className="break-keep pb-2 pl-12 pr-2.5 text-xs text-charcoal-2">{pendingCleanupRowText(cleanupCounts)}</p>
            )}
            {club.status === 'REJECTED' && club.rejectionReason && (
              <p className="mb-2 line-clamp-2 break-keep pl-12 pr-2.5 text-xs text-coral-deep [overflow-wrap:anywhere]">
                <span className="font-semibold">거절 사유: </span>
                {club.rejectionReason}
              </p>
            )}
            {signal && club.signalDetail && (
              // 지원 결과 미확정은 첫 줄이 모집 링크라 누르는 높이만큼 위 여백을 이미 갖고 있다 — 그만큼 당긴다.
              <div className={cn('pb-2 pl-12 pr-2.5', signal === 'RESULT_WAITING' && '-mt-3')}>
                <SignalWatchPoints clubName={club.name} signal={signal} signalDetail={club.signalDetail} now={now} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
