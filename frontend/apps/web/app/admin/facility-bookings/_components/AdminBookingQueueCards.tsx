'use client';

import type { AdminFacilityBookingSummary } from '@duing/types';
import { BookingStatusBadge } from '@/app/_components/BookingStatusBadge';
import { bookingDateWithYearLabel, bookingTimeLabel } from '@/app/_lib/bookingDisplay';
import { cn } from '@/app/_lib/cn';
import { BookingRequestTime } from './AdminBookingQueueTable';

type Props = {
  rows: AdminFacilityBookingSummary[];
  onSelect: (bookingId: number) => void;
};

/** 모바일(768px 미만) 승인 큐 — 언제 쓰는지를 가장 크게 보이고, 카드 어디를 눌러도 검토로 들어간다. */
export function AdminBookingQueueCards({ rows, onSelect }: Props) {
  const now = new Date();
  return (
    <ul className="mt-3 grid gap-2.5">
      {rows.map((row) => (
        <li key={row.bookingId} className="relative overflow-hidden rounded-lg bg-paper forced-colors:border">
          <div className={cn('grid gap-1.5 p-4', row.status === 'CONFLICT' && 'bg-coral/10')}>
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 break-words text-[15px] font-bold text-ink-deep">
                {row.clubName}{' '}
                <span className="tabular-nums text-[13px] font-semibold text-charcoal-3">#{row.bookingId}</span>
              </p>
              <div className="shrink-0">
                <BookingStatusBadge status={row.status} />
              </div>
            </div>
            <p className="tabular-nums text-[17px] font-bold text-ink-deep">
              {bookingDateWithYearLabel(row.date)} {bookingTimeLabel(row.startTime, row.endTime)}
            </p>
            {/* 목적은 200자까지라 맨 뒤에 둔다 — 두 줄에서 잘려도 시설과 인원은 남는다. */}
            <p className="line-clamp-2 break-words text-[13px] text-charcoal-2">
              {row.roomName}
              {row.attendeeCount !== undefined && ` · ${row.attendeeCount}명`} · {row.purpose}
            </p>
            {(row.conflictSuspected || row.partiallyMatched) && (
              <p className="flex flex-wrap gap-1.5">
                {row.conflictSuspected && <span className="pill pill-coral !px-2 !py-0.5">충돌 의심</span>}
                {row.partiallyMatched && <span className="pill pill-warm !px-2 !py-0.5">부분 반영</span>}
              </p>
            )}
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="min-w-0 break-keep text-[13px] text-charcoal-3">
                <BookingRequestTime row={row} now={now} />
              </p>
              <button
                type="button"
                aria-label={`#${row.bookingId} 검토`}
                onClick={() => onSelect(row.bookingId)}
                className={cn(
                  'btn btn-sm min-h-11 shrink-0 px-4 after:absolute after:inset-0',
                  row.status === 'CONFLICT' ? 'btn-danger' : 'btn-primary bg-ink-deep hover:bg-ink',
                )}
              >
                검토
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
