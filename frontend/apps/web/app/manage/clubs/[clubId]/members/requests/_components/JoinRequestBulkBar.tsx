'use client';

import { ButtonSpinner } from '@/components/loading/Spinner';

type Props = {
  selectedCount: number;
  pending: boolean;
  error: string | null;
  onApprove: () => void;
  onClear: () => void;
};

/** 모바일(768px 미만)에서 고르면 나타나는 아래 고정 바 — 목록을 다시 올라가지 않고 승인한다. */
export function JoinRequestBulkBar({ selectedCount, pending, error, onApprove, onClear }: Props) {
  return (
    <div
      role="region"
      aria-label="가입 요청 일괄 작업"
      data-bottom-bar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper px-4 pb-[env(safe-area-inset-bottom)]"
    >
      {error && (
        <p role="alert" className="pt-3 text-sm text-coral-deep">
          {error}
        </p>
      )}
      <div className="flex items-center gap-1 py-3">
        <p className="text-sm font-semibold text-ink-deep">{selectedCount}명 선택</p>
        <button type="button" onClick={onClear} className="btn btn-ghost btn-sm min-h-11">
          선택 해제
        </button>
        <button type="button" onClick={onApprove} disabled={pending} className="btn btn-primary btn-sm ml-auto min-h-11">
          {pending && <ButtonSpinner />}
          선택 승인
        </button>
      </div>
    </div>
  );
}
