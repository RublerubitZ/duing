'use client';

import { useRef } from 'react';
import { formatDateKst } from '@duing/hooks';
import type { SubmissionCandidateBooking } from '@duing/types';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { SUBMISSION_STATUS_LABELS, submissionBlockVisual } from '../_lib/submissionTimetable';
import { bookingTimeLabel } from '@/app/_lib/bookingDisplay';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { SIDE_SHEET_MOBILE_CLASS } from '../../../_lib/confirmDialogMobile';

type Props = {
  booking: SubmissionCandidateBooking | null;
  facilityName: string;
  onClose: () => void;
  /**
   * 제출번호를 어떤 관계로 소개할지 정하는 라벨. 제출 목록 상세는 그 목록의 상태(취소·완료 등)를
   * 반영해 넘기고, 준비 탭처럼 맥락이 없는 곳은 기본값을 쓴다.
   * 예약의 업무 상태(승인됨·확정됨 등)와 목록 소속은 다른 개념이라 행을 나눠 표시한다.
   */
  submissionRelationLabel?: string;
};

/** 비-selectable 블록·목록 행의 상세 열람용 우측 Drawer(스펙 v2 §7.1). */
export function SubmissionDetailSheet({
  booking,
  facilityName,
  onClose,
  submissionRelationLabel = '제출 목록',
}: Props) {
  // 닫힘 애니메이션(약 300ms) 동안 내용이 사라지지 않게 마지막 booking 스냅샷을 유지한다 — 열림 여부는 booking prop 이 결정(WeekBlockSheet 전례).
  const lastBookingRef = useRef<SubmissionCandidateBooking | null>(null);
  if (booking !== null) lastBookingRef.current = booking;
  const shown = booking ?? lastBookingRef.current;

  return (
    <Sheet open={booking !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className={cn('max-md:px-5 max-md:pt-5', SIDE_SHEET_MOBILE_CLASS)}>
        <DoubleTapGuard />
        {shown !== null && (
          <>
            <SheetHeader className="max-md:pr-8">
              <SheetTitle>
                {/* 취소된 예약은 제목에 취소선 + '취소됨' 배지로 표시(PR-2 이월). */}
                <span className={shown.status === 'CANCELLED' ? 'line-through' : undefined}>
                  {shown.clubName ?? '동아리'} 예약 상세
                </span>
                {shown.status === 'CANCELLED' && (
                  <span className="ml-2 rounded-full bg-coral/10 px-2 py-0.5 align-middle text-[11px] font-medium text-coral-deep max-md:text-xs">
                    취소됨
                  </span>
                )}
              </SheetTitle>
              <SheetDescription className="max-md:break-keep max-md:text-sm max-md:text-charcoal-2">
                {facilityName} · {shown.reservationDate} {bookingTimeLabel(shown.startTime, shown.endTime)}
              </SheetDescription>
            </SheetHeader>
            <dl className="mt-4 space-y-2 text-sm text-charcoal">
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">상태</dt>
                <dd className={submissionBlockVisual(shown).nameClass}>
                  {SUBMISSION_STATUS_LABELS[shown.status]}
                </dd>
              </div>
              {shown.submitted && shown.submissionNo !== null && (
                <div className="flex justify-between gap-2">
                  <dt className="text-charcoal-3">{submissionRelationLabel}</dt>
                  <dd className="tabular-nums text-xs max-md:text-sm">{shown.submissionNo}</dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">신청자</dt>
                <dd>{shown.applicantName ?? '-'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">연락처</dt>
                <dd>{shown.contactPhone ?? '-'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3 max-md:shrink-0">사용목적</dt>
                <dd className="text-right max-md:min-w-0 max-md:break-words">{shown.purpose}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">사용인원</dt>
                <dd>{shown.attendeeCount !== null ? `${shown.attendeeCount}명` : '-'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">승인자</dt>
                <dd>{shown.decidedByName ?? '-'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-charcoal-3">승인일</dt>
                <dd>{shown.decidedAt !== null ? formatDateKst(shown.decidedAt) : '-'}</dd>
              </div>
            </dl>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
