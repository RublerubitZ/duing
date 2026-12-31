'use client';

import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Plus } from 'lucide-react';
import { ApiError } from '@duing/api';
import {
  useCreateRoundSlotsMutation,
  useDeleteRoundSlotMutation,
  useUpdateRoundSlotMutation,
} from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailSlot } from '@duing/types';
import { ActionSheet } from '@/app/_components/ActionSheet';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { SlotPatternForm } from '@/components/interview/SlotPatternForm';
import type { RoundSlotEntry } from '@/components/interview/_utils/generateSlotsFromPattern';
import { formatSlotRange } from '@/components/interview/_utils/localDateTime';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { busyNotice, isBusySlot, slotStartLabels } from '../_lib/roundProgress';
import { RoundSlotSheet } from './RoundSlotSheet';

// 면접 슬롯 섹션 — 슬롯 행(시간·정원·선택/배정) + DRAFT·COLLECTING 한정
// [정원 수정](인라인 number input → PATCH)·[삭제] + SlotPatternForm 으로 추가 생성.
// 모바일(768px 미만)은 줄마다 ⋯ 시트(정원·삭제), 추가 생성도 시트로 연다. 응답을 모으는 동안은 시간마다 몇 명이 골랐는지를 막대로 보인다.

/** NoSlotSection [추가 슬롯 생성] 앵커 대상 id */
export const ROUND_SLOTS_SECTION_ID = 'round-slots-section';

type RoundSlotsSectionProps = {
  detail: InterviewRoundDetail;
  onSlotsCreated: (reinvitedCount: number) => void;
  /** 모바일 슬롯 추가 시트 — 가능없음 섹션의 [추가 슬롯 생성]도 열어서 부모가 상태를 갖는다. */
  isAddSheetOpen?: boolean;
  onAddSheetOpenChange?: (open: boolean) => void;
};

