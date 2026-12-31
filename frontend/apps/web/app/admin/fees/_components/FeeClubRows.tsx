'use client';

import { ChevronRight } from 'lucide-react';

import { formatDateKst } from '@duing/hooks/datetime';
import type { AdminFeeClubSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';

import { formatFeeAmount } from '../_lib/feeAuditLabels';

type Props = {
  items: AdminFeeClubSummary[];
  onOpenDetail: (club: AdminFeeClubSummary) => void;
};

/**
 * 모바일(768px 미만) 동아리별 회비 — 줄 어디를 눌러도 상세로 간다. 표의 아홉 값을 모두 줄에 적는다:
 * 상세는 열 때마다 열람 이력이 남아, 숫자 하나 보려고 열게 만들 수 없다.
 */
export function FeeClubRows({ items, onOpenDetail }: Props) {
  return (
    <ul>
      {items.map((club) => (
        <li key={club.clubId} className="border-t border-line first:border-t-0">
          <button
            type="button"
            onClick={() => onOpenDetail(club)}
            className="flex w-full items-center gap-2 break-keep py-3 pl-4 pr-3 text-left tabular-nums [overflow-wrap:anywhere] hover:bg-graysoft/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[15px] font-semibold leading-snug text-ink-deep">
                  {club.clubName}
                  {/* 알려진 비활성 상태에만 배지를 단다(표와 같다). */}
                  {club.clubStatus === 'INACTIVE' && (
                    <>
                      {' '}
                      <span className="pill-outline inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold">
                        비활성
                      </span>
                    </>
                  )}
                </span>{' '}
                {club.feeUsing ? (
                  <span
                    className={cn(
                      'shrink-0 text-[15px] font-bold leading-snug',
                      club.outstanding > 0 ? 'text-coral-deep' : 'text-ink-deep',
                    )}
                  >
                    <span className="sr-only">미수금 </span>
                    {formatFeeAmount(club.outstanding)}원
                  </span>
                ) : (
                  // 회비를 쓰지 않는 동아리는 0 이 아니라 "해당 없음"이다 — 숫자를 적지 않는다(표와 같다).
                  <span className="shrink-0 text-[13px] text-charcoal-2">회비 미사용</span>
                )}
              </span>{' '}
              <span className="mt-0.5 block text-[13px] text-charcoal-2">
                {club.feeUsing
                  ? `청구 ${club.billCount}건 · 미납 ${club.unpaidMemberCount}명 · ${
                      club.lastPaidAt === null ? '납부 없음' : `최근 납부 ${formatDateKst(club.lastPaidAt)}`
                    }`
                  : `회원 ${club.memberCount}명`}
              </span>
              {(club.totalOutstandingAllTime ?? 0) > club.outstanding && (
                <>
                  {' '}
                  <span className="mt-0.5 block text-[13px] text-charcoal-2">
                    전체 기간 미수금{' '}
                    <b className="font-semibold text-ink-deep">{formatFeeAmount(club.totalOutstandingAllTime ?? 0)}원</b>
                  </span>
                </>
              )}
              {club.feeUsing && (
                <>
                  {' '}
                  <span className="mt-0.5 block text-xs text-charcoal-3">
                    회원 {club.memberCount}명 · 정책 {club.activePolicyCount}개 · 청구 {formatFeeAmount(club.totalBilled)}원
                    · 수납 {formatFeeAmount(club.totalPaid)}원
                  </span>
                </>
              )}
            </span>
            <ChevronRight size={18} aria-hidden className="shrink-0 text-charcoal-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}
