'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useDeleteAssemblyVerificationMutation } from '@duing/hooks';
import type { AssemblyVerification } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { toRoute } from '@/app/_lib/route';
import { RIDE_DIRECTION_LABELS } from '../_lib/assemblyView';
import { StaleNotice } from './QueryErrorNotice';

type Props = { verification: AssemblyVerification; isStale: boolean };

/** 신청한 뒤의 상태(대기·승인·거절)와 본인 정보 삭제. */
export function VerificationStatusCard({ verification, isStale }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const deleteMutation = useDeleteAssemblyVerificationMutation();
  const { addToast } = useToast();
  const { direction, status, maskedName, rejectReason } = verification;
  const headingId = `verification-status-${direction}`;

  const closeConfirm = () => {
    setConfirmOpen(false);
    deleteMutation.reset();
  };
  const remove = () => {
    deleteMutation.mutate(direction, {
      onSuccess: () => {
        setConfirmOpen(false);
        addToast('인증 정보를 삭제했어요.');
      },
    });
  };

  return (
    <section aria-labelledby={headingId} className="card p-5 md:p-6">
      {/* 폴링으로 승인·거절이 도착하면 읽어 준다. */}
      <div role="status">
        <p className="text-[13px] font-semibold text-charcoal-3">{RIDE_DIRECTION_LABELS[direction]}</p>
        <h2 id={headingId} className="mt-1 text-[20px]">
          {status === 'APPROVED'
            ? '재학생 인증이 끝났어요'
            : status === 'REJECTED'
              ? '재학생 인증이 거절됐어요'
              : '승인을 기다리고 있어요'}
        </h2>
        {maskedName && <p className="mt-2 text-[14px] text-charcoal-3">{maskedName}</p>}
        {rejectReason && (
          <p className="mt-2 break-keep text-[15px] font-semibold text-coral-deep [overflow-wrap:anywhere]">
            사유: {rejectReason}
          </p>
        )}
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">
          {status === 'APPROVED'
            ? '올린 사진은 삭제됐어요. 이제 이 방향으로 택시팟을 하나 올릴 수 있어요.'
            : status === 'REJECTED'
              ? '아래에서 이 방향을 골라 다시 신청할 수 있어요.'
              : '운영팀이 확인하면 이 화면이 저절로 바뀌어요. 닫았다가 같은 브라우저로 다시 와도 괜찮아요.'}
        </p>
      </div>
      {isStale && <StaleNotice />}
      <div className="mt-4 flex flex-wrap gap-2">
        {status !== 'REJECTED' && (
          <Link
            href={toRoute('/assembly/taxi')}
            className={`btn min-h-11 flex-1 ${status === 'APPROVED' ? 'btn-primary' : 'btn-secondary'}`}
          >
            택시팟 보기
          </Link>
        )}
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          aria-label={`${RIDE_DIRECTION_LABELS[direction]} 내 인증 정보 삭제`}
          className="btn btn-danger-quiet min-h-11"
        >
          내 인증 정보 삭제
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`${RIDE_DIRECTION_LABELS[direction]} 인증 정보를 삭제할까요?`}
        description="이 방향의 이름·학번과 인증 기록이 삭제되고 되돌릴 수 없어요. 택시팟을 올리려면 다시 신청해야 해요."
        isPending={deleteMutation.isPending}
        errorMessage={
          deleteMutation.isError
            ? (extractErrorMessage(deleteMutation.error) ?? '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.')
            : null
        }
        onConfirm={remove}
        onCancel={closeConfirm}
      />
    </section>
  );
}
