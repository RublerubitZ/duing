'use client';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { ButtonSpinner } from '@/components/loading/Spinner';

import type { NextStatus } from '../../_components/applicationStatusTransitions';

// 스펙 §5-3 — 운영진 지원자 상세의 단건 상태 변경 확인 모달. 되돌릴 수 없고 지원자에게 보이는 상태(면접 대상·합격·불합격)만 거친다.
// ON_HOLD 는 다음에 고를 수 있는 상태를 줄이지 않고 지원자에게 보이지 않아 StatusActionBar 에서 확인 없이 즉시 처리한다.
// 골격(취소 정책·isPending 가드)은 BulkConfirmDialog 와 동일하게 유지.

/** 확인을 거치는 상태 — 보류를 뺀 전부. */
export type ConfirmedStatus = Exclude<NextStatus, 'ON_HOLD'>;

type Props = {
  targetStatus: ConfirmedStatus;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const TITLE: Record<ConfirmedStatus, string> = {
  INTERVIEW_PENDING: '면접 대상으로 선정하시겠습니까?',
  ACCEPTED: '합격 처리하시겠습니까?',
  REJECTED: '불합격 처리하시겠습니까?',
};

const DESCRIPTION: Record<ConfirmedStatus, string> = {
  INTERVIEW_PENDING: '선정하면 지원자에게 면접 대상으로 표시됩니다. 되돌릴 수 없습니다.',
  ACCEPTED: '합격 처리 후에는 지원자에게 결과가 반영되며, 동아리 회원으로 자동 등록됩니다.',
  REJECTED: '불합격 처리 후에는 지원자에게 결과가 반영됩니다. 되돌릴 수 없습니다.',
};

const CONFIRM_LABEL: Record<ConfirmedStatus, string> = {
  INTERVIEW_PENDING: '면접 대상 선정',
  ACCEPTED: '합격 처리',
  REJECTED: '불합격 처리',
};

// 불합격만 위험(danger), 나머지는 기본(ink) — BulkConfirmDialog 와 같은 정책.
// coral 직접 칠은 흰 글자 대비 3.12:1 로 AA 미달이라 danger 토큰(btn-danger)으로 통일한다.
const CONFIRM_BUTTON_CLASS: Record<ConfirmedStatus, string> = {
  INTERVIEW_PENDING: 'btn btn-primary btn-sm min-h-11 disabled:opacity-50',
  ACCEPTED: 'btn btn-primary btn-sm min-h-11 disabled:opacity-50',
  REJECTED: 'btn btn-danger btn-sm min-h-11 disabled:opacity-50',
};

export function StatusConfirmDialog({ targetStatus, isPending, onConfirm, onCancel }: Props) {
  const doubleTapGuard = useDoubleTapGuard();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent
        className="max-w-sm max-md:w-[calc(100%-2rem)]"
        busy={isPending}
        data-bottom-bar=""
        {...doubleTapGuard}
      >
        <DialogHeader>
          <DialogTitle>{TITLE[targetStatus]}</DialogTitle>
          <DialogDescription className="max-md:text-[13px]">
            {DESCRIPTION[targetStatus]}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="btn btn-ghost btn-sm min-h-11"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className={CONFIRM_BUTTON_CLASS[targetStatus]}
          >
            {isPending && <ButtonSpinner />}
            {CONFIRM_LABEL[targetStatus]}
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? '지원 상태 변경 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
