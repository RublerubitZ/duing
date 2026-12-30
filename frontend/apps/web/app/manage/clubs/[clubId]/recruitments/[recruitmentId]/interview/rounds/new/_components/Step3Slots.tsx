'use client';

import { useId, useRef, useState } from 'react';

import { ApiError } from '@duing/api';
import {
  useInterviewRoundDetailQuery,
  useCreateRoundSlotsMutation,
  useDeleteRoundSlotMutation,
} from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import type { InterviewRoundDetailSlot } from '@duing/types';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { formatSlotRange } from '@/components/interview/_utils/localDateTime';
import { MultiDaySlotForm } from '@/components/interview/MultiDaySlotForm';
import { SeatCheck } from '@/components/interview/SeatCheck';
import { SlotPatternForm } from '@/components/interview/SlotPatternForm';
import type { RoundSlotEntry } from '@/components/interview/_utils/generateSlotsFromPattern';
import {
  EMPTY_MULTI_DAY_SLOT_INPUT,
  MAX_SLOTS_PER_REQUEST,
  type MultiDaySlotInput,
  planMultiDaySlots,
  seatCount,
  withoutExisting,
  withoutPastDates,
} from '@/components/interview/_utils/slotPlan';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { WizardFooter } from './WizardFooter';

// Step3: 슬롯 등록
// SlotPatternForm(패턴 입력, 모바일은 여러 날을 고르는 MultiDaySlotForm) → useCreateRoundSlotsMutation → detailQuery.data.slots 표시.
// 행별 [삭제] → useDeleteRoundSlotMutation. 삭제 409 메시지 noisy 노출.

type Props = {
  roundId: number;
  onNext: () => void;
};

const createErrorText = (error: Error) =>
  error instanceof ApiError ? error.message : '슬롯 생성 중 오류가 발생했습니다.';

