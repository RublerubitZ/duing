'use client';

import { useState } from 'react';

import { ApiError } from '@duing/api';
import type { InterviewRoundDetail } from '@duing/types';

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
import { ButtonSpinner } from '@/components/loading/Spinner';

import { assignedMembers, formatDayRange, remainingMembers, type ScheduleDay } from '../_lib/roundProgress';

type Props = {
  detail: InterviewRoundDetail;
  days: ScheduleDay[];
  /** 저장하고 새 상세를 받을 때까지 기다린다 — 실패하면 거절된다. */
  onSaveLocation: (location: string) => Promise<void>;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
  errorMessage: string | null;
};

/** 모바일 확정 시트 — 누구에게 알림이 가고 누가 빠지는지 먼저 보인다. 숫자는 늘 지금 상세로 센다. */
export function RoundConfirmSheet({ detail, days, onSaveLocation, onConfirm, onCancel, isPending, errorMessage }: Props) {
  const doubleTapGuard = useDoubleTapGuard();
  // null = 고치는 중이 아님
  const [locationDraft, setLocationDraft] = useState<string | null>(null);
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const { location } = detail;
  const assignedCount = assignedMembers(detail).length;
  const remainingCount = remainingMembers(detail).length;
  const isBusy = isPending || isSavingLocation;
  // 서버는 빈 장소를 '바꾸지 않음'으로 읽는다 — 지워지지 않으니 저장을 잠근다.
  const newLocation = locationDraft?.trim() ?? '';

  const closeLocationForm = () => {
    setLocationDraft(null);
    setLocationError(null);
  };

  const saveLocation = async () => {
    setIsSavingLocation(true);
    setLocationError(null);
    try {
      await onSaveLocation(newLocation);
      closeLocationForm();
    } catch (saveError) {
      setLocationError(saveError instanceof ApiError ? saveError.message : '장소를 저장하지 못했습니다.');
    } finally {
      setIsSavingLocation(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isBusy) onCancel();
      }}
    >
      <DialogContent
        className={cn('max-w-sm', MOBILE_SHEET_DIALOG_CLASS, 'max-md:overflow-y-auto')}
        data-bottom-bar=""
        busy={isBusy}
        {...doubleTapGuard}
      >
        <DialogHeader>
          <DialogTitle className="break-keep text-lg">면접 일정을 확정할까요?</DialogTitle>
        </DialogHeader>

        <div className="text-[13px] text-charcoal-2">
          {locationDraft === null ? (
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 break-keep [overflow-wrap:anywhere]">
                <span className="block text-charcoal-3">장소</span>
                <span className="block text-[15px] font-semibold text-ink-deep">{location || '아직 없음'}</span>
              </p>
              <button
                type="button"
                aria-label="장소 고치기"
                onClick={() => setLocationDraft(location ?? '')}
                disabled={isBusy}
                className="-mr-2 min-h-11 shrink-0 rounded-md px-2 font-semibold text-ink underline decoration-sage underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-50"
              >
                고치기
              </button>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (newLocation !== '' && !isBusy) void saveLocation();
              }}
            >
              <label htmlFor="round-confirm-location" className="block text-sm font-medium text-charcoal-2">
                장소
              </label>
              <input
                id="round-confirm-location"
                autoFocus
                value={locationDraft}
                onChange={(event) => setLocationDraft(event.target.value)}
                maxLength={200}
                readOnly={isBusy}
                className="mt-1 min-h-11 w-full rounded-md border border-field bg-paper px-3 py-1.5 text-sm text-charcoal transition-colors focus-visible:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              {locationError && (
                <p role="alert" className="mt-1.5 break-keep text-coral-deep">
                  {locationError}
                </p>
              )}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  aria-label="장소 고치기 취소"
                  onClick={closeLocationForm}
                  disabled={isBusy}
                  className="btn btn-ghost btn-sm"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isBusy || newLocation === ''}
                  className="btn btn-secondary btn-sm disabled:opacity-50"
                >
                  {isSavingLocation && <ButtonSpinner />}저장
                </button>
              </div>
            </form>
          )}
          <div className="mt-1.5 break-keep">
            {!location && <p>{"적지 않으면 지원자에게 '미정'으로 보입니다"}</p>}
            <p>확정한 뒤에는 장소를 고칠 수 없습니다</p>
          </div>
        </div>

        <ul className="space-y-2">
          <Outcome
            count={assignedCount}
            title="일정 확정 알림이 갑니다"
            note={formatDayRange(days)}
            className="bg-sage-mist"
          />
          {remainingCount > 0 && (
            <Outcome
              count={remainingCount}
              title="이 라운드에서 빠지고 대기열로 돌아갑니다"
              note="알림이 가지 않으니 다음 라운드에서 부르거나 따로 연락해 주세요"
              className="bg-graysoft"
            />
          )}
        </ul>

        <DialogDescription className="break-keep text-[13px] text-charcoal-2">
          {assignedCount === 0
            ? '시간이 정해진 사람이 없어 확정할 수 없습니다.'
            : '보낸 뒤에는 라운드를 취소할 수 없고, 한 사람씩 시간만 바꿀 수 있습니다.'}
        </DialogDescription>

        {errorMessage && (
          <div role="alert" className="rounded-md border border-coral/20 bg-coral/5 px-3 py-2 text-sm text-coral-deep">
            {errorMessage}
          </div>
        )}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isBusy} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy || locationDraft !== null || assignedCount === 0}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}
            {assignedCount}명에게 알리기
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">
          {isPending ? '면접 일정 확정 중' : isSavingLocation ? '장소 저장 중' : null}
        </span>
      </DialogContent>
    </Dialog>
  );
}

type OutcomeProps = { count: number; title: string; note: string; className: string };

/** 확정하면 몇 명에게 무슨 일이 일어나는지 한 칸. */
function Outcome({ count, title, note, className }: OutcomeProps) {
  return (
    <li
      className={cn(
        'grid grid-cols-[3.875rem_minmax(0,1fr)] gap-2.5 break-keep rounded-md px-4 py-3.5 forced-colors:border',
        className,
      )}
    >
      <span className="text-xl font-bold tracking-tight tabular-nums text-ink-deep">{count}명</span>{' '}
      <span>
        <span className="block text-sm font-semibold text-ink-deep">{title}</span>{' '}
        <span className="mt-0.5 block text-[13px] text-charcoal-2">{note}</span>
      </span>
    </li>
  );
}