export function RoundSlotsSection({
  detail,
  onSlotsCreated,
  isAddSheetOpen = false,
  onAddSheetOpenChange,
}: RoundSlotsSectionProps) {
  const isBelowMd = useIsBelowMd();
  const { slots, status, roundId } = detail;
  // SCHEDULED 에서도 슬롯 추가·삭제·정원 수정 가능 (BE#13 재조정).
  // 배정 참조 슬롯 삭제·시간 변경은 서버가 409 로 거부 — 메시지 그대로 노출.
  const canEdit = status === 'DRAFT' || status === 'COLLECTING' || status === 'SCHEDULED';
  const showsDemand = isBelowMd && status === 'COLLECTING';
  const addLabel = showsDemand ? '시간 추가' : '슬롯 추가';
  const createSlotsMutation = useCreateRoundSlotsMutation(roundId);
  const deleteSlotMutation = useDeleteRoundSlotMutation(roundId);
  const updateSlotMutation = useUpdateRoundSlotMutation(roundId);

  // 배정 검토에서 확정으로 넘어가 다시 만들 수 있게 되면, 앞 단계에서 거절된 까닭은 지운다.
  const { reset: resetCreateSlots } = createSlotsMutation;
  useEffect(() => {
    if (canEdit) resetCreateSlots();
  }, [canEdit, resetCreateSlots]);

  // 정원 인라인 수정 — 수정 중인 슬롯 id 와 입력값
  const [capacityEditSlotId, setCapacityEditSlotId] = useState<number | null>(null);
  const [capacityInput, setCapacityInput] = useState(1);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // 슬롯 삭제는 되돌릴 수 없다 — 확인받는 동안 대상 슬롯을 들고 있는다.
  const [deleteTargetSlot, setDeleteTargetSlot] = useState<InterviewRoundDetailSlot | null>(null);

  // 모바일 시트가 다루는 슬롯 — 지금 상세에서 찾는다. 다른 탭이 지웠거나 고칠 수 없는 단계가 되면 시트도 닫는다.
  const [sheetSlotId, setSheetSlotId] = useState<number | null>(null);
  const sheetSlot = canEdit ? slots.find((slot) => slot.slotId === sheetSlotId) : undefined;
  if (sheetSlotId !== null && !sheetSlot) setSheetSlotId(null);

  const closeSlotSheet = () => {
    setSheetSlotId(null);
    setDeleteError(null);
    updateSlotMutation.reset();
  };

  // 시트에서 지우면 시트를 연 줄의 ⋯ 도 사라진다 — 확인 창이 닫힐 때 제목이 포커스를 받는다(창은 닫힘 애니메이션이 끝나야 포커스를 놓는다).
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isDeletedFromSheetRef = useRef(false);
  // 시트에서 더하면 다시 받은 상세에서 시트를 연 [추가 슬롯 생성]이 사라질 수 있다 — 포커스가 body 로 빠졌으면 제목이 받는다.
  const isSheetAddPendingRef = useRef(false);
  useEffect(() => {
    if (!isSheetAddPendingRef.current) return;
    isSheetAddPendingRef.current = false;
    // 시트가 닫히며 포커스를 돌려놓는 일(setTimeout 0)이 먼저 돌게 한다.
    setTimeout(() => {
      if (document.activeElement === document.body) titleRef.current?.focus({ preventScroll: true });
    }, 0);
  }, [slots]);

  // 실패는 아래에 mutation 상태로 그린다 — mutateAsync 로 던지면 받는 곳이 없어 처리되지 않은 거절이 된다.
  const handleGenerate = (generated: RoundSlotEntry[]) => {
    createSlotsMutation.mutate(
      { slots: generated },
      {
        onSuccess: (result) => {
          if (result.reinvitedMemberCount > 0) {
            onSlotsCreated(result.reinvitedMemberCount);
          }
          if (isAddSheetOpen) {
            isSheetAddPendingRef.current = true;
            onAddSheetOpenChange?.(false);
          }
        },
      },
    );
  };

  const handleDelete = async (slotId: number) => {
    setDeleteError(null);
    try {
      await deleteSlotMutation.mutateAsync(slotId);
      isDeletedFromSheetRef.current = sheetSlotId !== null;
      setSheetSlotId(null);
    } catch (slotDeleteError) {
      const message =
        slotDeleteError instanceof ApiError
          ? slotDeleteError.message
          : '슬롯 삭제 중 오류가 발생했습니다.';
      setDeleteError(message);
    } finally {
      setDeleteTargetSlot(null);
    }
  };

  const handleCapacityEditStart = (slot: InterviewRoundDetailSlot) => {
    setCapacityEditSlotId(slot.slotId);
    setCapacityInput(slot.capacity);
  };

  const handleCapacitySave = () => {
    if (capacityEditSlotId === null) return;
    updateSlotMutation.mutate(
      { slotId: capacityEditSlotId, payload: { capacity: capacityInput } },
      {
        onSuccess: () => {
          setCapacityEditSlotId(null);
        },
      },
    );
  };

  const createError = !createSlotsMutation.isError
    ? null
    : createSlotsMutation.error instanceof ApiError
      ? createSlotsMutation.error.message
      : '슬롯 생성 중 오류가 발생했습니다.';
  const updateError = !updateSlotMutation.isError
    ? null
    : updateSlotMutation.error instanceof ApiError
      ? updateSlotMutation.error.message
      : '정원 수정 중 오류가 발생했습니다.';

  const slotPatternForm = (
    <>
      <SlotPatternForm onGenerate={handleGenerate} isPending={createSlotsMutation.isPending} />
      {createError !== null && (
        <div
          role="alert"
          className="mt-2 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
        >
          {createError}
        </div>
      )}
    </>
  );

  return (
    <div
      id={ROUND_SLOTS_SECTION_ID}
      className="rounded-xl bg-white px-5 py-4 forced-colors:border max-md:px-4 max-md:pb-2"
    >
      <div className="max-md:flex max-md:items-center max-md:justify-between max-md:gap-2">
        <h2
          ref={titleRef}
          tabIndex={isBelowMd ? -1 : undefined}
          className="mb-3 text-sm font-semibold text-charcoal max-md:mb-0 max-md:text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {!showsDemand ? '면접 슬롯' : slots.some((slot) => slot.selectedCount > 0) ? '어느 시간이 몰리나요' : '면접 시간'}
        </h2>
        {isBelowMd && canEdit && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => onAddSheetOpenChange?.(true)}
            className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-[13px] font-semibold text-ink outline-none hover:bg-sage-tint focus-visible:ring-2 focus-visible:ring-ink"
          >
            <Plus size={16} aria-hidden />
            {addLabel}
          </button>
        )}
      </div>

      {isBelowMd && slots.length === 0 && (
        <p className="py-2 text-[13px] text-charcoal-3">등록된 슬롯이 없습니다</p>
      )}
      {showsDemand && slots.length > 0 && <SlotDemandList slots={slots} onOpenSlot={setSheetSlotId} />}
      {isBelowMd && !showsDemand && slots.length > 0 && (
        <ul className="divide-y divide-line">
          {slots.map((slot) => {
            return (
              <li key={slot.slotId} className="flex min-h-14 items-center gap-2 py-2">
                <div className="min-w-0 flex-1 break-keep text-[13px] text-charcoal-2">
                  <p className="text-[15px] font-semibold text-ink-deep">{formatSlotRange(slot.startTime, slot.endTime)}</p>
                  <p className="mt-0.5">
                    정원 {slot.capacity}명 · 선택 {slot.selectedCount} · 배정 {slot.assignedCount}
                  </p>
                </div>
                {canEdit && <SlotActionsButton slot={slot} onOpenSlot={setSheetSlotId} />}
              </li>
            );
          })}
        </ul>
      )}

      {!isBelowMd && slots.length > 0 && (
        <div className="mb-4 space-y-1">
          {slots.map((slot) => (
            <div
              key={slot.slotId}
              className="flex items-center justify-between rounded-md border border-line bg-cream px-3 py-2 text-sm"
            >
              <span className="text-charcoal">
                {formatSlotRange(slot.startTime, slot.endTime)} · 정원 {slot.capacity}명 ·
                선택 {slot.selectedCount} / 배정 {slot.assignedCount}
              </span>
              {canEdit && (
                <span className="ml-3 flex shrink-0 items-center gap-1">
                  {capacityEditSlotId === slot.slotId ? (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={capacityInput}
                        onChange={(event) => {
                          const nextCapacity = event.target.valueAsNumber;
                          setCapacityInput(Number.isFinite(nextCapacity) ? nextCapacity : 1);
                        }}
                        aria-label="새 정원"
                        className="w-16 rounded-md border border-field px-2 py-0.5 text-xs focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
                      />
                      <button
                        type="button"
                        onClick={handleCapacitySave}
                        disabled={updateSlotMutation.isPending || capacityInput < 1}
                        aria-label="정원 저장"
                        className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium text-ink hover:bg-sage-tint disabled:opacity-50"
                      >
                        {updateSlotMutation.isPending && <ButtonSpinner />}저장
                      </button>
                      <button
                        type="button"
                        onClick={() => setCapacityEditSlotId(null)}
                        disabled={updateSlotMutation.isPending}
                        className="rounded-md px-2 py-0.5 text-xs text-charcoal-3 hover:bg-graysoft disabled:opacity-50"
                      >
                        취소
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCapacityEditStart(slot)}
                      aria-label={`${formatSlotRange(slot.startTime, slot.endTime)} 정원 수정`}
                      className="rounded-md px-2 py-0.5 text-xs text-charcoal-3 hover:bg-graysoft hover:text-charcoal-2"
                    >
                      정원 수정
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTargetSlot(slot)}
                    disabled={deleteSlotMutation.isPending}
                    aria-label={`${formatSlotRange(slot.startTime, slot.endTime)} 슬롯 삭제`}
                    className="rounded-md px-2 py-0.5 text-xs text-charcoal-3 hover:bg-danger/5 hover:text-danger disabled:opacity-50"
                  >
                    삭제
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 시트가 열려 있으면 실패는 시트 안에 적는다 */}
      {!sheetSlot && deleteError !== null && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
        >
          {deleteError}
        </div>
      )}

      {!sheetSlot && updateError !== null && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
        >
          {updateError}
        </div>
      )}

      {/* 단계가 바뀌어 거절됐으면 폼과 시트가 함께 사라진다 — 까닭은 남긴다 */}
      {!canEdit && createError !== null && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
        >
          {createError}
        </div>
      )}

      {canEdit && (
        // 모바일은 시트에서 만든다 — 폰을 돌려도 적던 값이 남게 폼은 CSS 로만 감춘다.
        <div className="max-md:hidden">
          <p className="mb-2 text-xs text-charcoal-3">슬롯 패턴으로 추가 생성</p>
          {slotPatternForm}
        </div>
      )}

      {isAddSheetOpen && (
        <ActionSheet
          title={addLabel}
          description="날짜와 시간 범위를 입력하면 면접 시간 단위로 슬롯을 만듭니다."
          busy={createSlotsMutation.isPending}
          onClose={() => {
            onAddSheetOpenChange?.(false);
            createSlotsMutation.reset();
          }}
        >
          <div>{slotPatternForm}</div>
        </ActionSheet>
      )}

      {sheetSlot && (
        <RoundSlotSheet
          key={sheetSlot.slotId}
          slot={sheetSlot}
          isSaving={updateSlotMutation.isPending}
          errorMessage={deleteError ?? updateError}
          onSaveCapacity={(capacity) => {
            setDeleteError(null);
            updateSlotMutation.mutate(
              { slotId: sheetSlot.slotId, payload: { capacity } },
              { onSuccess: closeSlotSheet },
            );
          }}
          onDelete={() => {
            updateSlotMutation.reset();
            setDeleteTargetSlot(sheetSlot);
          }}
          onClose={closeSlotSheet}
        />
      )}

      <ConfirmDialog
        open={deleteTargetSlot !== null}
        title="이 시간대를 삭제할까요?"
        description={
          deleteTargetSlot
            ? formatSlotRange(deleteTargetSlot.startTime, deleteTargetSlot.endTime)
            : undefined
        }
        isPending={deleteSlotMutation.isPending}
        busyLabel="시간대 삭제 중"
        onCancel={() => setDeleteTargetSlot(null)}
        onCloseAutoFocus={(event) => {
          if (!isDeletedFromSheetRef.current) return;
          isDeletedFromSheetRef.current = false;
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        onConfirm={() => {
          if (deleteTargetSlot) void handleDelete(deleteTargetSlot.slotId);
        }}
      >
        <DoubleTapGuard />
      </ConfirmDialog>
    </div>
  );
}

type SlotListProps = { slots: InterviewRoundDetailSlot[]; onOpenSlot: (slotId: number) => void };

function SlotActionsButton({ slot, onOpenSlot }: { slot: InterviewRoundDetailSlot; onOpenSlot: SlotListProps['onOpenSlot'] }) {
  return (
    <button
      type="button"
      aria-label={`${formatSlotRange(slot.startTime, slot.endTime)} 관리`}
      aria-haspopup="dialog"
      onClick={() => onOpenSlot(slot.slotId)}
      className="-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-md text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
    >
      <Ellipsis size={20} aria-hidden />
    </button>
  );
}

/** 모바일에서 응답을 모으는 동안의 시간 목록 — 막대는 가장 많이 고른 시간에 견준 길이다(숫자를 함께 적는다). */
function SlotDemandList({ slots, onOpenSlot }: SlotListProps) {
  const startLabels = slotStartLabels(slots);
  const mostSelected = Math.max(1, ...slots.map((slot) => slot.selectedCount));
  const hasSameCapacity = slots.every((slot) => slot.capacity === slots[0]?.capacity);
  const notice = busyNotice(slots);

  return (
    <>
      {hasSameCapacity && <p className="text-[13px] text-charcoal-3">시간마다 {slots[0]?.capacity}명씩 볼 수 있습니다</p>}
      <ul className="py-1">
        {slots.map((slot) => (
          <li key={slot.slotId} className="flex min-h-11 items-center gap-2 text-[13px] tabular-nums text-charcoal-2">
            <span className="min-w-[4.75rem] shrink-0">
              {startLabels.get(slot.slotId)}
              {!hasSameCapacity && <span className="block text-charcoal-3">정원 {slot.capacity}명</span>}
            </span>
            <span aria-hidden className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-graysoft forced-colors:border">
              <span
                className={cn(
                  'block h-full rounded-full forced-colors:bg-[CanvasText]',
                  isBusySlot(slot) ? 'bg-coral' : 'bg-sage',
                )}
                style={{ width: `${(slot.selectedCount / mostSelected) * 100}%` }}
              />
            </span>
            <span className="min-w-8 shrink-0 text-right font-semibold text-ink-deep">{slot.selectedCount}명</span>
            <SlotActionsButton slot={slot} onOpenSlot={onOpenSlot} />
          </li>
        ))}
      </ul>
      {notice && (
        <p className="mb-2 break-keep rounded-md bg-warm/10 px-3 py-2 text-[13px] text-warm-deep">{notice}</p>
      )}
    </>
  );
}
