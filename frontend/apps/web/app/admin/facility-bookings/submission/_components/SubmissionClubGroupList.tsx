'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatDateKst } from '@duing/hooks';
import type { SubmissionCandidateBooking } from '@duing/types';
import { SUBMISSION_STATUS_LABELS, submissionBlockVisual } from '../_lib/submissionTimetable';
import { buildClubSections } from '../_lib/submissionSections';
import { bookingTimeLabel, slotTimeLabel } from '@/app/_lib/bookingDisplay';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { ChevronDown, ChevronRight } from 'lucide-react';

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/** '2026-08-01' → '08-01(토)' — 로컬 자정 파싱(타임존 어긋남 방지). */
function formatDateWithWeekday(dateIso: string): string {
  const weekday = WEEKDAY_LABELS[new Date(`${dateIso}T00:00:00`).getDay()];
  return `${dateIso.slice(5)}(${weekday})`;
}

/** 모바일에서는 이 상자 어디를 눌러도 체크된다(44px). 데스크탑에서는 상자가 사라져 체크가 줄에 바로 놓인다. */
const CHECK_LABEL_CLASS = 'md:contents max-md:grid max-md:h-11 max-md:w-11 max-md:shrink-0 max-md:place-items-center';

type Props = {
  bookings: SubmissionCandidateBooking[];
  selection: ReadonlySet<number>;
  onToggleSelect: (bookingId: number) => void;
  onToggleMany: (bookingIds: number[], nextSelected: boolean) => void;
  onShowDetail: (booking: SubmissionCandidateBooking) => void;
};

/**
 * 동아리 최상위 목록(동아리 중심 보기 스펙 §1) — 동아리 → 시설 → 날짜/시간.
 * 그룹 헤더: 접기/펼치기(기본 펼침) + 동아리 단위 일괄 선택. 행: selectable 만 체크 가능.
 */
