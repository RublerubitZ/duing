'use client';

import { ActionSheet } from '@/app/_components/ActionSheet';
import { bookingDateLabel, bookingTimeLabel } from '@/app/_lib/bookingDisplay';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';

import type { FacilityGroup } from '../_lib/hwpFields';

type Props = {
  description: string;
  groups: FacilityGroup[];
  facilityIndex: number;
  cursor: number;
  written: ReadonlySet<number>;
  onSelectFacility: (index: number) => void;
  onSelectRecord: (index: number) => void;
  onToggleWritten: (bookingId: number) => void;
  onClose: () => void;
};

const BADGE_CLASS = 'rounded-full px-2 py-0.5 text-xs font-bold';

/** 모바일에서 옮겨 쓸 건을 고르는 시트 — 데스크탑 오른쪽 칸(시설 선택·건 목록·작성 완료 체크)과 같은 일. */
export function RecordPickerSheet({
  description,
  groups,
  facilityIndex,
  cursor,
  written,
  onSelectFacility,
  onSelectRecord,
  onToggleWritten,
  onClose,
}: Props) {
  const facility = groups[facilityIndex];
  return (
    <ActionSheet
      title="건 고르기"
      description={description}
      descriptionClassName="[overflow-wrap:anywhere]"
      onClose={onClose}
    >
      {/* 시설을 바꾸면 건 수에 따라 시트 높이가 달라져, 둘째 탭이 그 자리에 온 건이나 체크에 떨어진다. */}
      <DoubleTapGuard key={facilityIndex} />
      <div role="group" aria-label="시설" className="flex flex-wrap gap-2">
        {groups.map((group, index) => (
          <button
            key={group.facilityId}
            type="button"
            aria-pressed={index === facilityIndex}
            onClick={() => {
              // 이미 고른 시설을 다시 눌러 보던 건이 첫 건으로 돌아가지 않게 한다.
              if (index !== facilityIndex) onSelectFacility(index);
            }}
            className={cn(
              'min-h-11 rounded-full px-4 py-1.5 text-[13px] font-semibold outline-none [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 forced-colors:border',
              index === facilityIndex ? 'bg-ink text-paper' : 'bg-graysoft text-charcoal-2',
            )}
          >
            {group.facilityName}{' '}
            <span className="tabular-nums">
              {group.items.filter((item) => written.has(item.bookingId)).length}/{group.items.length}
            </span>
          </button>
        ))}
      </div>

      <ul aria-label="건 목록" className="divide-y divide-line">
        {facility?.items.map((item, index) => {
          const isWritten = written.has(item.bookingId);
          const when = `${bookingDateLabel(item.reservationDate)} ${bookingTimeLabel(item.startTime, item.endTime)}`;
          return (
            <li key={item.bookingId} className="flex items-center gap-1 py-1">
              <button
                type="button"
                aria-current={index === cursor || undefined}
                onClick={() => onSelectRecord(index)}
                className="-ml-3 min-h-14 min-w-0 flex-1 rounded-md px-3 py-2 text-left outline-none hover:bg-graysoft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
              >
                {/* 제출 목록은 동아리 단위라 이름이 모두 같다 — 날짜와 시간이 건을 가른다. */}
                <span className="block text-[15px] font-semibold tabular-nums text-ink-deep">{when}</span>{' '}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-charcoal-2">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{item.clubName ?? '—'}</span>{' '}
                  {index === cursor && <span className={cn(BADGE_CLASS, 'bg-ink text-paper')}>지금</span>}{' '}
                  {isWritten && <span className={cn(BADGE_CLASS, 'bg-sage-mist text-ink')}>작성 완료</span>}
                </span>
              </button>
              <label className="-mr-3 grid h-11 w-11 shrink-0 place-items-center">
                <input
                  type="checkbox"
                  checked={isWritten}
                  onChange={() => onToggleWritten(item.bookingId)}
                  aria-label={`${when} 작성 완료`}
                  className="h-5 w-5 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                />
              </label>
            </li>
          );
        })}
      </ul>
    </ActionSheet>
  );
}
