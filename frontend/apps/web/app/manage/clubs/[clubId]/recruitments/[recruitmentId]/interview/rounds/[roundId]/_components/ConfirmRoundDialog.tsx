'use client';

import { Fragment } from 'react';
import type { InterviewRoundDetailSlot, UnresolvedMembersPayload } from '@duing/types';

import { MOBILE_SHEET_DIALOG_CLASS } from '@/app/_components/ActionSheet';
import { cn } from '@/app/_lib/cn';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { MEMBER_STATUS_LABEL, MEMBER_STATUS_CLASS } from './memberStatusLabels';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { formatSlotRange } from '@/components/interview/_utils/localDateTime';

// 확정 409 모달 — UnresolvedMembersPayload 의 미응답·응답했으나 미배정 두 그룹을 분리 렌더하고
// 강제 확정(force=true)을 제안한다. 강제 확정 실패 메시지는 모달 내부에 노출. 고른 슬롯에 빈 자리가 있는 미배정 응답자는 표시한다(결과를 정한 지원은 빼고).

type ConfirmRoundDialogProps = {
  unresolvedPayload: UnresolvedMembersPayload;
  /** 라운드 상세의 슬롯 — 고른 슬롯에 지금 빈 자리가 있는지 판정. null = 상세를 다시 받는 중, 판정 보류 */
  slots: InterviewRoundDetailSlot[] | null;
  /** 결과(합격·불합격)를 정한 지원 — 표에서 수동 배정이 막혀 있으니 빈 자리 표시를 붙이지 않는다(명단에는 남긴다) */
  decidedApplicationIds: ReadonlySet<number>;
  onForceConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
  /** 강제 확정 실패 등 서버 에러 — 모달 내부에 표시 (전역 피드백으로 빠지지 않게) */
  errorMessage: string | null;
};

export function ConfirmRoundDialog({
  unresolvedPayload,
  slots,
  decidedApplicationIds,
  onForceConfirm,
  onCancel,
  isPending,
  errorMessage,
}: ConfirmRoundDialogProps) {
  const doubleTapGuard = useDoubleTapGuard();
  const totalCount = unresolvedPayload.unresponded.length + unresolvedPayload.respondedUnassigned.length;
  // 고른 슬롯에 지금 빈 자리가 있으면 강제 확정으로 빼지 않고 수동 배정으로 살릴 수 있다 — 수동 배정 창은 슬롯을 시간으로만 보여 주므로 그 시간을 적는다.
  const freeSlots = (slots ?? []).filter((slot) => slot.assignedCount < slot.capacity);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      {/* 미처리 지원자가 많으면 창이 화면을 넘는다 — 높이에 상한을 두고 목록만 스크롤해 설명·실패 문구·[강제 확정]은 늘 보이게 한다 */}
      <DialogContent
        className={cn('flex max-h-[calc(100dvh-4rem)] max-w-md flex-col', MOBILE_SHEET_DIALOG_CLASS)}
        data-bottom-bar=""
        busy={isPending}
        {...doubleTapGuard}
      >
        <DialogHeader>
          <DialogTitle className="max-md:text-lg">미처리 지원자가 있습니다</DialogTitle>
          <DialogDescription className="max-md:text-sm max-md:text-charcoal-2">강제 확정 시 아래 {totalCount}명이 자동으로 제외됩니다.</DialogDescription>
        </DialogHeader>

        {/* 목록 안에는 포커스 받는 요소가 없다 — 영역이 포커스를 받아 키보드로도 스크롤한다(FacilityHeatmap 선례). 그룹 사이 간격은 창의 gap-4 와 같다 */}
        <div
          role="region"
          aria-label="미처리 지원자"
          tabIndex={0}
          className="min-h-0 space-y-4 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          {unresolvedPayload.unresponded.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold text-charcoal-3 max-md:text-[13px]">미응답</p>
              <ul className="space-y-1">
                {unresolvedPayload.unresponded.map((member) => (
                  <li
                    key={member.applicationId}
                    className="flex items-center gap-2 rounded-md bg-graysoft px-3 py-1.5 text-sm"
                  >
                    <span className="font-medium text-charcoal">{member.applicantName}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs',
                        MEMBER_STATUS_CLASS[member.memberStatus] ?? 'bg-graysoft text-charcoal-3',
                      )}
                    >
                      {MEMBER_STATUS_LABEL[member.memberStatus] ?? member.memberStatus}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {unresolvedPayload.respondedUnassigned.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold text-warm-deep max-md:text-[13px]">응답했으나 미배정</p>
              <ul className="space-y-1">
                {unresolvedPayload.respondedUnassigned.map((member) => {
                  const freeSeatSlots = decidedApplicationIds.has(member.applicationId)
                    ? []
                    : freeSlots.filter((slot) => member.selectedSlotIds.includes(slot.slotId));
                  return (
                    <li
                      key={member.applicationId}
                      className="flex flex-wrap items-center gap-2 rounded-md border border-warm/40 bg-warm/10 px-3 py-1.5 text-sm"
                    >
                      {/* 이름·오른쪽 문구 모두 어절 단위로 접고(break-keep), 줄 전체보다 긴 한 어절만 글자 단위로 쪼갠다(anywhere).
                          이름 + 오른쪽 8rem(줄바꿈 없는 시간 한 덩어리 폭)이 한 줄에 안 들어가면 오른쪽 문구가 이름 아래 줄로 내려간다 — 이름은 쪼개지 않는다 */}
                      <span className="font-medium text-charcoal break-keep [overflow-wrap:anywhere]">
                        {member.applicantName}
                      </span>
                      <span className="grow basis-32 text-right text-xs text-warm-deep max-md:text-[13px] break-keep [overflow-wrap:anywhere]">
                        {`선택 슬롯 ${member.selectedSlotIds.length}개`}
                        {freeSeatSlots.length > 0 && (
                          <>
                            {' · 고른 시간에 빈 자리 있음('}
                            {freeSeatSlots.map((slot, slotIndex) => (
                              <Fragment key={slot.slotId}>
                                {slotIndex > 0 && ', '}
                                <span className="whitespace-nowrap">{formatSlotRange(slot.startTime, slot.endTime)}</span>
                              </Fragment>
                            ))}
                            )
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {errorMessage && (
          <div role="alert" className="rounded-md border border-coral/20 bg-coral/5 px-3 py-2 text-sm text-coral-deep">
            {errorMessage}
          </div>
        )}

        {/* 모바일은 버튼 글이 길어 위아래로 쌓는다 */}
        <DialogFooter className="max-md:flex-col-reverse">
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={onForceConfirm}
            disabled={isPending}
            className="btn btn-sm btn-danger disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}강제 확정 (미처리 {totalCount}명 제외)
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? '라운드 확정 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