export function SubmissionClubGroupList({ bookings, selection, onToggleSelect, onToggleMany, onShowDetail }: Props) {
  const [collapsedClubIds, setCollapsedClubIds] = useState<ReadonlySet<number>>(new Set());
  const isBelowMd = useIsBelowMd();
  const sections = buildClubSections(bookings);

  const toggleCollapsed = (clubId: number) =>
    setCollapsedClubIds((previous) => {
      const next = new Set(previous);
      if (next.has(clubId)) next.delete(clubId);
      else next.add(clubId);
      return next;
    });

  return (
    <ul className="space-y-2 max-md:space-y-2.5 max-md:accent-ink">
      {sections.map((section) => {
        const clubLabel = section.clubName ?? `동아리 ${section.clubId}`;
        const clubBookings = section.facilityGroups.flatMap((facilityGroup) => facilityGroup.bookings);
        const selectableIds = clubBookings
          .filter((booking) => booking.selectable)
          .map((booking) => booking.bookingId);
        const selectedCount = selectableIds.filter((bookingId) => selection.has(bookingId)).length;
        const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;
        const expanded = !collapsedClubIds.has(section.clubId);
        return (
          <li key={section.clubId} role="group" aria-label={clubLabel} className="rounded-xl border border-line bg-paper max-md:rounded-lg max-md:border-0 max-md:forced-colors:border">
            <div className="flex items-center gap-2 px-3 py-2 max-md:gap-0 max-md:py-1 max-md:pl-1 max-md:pr-4">
              <label className={CHECK_LABEL_CLASS}>
                <input
                  type="checkbox"
                  aria-label={`${clubLabel} 전체 선택`}
                  disabled={selectableIds.length === 0}
                  checked={allSelected}
                  ref={(element) => {
                    if (element !== null) element.indeterminate = selectedCount > 0 && !allSelected;
                  }}
                  onChange={() => onToggleMany(selectableIds, !allSelected)}
                  className="max-md:h-5 max-md:w-5"
                />
              </label>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => toggleCollapsed(section.clubId)}
                className="flex flex-1 items-center gap-2 text-left max-md:min-h-11 max-md:min-w-0"
              >
                {expanded ? <ChevronDown size={14} aria-hidden className="shrink-0 text-charcoal-3" /> : <ChevronRight size={14} aria-hidden className="shrink-0 text-charcoal-3" />}
                <span className="font-medium text-ink-deep max-md:min-w-0 max-md:flex-1 max-md:break-keep max-md:text-[15px] max-md:font-bold max-md:[overflow-wrap:anywhere]">{clubLabel}</span>
                <span className="text-xs text-charcoal-3 max-md:shrink-0">
                  시설 {section.facilityGroups.length}곳 · {clubBookings.length}건
                  {selectedCount > 0 ? ` · 선택 ${selectedCount}` : ''}
                </span>
              </button>
            </div>
            {expanded &&
              section.facilityGroups.map((facilityGroup) => (
                <div key={facilityGroup.facilityId}>
                  {/* 시설 서브헤더 — 같은 시설의 여러 날짜를 하나의 블록으로 묶는 시각 단위(스펙 §1). */}
                  <p className="flex items-center gap-2 border-t border-line/40 bg-graysoft/50 px-3 py-1.5 text-xs font-bold text-charcoal max-md:px-4 max-md:text-[13px]">
                    {facilityGroup.facilityName}
                    <span className="font-normal text-charcoal-3">{facilityGroup.bookings.length}건</span>
                  </p>
                  <ul>
                    {facilityGroup.bookings.map((booking) => {
                      if (isBelowMd) {
                        return (
                          <MobileBookingRow
                            key={booking.bookingId}
                            booking={booking}
                            checkLabel={`${clubLabel} ${booking.reservationDate} ${slotTimeLabel(booking.startTime)} 선택`}
                            isSelected={selection.has(booking.bookingId)}
                            onToggleSelect={onToggleSelect}
                            onShowDetail={onShowDetail}
                          />
                        );
                      }
                      const visual = submissionBlockVisual(booking);
                      return (
                        <li key={booking.bookingId} className="flex flex-wrap items-center gap-2 border-b border-line/40 px-3 py-2 text-sm last:border-b-0">
                          <input
                            type="checkbox"
                            aria-label={`${clubLabel} ${booking.reservationDate} ${slotTimeLabel(booking.startTime)} 선택`}
                            disabled={!booking.selectable}
                            checked={selection.has(booking.bookingId)}
                            onChange={() => onToggleSelect(booking.bookingId)}
                          />
                          <span className="tabular-nums text-xs text-charcoal">{formatDateWithWeekday(booking.reservationDate)}</span>
                          <span className="tabular-nums text-xs text-charcoal">{bookingTimeLabel(booking.startTime, booking.endTime)}</span>
                          <span className="max-w-40 truncate text-charcoal-2">{booking.purpose}</span>
                          <span className="tabular-nums text-xs text-charcoal-3">
                            {booking.attendeeCount !== null ? `${booking.attendeeCount}명` : '-'}
                          </span>
                          <span className="tabular-nums text-[10px] text-charcoal-3">
                            승인 {booking.decidedAt !== null ? formatDateKst(booking.decidedAt) : '-'}
                          </span>
                          <span className={`ml-auto inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] ${visual.container}`}>
                            {/* 상태 우선순위(취소>충돌>등록완료>제출 대기)는 visual.badge 가 이미 반영한다 —
                                제출 목록에 담긴 승인 예약은 '제출 대기'로, 그 외에는 실제 상태 라벨로 표기한다. */}
                            <span className={visual.nameClass}>
                              {visual.badge ?? SUBMISSION_STATUS_LABELS[booking.status]}
                            </span>
                          </span>
                          {booking.submitted && booking.submissionNo !== null && (
                            booking.submissionBatchId !== undefined && booking.submissionBatchId !== null ? (
                              <Link
                                href={toRoute(`/admin/facility-bookings/submission/${booking.submissionBatchId}`)}
                                className="tabular-nums text-[10px] text-charcoal-3 underline underline-offset-2 hover:text-ink-deep"
                              >
                                {booking.submissionNo}
                              </Link>
                            ) : (
                              <span className="tabular-nums text-[10px] text-charcoal-3">{booking.submissionNo}</span>
                            )
                          )}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onShowDetail(booking)}>
                            상세
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  );
}

type MobileBookingRowProps = Pick<Props, 'onToggleSelect' | 'onShowDetail'> & {
  booking: SubmissionCandidateBooking;
  checkLabel: string;
  isSelected: boolean;
};

/** 모바일(768px 미만) 예약 한 줄 — 체크는 선택만, 나머지 줄은 어디를 눌러도 상세를 연다. */
function MobileBookingRow({ booking, checkLabel, isSelected, onToggleSelect, onShowDetail }: MobileBookingRowProps) {
  const visual = submissionBlockVisual(booking);
  const details = [
    booking.attendeeCount !== null && `${booking.attendeeCount}명`,
    booking.decidedAt !== null && `승인 ${formatDateKst(booking.decidedAt)}`,
  ].filter(Boolean);
  const submissionNoClass = 'flex min-h-11 items-center tabular-nums text-[13px] text-charcoal-2';
  return (
    <li className="flex items-start border-b border-line/40 py-1 pl-1 pr-4 last:border-b-0">
      <label className={CHECK_LABEL_CLASS}>
        <input
          type="checkbox"
          aria-label={checkLabel}
          disabled={!booking.selectable}
          checked={isSelected}
          onChange={() => onToggleSelect(booking.bookingId)}
          className="h-5 w-5"
        />
      </label>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => onShowDetail(booking)}
          className="block w-full rounded-md py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="tabular-nums text-[15px] font-semibold text-ink-deep">
              {formatDateWithWeekday(booking.reservationDate)} {bookingTimeLabel(booking.startTime, booking.endTime)}
            </span>{' '}
            <span className={`rounded-full border px-2 py-0.5 text-xs ${visual.container}`}>
              <span className={visual.nameClass}>{visual.badge ?? SUBMISSION_STATUS_LABELS[booking.status]}</span>
            </span>
          </span>{' '}
          {/* 목적은 200자까지라 이 칸만 줄인다 — 인원과 승인일은 늘 남고, 전체 목적은 상세에 있다. */}
          <span className="mt-1 flex text-[13px] text-charcoal-2">
            <span className="min-w-0 truncate">{booking.purpose}</span>{' '}
            <span className="shrink-0 whitespace-pre tabular-nums">{details.map((detail) => ` · ${detail}`)}</span>
          </span>
        </button>
        {booking.submitted &&
          booking.submissionNo !== null &&
          (booking.submissionBatchId !== undefined && booking.submissionBatchId !== null ? (
            <Link
              href={toRoute(`/admin/facility-bookings/submission/${booking.submissionBatchId}`)}
              className={`${submissionNoClass} underline underline-offset-2`}
            >
              {booking.submissionNo}
            </Link>
          ) : (
            <p className={submissionNoClass}>{booking.submissionNo}</p>
          ))}
      </div>
    </li>
  );
}
