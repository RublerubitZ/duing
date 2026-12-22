'use client';

import { useState } from 'react';
import Link from 'next/link';

import { ApiError } from '@duing/api';
import { useClubFeeAccountQuery } from '@duing/hooks';
import type { ClubMember } from '@duing/types';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { clubMemberRoleLabel } from '@/app/_lib/clubMemberRoleLabel';
import { toRoute } from '@/app/_lib/route';

type TransferLeaderDialogProps = {
  target: ClubMember;
  clubId: number;
  clubName: string;
  isPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const fieldCls =
  'w-full rounded-md border border-field bg-paper px-3 py-2 text-sm text-charcoal transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function TransferLeaderDialog({
  target,
  clubId,
  clubName,
  isPending,
  onConfirm,
  onCancel,
}: TransferLeaderDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState('');
  const canConfirm = typed.trim() === clubName;

  // 인계해도 회비 계좌는 그대로라 이전 회장 개인 계좌로 회비가 계속 들어올 수 있다. 등록된 계좌가 없으면(404) 알릴 것이 없다 —
  // 계좌를 지운 뒤에는 캐시의 옛 데이터와 404 가 함께 오므로 404 를 먼저 본다.
  const { data: feeAccount, error: feeAccountError } = useClubFeeAccountQuery(clubId);
  const isFeeAccountMissing = feeAccountError instanceof ApiError && feeAccountError.status === 404;
  const showsFeeAccountNotice =
    step === 1 && !isFeeAccountMissing && (feeAccount !== undefined || feeAccountError !== null);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent
        className="max-h-[85vh] max-w-md overflow-y-auto"
        busy={isPending}
      >
        <DialogHeader>
          <DialogTitle>회장 인계</DialogTitle>
        </DialogHeader>

        {step === 1 ? (
          <>
            <div className="rounded-md border border-line bg-graysoft p-3">
              <p className="text-sm font-medium text-charcoal">{target.name}</p>
              <p className="text-xs text-charcoal-3">
                학번 {target.studentId} · {clubMemberRoleLabel(target.role)}
              </p>
            </div>
            <DialogDescription className="text-sm text-charcoal-2">
              회장을 인계하면 본인은 {clubMemberRoleLabel('OFFICER')}이 됩니다. 되돌릴 수 없습니다.
            </DialogDescription>
            {showsFeeAccountNotice && (
              <div className="rounded-md border border-line p-3 text-sm text-charcoal-2">
                {feeAccount !== undefined && (
                  <p className="break-keep [overflow-wrap:anywhere]">
                    회비 계좌 예금주: <span className="font-medium text-charcoal">{feeAccount.accountHolder}</span>
                  </p>
                )}
                <p className="break-keep">
                  회장이 바뀌어도 회비 계좌는 그대로예요. 본인 명의 계좌라면 새 회장과 상의해 바꿔주세요.
                </p>
                <Link
                  href={toRoute(`/manage/clubs/${clubId}/fees?tab=account`)}
                  className="mt-1 inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-2"
                >
                  회비 계좌 확인하기
                </Link>
              </div>
            )}
            <DialogFooter>
              <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
                취소
              </button>
              <button type="button" onClick={() => setStep(2)} className="btn btn-primary btn-sm">
                다음
              </button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogDescription className="text-sm text-charcoal-2">
              확인을 위해 동아리명 <span className="font-medium text-charcoal">{clubName}</span> 를 그대로 입력해주세요.
            </DialogDescription>
            <input
              type="text"
              aria-label="동아리명 입력 확인"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={clubName}
              disabled={isPending}
              className={fieldCls}
            />
            <DialogFooter>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setTyped('');
                }}
                disabled={isPending}
                className="btn btn-ghost btn-sm"
              >
                이전
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={!canConfirm || isPending}
                className="btn btn-sm btn-danger disabled:opacity-50"
              >
                {isPending && <ButtonSpinner />}인계
              </button>
            </DialogFooter>
          </>
        )}
        {/* 회비 계좌 안내는 창이 열린 뒤에 나타나므로 스크린리더에 따로 알린다. */}
        <span role="status" className="sr-only">
          {isPending ? '회장 인계 중' : showsFeeAccountNotice ? '회비 계좌를 확인해주세요' : null}
        </span>
      </DialogContent>
    </Dialog>
  );
}
