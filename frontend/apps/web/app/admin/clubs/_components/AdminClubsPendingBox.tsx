'use client';

import Link from 'next/link';

import { daysSinceKst } from '@duing/hooks/datetime';
import type { AdminClubSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { clubCategoryLabel } from '@/app/clubs/[clubId]/_lib/clubCategoryLabel';

import { daysAgoText } from '../../_lib/operatorActivity';
import { STATUS_ACTIONS, needsRegistrationReview, shownRegistration, type StatusAction } from '../_lib/clubStatus';

type Props = {
  /** 앞의 몇 곳만 받는다 — 상자가 검색과 목록을 화면 밖으로 밀어내지 않게. */
  clubs: ReadonlyArray<AdminClubSummary>;
  totalCount: number;
  onActionClick: (club: AdminClubSummary, action: StatusAction) => void;
  onShowAll: () => void;
};

const HEADING_ID = 'admin-clubs-pending-heading';
// 엄지가 닿는 오른쪽에 승인을 둔다(가입 요청 시트와 같은 순서). 표가 쓰는 STATUS_ACTIONS 는 그대로 두고 사본만 뒤집는다.
const REVIEW_ACTIONS = [...STATUS_ACTIONS.PENDING_APPROVAL].reverse();

/** 모바일 동아리 목록 맨 위의 '승인을 기다리는 동아리'. */
export function AdminClubsPendingBox({ clubs, totalCount, onActionClick, onShowAll }: Props) {
  const now = new Date();

  return (
    <section aria-labelledby={HEADING_ID} className="rounded-lg border border-sage bg-paper px-4 pb-4 pt-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={HEADING_ID} className="text-[15px] font-semibold text-ink-deep">
          승인을 기다리는 동아리
        </h2>
        <span className="min-w-[20px] rounded-full bg-coral/15 px-1.5 text-center text-xs font-bold leading-5 tabular-nums text-coral-deep">
          {totalCount}
          <span className="sr-only">곳</span>
        </span>
      </div>
      <ul className="divide-y divide-line/60">
        {clubs.map((club) => {
          const registration = shownRegistration(club);
          return (
            <li key={club.id} className="py-3 last:pb-0">
              <Link
                href={`/admin/clubs/${club.id}`}
                className="-mt-1 block break-keep rounded-md py-1.5 outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ink"
              >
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
                  {club.leaderName ? `회장 ${club.leaderName}` : <span className="text-coral-deep">회장 정보 없음</span>}
                  {club.pendingSince && ` · ${daysAgoText(daysSinceKst(club.pendingSince, now))}부터 대기`}
                </span>
              </Link>
              <div className="mt-1.5 flex gap-2">
                {needsRegistrationReview(club) ? (
                  <Link
                    href={`/admin/clubs/${club.id}`}
                    aria-label={`${club.name} 신청서 보기`}
                    className="btn btn-primary min-h-12 flex-1 py-0"
                  >
                    신청서 보기
                  </Link>
                ) : (
                  REVIEW_ACTIONS.map((action) => (
                    <button
                      key={action.nextStatus}
                      type="button"
                      aria-label={`${club.name} ${action.label}`}
                      onClick={() => onActionClick(club, action)}
                      className={cn(
                        'btn min-h-12 py-0',
                        action.tone === 'danger'
                          ? 'btn-danger-quiet flex-1 border border-danger/30'
                          : 'btn-primary flex-[1.4]',
                      )}
                    >
                      {action.label}
                    </button>
                  ))
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {totalCount > clubs.length && (
        <button type="button" onClick={onShowAll} className="btn btn-ghost mt-3 min-h-11 w-full py-0">
          승인 대기 {totalCount}곳 모두 보기
        </button>
      )}
    </section>
  );
}
