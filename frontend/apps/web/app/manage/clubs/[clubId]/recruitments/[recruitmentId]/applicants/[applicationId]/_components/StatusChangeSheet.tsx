'use client';

import { cn } from '@/app/_lib/cn';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { SheetDialogContent } from '@/app/_components/SheetDialog';
import { Dialog } from '@/components/ui/dialog';

import type { NextStatus } from '../../_components/applicationStatusTransitions';

type Props = {
  applicantName: string;
  transitions: NextStatus[];
  /** 마감된 모집의 안내 — 왜 항목이 둘뿐인지. */
  notice: string | null;
  isPending: boolean;
  onSelect: (targetStatus: NextStatus) => void;
  onClose: () => void;
};

/** 고르기 전에 결과를 알 수 있게 상태마다 무엇이 일어나는지 적는다. */
const ITEM_TEXT: Record<NextStatus, { label: string; result: string }> = {
  INTERVIEW_PENDING: {
    label: '면접 대상으로 선정',
    result: '면접 라운드에 넣을 수 있고, 지원자에게도 보여요',
  },
  ON_HOLD: { label: '보류', result: '지원자에게는 보이지 않아요' },
  ACCEPTED: { label: '합격', result: '결과가 반영되고 동아리 회원으로 자동 등록돼요' },
  REJECTED: { label: '불합격', result: '결과가 반영되고 되돌릴 수 없어요' },
};

/** 모바일 지원자 상세의 상태 변경 시트 — 열릴 때만 마운트한다(두 번 두드리기 막기가 마운트에 기댄다). */
export function StatusChangeSheet({
  applicantName,
  transitions,
  notice,
  isPending,
  onSelect,
  onClose,
}: Props) {
  useDoubleTapGuard();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <SheetDialogContent
        title={`${applicantName} 상태 변경`}
        description={notice ?? '바꿀 상태를 고르세요.'}
        descriptionClassName={notice ? undefined : 'sr-only'}
        busy={isPending}
      >
        <ul className="-mx-3">
          {transitions.map((targetStatus) => (
            <li key={targetStatus}>
              <button
                type="button"
                disabled={isPending}
                onClick={() => onSelect(targetStatus)}
                className="block min-h-14 w-full rounded-md px-3 py-2.5 text-left outline-none hover:bg-graysoft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink disabled:opacity-50"
              >
                <span
                  className={cn(
                    'block text-[15px] font-semibold',
                    targetStatus === 'REJECTED' ? 'text-danger' : 'text-ink-deep',
                  )}
                >
                  {ITEM_TEXT[targetStatus].label}
                </span>{' '}
                <span className="mt-0.5 block break-keep text-[13px] text-charcoal-2">
                  {ITEM_TEXT[targetStatus].result}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </SheetDialogContent>
    </Dialog>
  );
}
