'use client';

import type { AdminBookingOverlapItem } from '@duing/types';
import { bookingTimeLabel } from '@/app/_lib/bookingDisplay';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { buildSlotStrip, type SlotStripCell } from '../_lib/adminBookingDisplay';

type Props = {
  startTime: string;
  endTime: string;
  overlaps: AdminBookingOverlapItem[];
};

type CellKind = 'request' | 'conflict' | 'own' | 'occupied' | 'free';

// '가능'은 넣지 않는다 — 서버는 신청 시간과 겹치는 예약만 주므로 그 밖의 칸은 비었는지 알 수 없다.
const LEGEND: { kind: CellKind; label: string }[] = [
  { kind: 'request', label: '신청' },
  { kind: 'conflict', label: '충돌' },
  { kind: 'own', label: '반영' },
  { kind: 'occupied', label: '점유' },
];

const OVERLAP_SOURCE_LABEL: Record<string, string | undefined> = {
  SCHOOL: '학교 일정',
  INTERNAL: '내부 승인 예약',
  OWN: '이 동아리의 학교 반영',
};

/**
 * 목업 슬롯 스트립 톤 매핑 — 가능=sage-mist · 점유=graysoft+조직명 · 신청=ink · 충돌=danger · 반영=sage.
 * overlaps 는 BE 관리자 상세가 SCHOOL·INTERNAL·OWN 을 싣는다(대기 겹침은 overlappingPendingCount 숫자).
 * OWN(학교가 이 동아리 이름으로 등록한 행)은 신청 구간 안에서 충돌이 아니라 '반영'이다 — 그 외 겹침 항목은
 * source 값과 무관하게 점유로 그린다(계약 밖 값도 숨기지 않는 fail-closed 표시, P2-16).
 */
function cellVisual(cell: SlotStripCell): { kind: CellKind; tone: string; label: string } {
  const occupied = cell.overlapSource !== null;
  if (cell.inRequest && cell.overlapSource === 'OWN') return { kind: 'own', tone: 'bg-sage text-ink-deep', label: '반영' };
  if (cell.inRequest && occupied) return { kind: 'conflict', tone: 'bg-danger text-paper', label: '충돌' };
  if (cell.inRequest) return { kind: 'request', tone: 'bg-ink text-paper', label: '신청' };
  if (occupied) {
    return {
      kind: 'occupied',
      // 모바일은 칸 글자가 없어 색만 남는데 가능(sage-mist)과 밝기가 거의 같다 — 테두리로 가른다.
      tone: 'bg-graysoft text-charcoal-3 max-md:ring-1 max-md:ring-inset max-md:ring-field',
      label: cell.overlapOrganization ?? '점유',
    };
  }
  return { kind: 'free', tone: 'bg-sage-mist text-ink', label: '가능' };
}

export function AdminSlotStrip({ startTime, endTime, overlaps }: Props) {
  const isBelowMd = useIsBelowMd();
  const cells = buildSlotStrip({ startTime, endTime, overlaps }).map((cell) => ({ ...cell, visual: cellVisual(cell) }));
  return (
    <div role="group" aria-label="검증 컨텍스트 타임라인">
      <div className="flex gap-1">
        {cells.map((cell) => {
          const { visual } = cell;
          return (
            <div key={cell.hour} className="min-w-0 flex-1 text-center">
              <p
                className={cn(
                  'mb-1 tabular-nums text-[10px] leading-none text-charcoal-3 max-md:flex max-md:justify-center max-md:whitespace-nowrap max-md:text-[11px]',
                  // 모바일은 칸이 좁아 세 시간마다만 보인다 — 자리와 낭독은 남긴다.
                  cell.hour % 3 !== 0 && 'max-md:opacity-0',
                )}
              >
                {cell.hour}시
              </p>
              <div
                title={`${cell.hour}:00${cell.overlapOrganization !== null ? ` · ${cell.overlapOrganization}` : ''}`}
                className={`flex h-[52px] items-center justify-center overflow-hidden rounded-sm px-0.5 max-md:relative max-md:h-9 ${visual.tone}`}
              >
                <span className="truncate text-[10px] font-bold leading-tight max-md:sr-only">{visual.label}</span>
              </div>
            </div>
          );
        })}
      </div>
      {/* 모바일은 칸 글자가 들어가지 않는다 — 색의 뜻과, 마우스를 올려야 보이던 단체 이름을 아래에 적는다. */}
      {isBelowMd && (
        <>
          {/* 칸마다 같은 말이 이미 읽히므로 색의 뜻은 화면에만 둔다. */}
          <ul aria-hidden className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-charcoal-2">
            {LEGEND.map(({ kind, label }) => {
              const drawn = cells.find(({ visual }) => visual.kind === kind);
              return (
                drawn && (
                  <li key={kind} className="flex items-center gap-1.5">
                    <span className={cn('h-3 w-3 rounded-[4px] forced-colors:border', drawn.visual.tone)} />
                    {label}
                  </li>
                )
              );
            })}
          </ul>
          {overlaps.length > 0 && (
            <ul aria-label="겹친 예약" className="mt-2 space-y-1 text-[13px] text-charcoal">
              {overlaps.map((item, index) => (
                <li key={`${item.source}-${item.startTime}-${index}`} className="break-words">
                  {[
                    bookingTimeLabel(item.startTime, item.endTime),
                    item.organization,
                    OVERLAP_SOURCE_LABEL[item.source] ?? '점유',
                  ]
                    .filter((part) => part !== '')
                    .join(' · ')}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
