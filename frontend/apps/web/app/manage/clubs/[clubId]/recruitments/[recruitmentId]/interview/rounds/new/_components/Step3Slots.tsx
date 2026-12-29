'use client';

import { useState } from 'react';

import { ApiError } from '@duing/api';
import {
  useInterviewRoundDetailQuery,
  useCreateRoundSlotsMutation,
  useDeleteRoundSlotMutation,
} from '@duing/hooks';
import type { InterviewRoundDetailSlot } from '@duing/types';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { formatSlotRange } from '@/components/interview/_utils/localDateTime';
import { SlotPatternForm } from '@/components/interview/SlotPatternForm';
import type { RoundSlotEntry } from '@/components/interview/_utils/generateSlotsFromPattern';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { WizardFooter } from './WizardFooter';

// Step3: 슬롯 등록
// SlotPatternForm(패턴 입력) → useCreateRoundSlotsMutation → detailQuery.data.slots 표시.
// 행별 [삭제] → useDeleteRoundSlotMutation. 삭제 409 메시지 noisy 노출.

type Props = {
  roundId: number;
  onNext: () => void;
};

export function Step3Slots({ roundId, onNext }: Props) {
  const { addToast } = useToast();
  const detailQuery = useInterviewRoundDetailQuery(roundId, { enabled: true });
  const createSlotsMutation = useCreateRoundSlotsMutation(roundId);
  const deleteSlotMutation = useDeleteRoundSlotMutation(roundId);

  const slots = detailQuery.data?.slots ?? [];
  // 슬롯 삭제는 되돌릴 수 없다 — 확인받는 동안 대상 슬롯을 들고 있는다.
  const [deleteTargetSlot, setDeleteTargetSlot] = useState<InterviewRoundDetailSlot | null>(null);

  // 실패는 아래에 mutation 상태로 그린다 — mutateAsync 로 던지면 받는 곳이 없어 처리되지 않은 거절이 된다.
  const handleGenerate = (generated: RoundSlotEntry[]) => {
    createSlotsMutation.mutate({ slots: generated });
  };

  const handleDelete = async (slotId: number) => {
    try {
      await deleteSlotMutation.mutateAsync(slotId);
    } catch (error) {
      // 409 (참조 있음) 등 서버 에러 — 인라인 표시는 더 복잡해 토스트로 알린다.
      // 실제 wizard 에서는 발송 전 단계라 409 가 거의 발생하지 않음.
      const message =
        error instanceof ApiError
          ? error.message
          : '슬롯 삭제 중 오류가 발생했습니다.';
      addToast(message, { variant: 'error' });
    } finally {
      setDeleteTargetSlot(null);
    }
  };

  if (detailQuery.isLoading) {
    return <LoadingGate label="슬롯 정보 불러오는 중" className="min-h-0 py-8" />;
  }

  return (
    <div className="space-y-6 max-md:space-y-3">
      {/* 끝줄은 상세를 받은 뒤에 나온다 — [라운드 생성]을 이어 두드리던 손이 그 자리에 온 [다음]을 눌러 슬롯 등록을 건너뛰지 않게. */}
      <DoubleTapGuard />
      <h2 className="text-base font-semibold text-ink-deep max-md:sr-only">슬롯 등록</h2>

      <div className="rounded-lg border border-line bg-white p-4 max-md:border-0 max-md:forced-colors:border">
        <p className="mb-3 text-xs text-charcoal-3 max-md:break-keep max-md:text-[13px]">
          날짜와 시간 범위를 입력하면 면접 시간 단위로 슬롯을 자동 생성합니다.
        </p>
        <SlotPatternForm
          onGenerate={handleGenerate}
          isPending={createSlotsMutation.isPending}
          // 모바일의 주 버튼은 아래에 붙은 [다음] 하나다.
          submitClassName="max-md:border max-md:border-line max-md:bg-paper max-md:text-ink max-md:hover:bg-paper"
        />
        {createSlotsMutation.isError && (
          <div
            role="alert"
            className="mt-2 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
          >
            {createSlotsMutation.error instanceof ApiError
              ? createSlotsMutation.error.message
              : '슬롯 생성 중 오류가 발생했습니다.'}
          </div>
        )}
      </div>

      {slots.length > 0 && (
        <div className="space-y-2 max-md:card max-md:p-4">
          <h3 className="text-sm font-medium text-charcoal">등록된 슬롯 ({slots.length}개)</h3>
          <ul className="space-y-1 max-md:space-y-0 max-md:divide-y max-md:divide-line">
            {slots.map((slot) => (
              <li
                key={slot.slotId}
                className="flex items-center justify-between rounded-md border border-line bg-cream px-3 py-2 text-sm max-md:min-h-12 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:py-0"
              >
                <span className="text-charcoal max-md:break-keep">
                  {formatSlotRange(slot.startTime, slot.endTime)} · 정원 {slot.capacity}명
                </span>
                <button
                  type="button"
                  onClick={() => setDeleteTargetSlot(slot)}
                  aria-label={`${formatSlotRange(slot.startTime, slot.endTime)} 슬롯 삭제`}
                  className="ml-3 rounded-md px-2 text-charcoal-3 max-md:-mr-2 max-md:min-h-11 max-md:min-w-11 max-md:shrink-0 max-md:text-charcoal-2 hover:bg-danger/5 hover:text-danger"
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <WizardFooter className="flex justify-end pt-4">
        <button
          type="button"
          onClick={onNext}
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep"
        >
          다음
        </button>
      </WizardFooter>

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
        onConfirm={() => {
          if (deleteTargetSlot) void handleDelete(deleteTargetSlot.slotId);
        }}
      >
        <DoubleTapGuard />
      </ConfirmDialog>
    </div>
  );
}