export function Step3Slots({ roundId, onNext }: Props) {
  const { addToast } = useToast();
  const isBelowMd = useIsBelowMd();
  const detailQuery = useInterviewRoundDetailQuery(roundId, { enabled: true });
  const createSlotsMutation = useCreateRoundSlotsMutation(roundId);
  const deleteSlotMutation = useDeleteRoundSlotMutation(roundId);

  const detail = detailQuery.data;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailure = useLoadFailure(detailQuery, headingRef);
  const slots = detail?.slots ?? [];
  // 슬롯 삭제는 되돌릴 수 없다 — 확인받는 동안 대상 슬롯을 들고 있는다.
  const [deleteTargetSlot, setDeleteTargetSlot] = useState<InterviewRoundDetailSlot | null>(null);

  // 실패는 아래에 mutation 상태로 그린다 — mutateAsync 로 던지면 받는 곳이 없어 처리되지 않은 거절이 된다.
  const handleGenerate = (generated: RoundSlotEntry[]) => {
    createSlotsMutation.mutate({ slots: generated });
  };
  const createErrorMessage = createSlotsMutation.isError ? createErrorText(createSlotsMutation.error) : null;

  // 모바일 폼의 값은 여기서 든다 — 폰을 돌려 폼이 바뀌어도 고른 날이 남는다.
  const multiDayFormId = useId();
  const [multiDayInput, setMultiDayInput] = useState(EMPTY_MULTI_DAY_SLOT_INPUT);
  const [isCreating, setIsCreating] = useState(false);
  const [isProblemShown, setIsProblemShown] = useState(false);
  const [listErrorMessage, setListErrorMessage] = useState<string | null>(null);
  const [tapGuardKey, setTapGuardKey] = useState(0);
  const upcomingInput = withoutPastDates(multiDayInput, todayKstDateString(new Date()));
  const plan = planMultiDaySlots(upcomingInput, slots);
  const isOverLimit = plan.slots.length > MAX_SLOTS_PER_REQUEST;
  const canCreateMultiDay = isBelowMd && (upcomingInput.dates.length > 0 || slots.length === 0);

  const multiDayErrorMessage = isOverLimit
    ? '한 번에 500개까지 만들 수 있습니다. 날이나 시간을 줄여 주세요.'
    : (isProblemShown ? plan.problem : null) ?? listErrorMessage ?? createErrorMessage;

  /** 고른 시간이 모두 목록에 있게 되면 참. 실패한 까닭은 폼 아래에 그린다. */
  const createMissingSlots = async (requestInput: MultiDaySlotInput): Promise<boolean> => {
    // 앞선 요청이 응답만 잃고 만들어졌거나 다른 운영진이 만들었을 수 있어, 보낼 것은 늘 새 목록으로 정한다.
    const latest = await detailQuery.refetch();
    setListErrorMessage(latest.isError ? createErrorText(latest.error) : null);
    if (!latest.isSuccess) return false;
    const { slots: missingSlots } = planMultiDaySlots(requestInput, latest.data.slots);
    if (missingSlots.length === 0) {
      createSlotsMutation.reset();
      return true;
    }

    try {
      await createSlotsMutation.mutateAsync({ slots: missingSlots });
    } catch {
      // 만들어졌는데 응답만 잃었을 수 있어, 보낸 시간이 모두 목록에 있으면 만든 것으로 친다(훅이 시작한 다시 받기에 붙는다).
      const refreshed = await detailQuery.refetch({ cancelRefetch: false });
      const isCreated = withoutExisting(missingSlots, refreshed.data?.slots ?? []).length === 0;
      if (isCreated) createSlotsMutation.reset();
      return isCreated;
    }
    const refreshed = await detailQuery.refetch({ cancelRefetch: false });
    if (refreshed.isError) {
      addToast('면접 시간은 만들었지만 목록을 새로 받지 못했습니다. 화면을 새로고침해 주세요.', { variant: 'error' });
    }
    return true;
  };

  const handleCreateMultiDay = async () => {
    if (isCreating || isOverLimit) return;
    // 화면을 그린 뒤 자정을 넘겼을 수 있어 누른 때의 오늘로 다시 뺀다.
    const requestInput = withoutPastDates(multiDayInput, todayKstDateString(new Date()));
    const { problem } = planMultiDaySlots(requestInput, slots);
    setIsProblemShown(problem !== null);
    if (problem !== null) {
      // 자정이 지나 고른 날이 모두 빠졌으면 이 버튼 자리에 [다음]이 온다.
      setTapGuardKey((key) => key + 1);
      return;
    }

    // 요청과 목록 갱신이 모두 끝날 때까지 잠가 둔다.
    setIsCreating(true);
    const isCreated = await createMissingSlots(requestInput);
    if (isCreated) {
      setMultiDayInput((current) => ({
        ...current,
        dates: current.dates.filter((date) => !requestInput.dates.includes(date)),
      }));
      setTapGuardKey((key) => key + 1);
    }
    setIsCreating(false);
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

  // 한 번도 받지 못했으면 폼을 열지 않는다 — 만들기 실패 뒤의 다시 받기가 로딩으로 폼을 내려 적던 날짜와 시각이 지워진다.
  if (loadFailure.isShown) {
    return (
      <div className="space-y-6 max-md:space-y-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">슬롯 등록</h2>
        <ListLoadError message="면접 시간을 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />
      </div>
    );
  }

  if (detail === undefined) {
    return <LoadingGate label="슬롯 정보 불러오는 중" className="min-h-0 py-8" />;
  }

  return (
    <div className="space-y-6 max-md:space-y-3">
      {/* 끝줄은 상세를 받은 뒤에 나온다 — [라운드 생성]을 이어 두드리던 손이 그 자리에 온 [다음]을 눌러 슬롯 등록을 건너뛰지 않게.
          모바일은 만들고 나면 [만들기] 자리에 [다음]이 와서, 만들 때마다 다시 막는다. */}
      <DoubleTapGuard key={tapGuardKey} />
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">슬롯 등록</h2>

      {isBelowMd ? (
        <>
          <MultiDaySlotForm
            formId={multiDayFormId}
            value={upcomingInput}
            onChange={setMultiDayInput}
            availabilityDeadline={detail?.availabilityDeadline ?? null}
            // 만든 것이 목록에 온 순간에는 방금 만든 시간이 '이미 있는 시간'으로 세어진다.
            skippedCount={isCreating ? 0 : plan.skippedCount}
            // 만드는 동안의 실패는 아직 결론이 아니다 — 응답만 잃었고 실제로는 만들어졌을 수 있다.
            errorMessage={isCreating ? null : multiDayErrorMessage}
            onSubmit={() => void handleCreateMultiDay()}
          />
          {detail && (
            <SeatCheck
              seats={seatCount(slots) + seatCount(plan.slots)}
              memberCount={detail.counts.totalMemberCount}
              dayCount={new Set([...slots, ...plan.slots].map((slot) => slot.startTime.slice(0, 10))).size}
            />
          )}
        </>
      ) : (
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="mb-3 text-xs text-charcoal-3">
            날짜와 시간 범위를 입력하면 면접 시간 단위로 슬롯을 자동 생성합니다.
          </p>
          <SlotPatternForm onGenerate={handleGenerate} isPending={createSlotsMutation.isPending} />
          {createErrorMessage && (
            <div
              role="alert"
              className="mt-2 rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
            >
              {createErrorMessage}
            </div>
          )}
        </div>
      )}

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

      {!isBelowMd && detail && slots.length > 0 && (
        <SeatCheck seats={seatCount(slots)} memberCount={detail.counts.totalMemberCount} onlyWhenShort />
      )}

      <WizardFooter className="flex justify-end pt-4">
        {canCreateMultiDay ? (
          <button
            type="submit"
            form={multiDayFormId}
            disabled={isOverLimit}
            // 보내는 동안은 aria-disabled — 만든 뒤 [다음]으로 바뀌는 같은 버튼에 포커스가 남는다.
            aria-disabled={isCreating || undefined}
            className="inline-flex items-center gap-1.5 rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
          >
            {isCreating && <ButtonSpinner />}
            {seatCount(plan.slots)}자리 만들기
          </button>
        ) : (
          <button
            type="button"
            onClick={onNext}
            className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep"
          >
            다음
          </button>
        )}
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
