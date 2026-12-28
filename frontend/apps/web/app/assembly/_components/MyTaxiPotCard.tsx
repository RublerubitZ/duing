'use client';

import { useEffect, useRef, useState } from 'react';

import { useCancelTaxiPotMutation, useCancelTaxiSponsorshipMutation } from '@duing/hooks';
import type { MyTaxiPot } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { OpenChatLink } from './OpenChatLink';
import { TaxiPotRoute } from './TaxiPotRoute';

export const SPONSORED_TAXI_POT_HEADING_ID = 'sponsored-taxi-pot';

type Props = {
  taxiPot: MyTaxiPot;
  /** 출발이 지났으면 취소를 감춘다(링크는 출발 뒤 1시간까지 볼 수 있다). */
  hasDeparted: boolean;
};

/** 재학생에게는 내가 올린 택시팟, 졸업생에게는 내가 후원한 택시팟. */
export function MyTaxiPotCard({ taxiPot, hasDeparted }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const cancelPotMutation = useCancelTaxiPotMutation();
  const cancelSponsorshipMutation = useCancelTaxiSponsorshipMutation();
  const { addToast } = useToast();
  const isCreator = taxiPot.role === 'CREATOR';
  const isMatched = taxiPot.status === 'MATCHED';
  const cancelMutation = isCreator ? cancelPotMutation : cancelSponsorshipMutation;
  const headingId = isCreator ? 'created-taxi-pot' : SPONSORED_TAXI_POT_HEADING_ID;
  const cancelLabel = isCreator ? '택시팟 취소' : '후원 취소';

  // 재학생이 기다리던 중 매칭되면 목록 아래를 보고 있어도 알 수 있게 토스트로도 알린다.
  const wasMatched = useRef(isMatched);
  useEffect(() => {
    if (isMatched && !wasMatched.current) {
      addToast('매칭됐어요. 내가 올린 택시팟에서 오픈채팅을 열어 주세요.');
    }
    wasMatched.current = isMatched;
  }, [isMatched, addToast]);

  const closeConfirm = () => {
    setConfirmOpen(false);
    cancelMutation.reset();
  };
  const cancel = () => {
    cancelMutation.mutate(taxiPot.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        addToast(isCreator ? '택시팟을 취소했어요.' : '후원을 취소했어요.');
      },
    });
  };

  return (
    <section aria-labelledby={headingId} className="card border border-ink p-5">
      {/* 폴링으로 매칭이 도착하면 읽어 준다 — 기다리는 동안에도 같은 영역을 둔다. */}
      <div role="status" className="mb-4">
        <p className="text-[13px] font-semibold text-charcoal-3">
          {isCreator ? '내가 올린 택시팟' : '내가 후원한 택시팟'}
        </p>
        <h2 id={headingId} tabIndex={-1} className="mt-1 text-[22px] outline-none">
          {isMatched ? '매칭됐어요' : hasDeparted ? '출발 시간이 지났어요' : '졸업생을 기다리고 있어요'}
        </h2>
        {isCreator && isMatched && taxiPot.sponsorName && (
          // ph-no-capture — 상대 이름이 화면 자동 수집에 실리지 않게 한다.
          <p className="ph-no-capture mt-1 text-[16px] font-semibold text-ink [overflow-wrap:anywhere]">
            {taxiPot.sponsorName}님이 후원해요
          </p>
        )}
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">{guide({ isCreator, isMatched, hasDeparted })}</p>
      </div>
      <TaxiPotRoute taxiPot={taxiPot} />
      {isMatched && hasDeparted && (
        <p className="mt-2 text-[13px] text-charcoal-3">오픈채팅 링크는 출발 뒤 1시간까지 볼 수 있어요.</p>
      )}
      <div className="mt-4 flex flex-col gap-2">
        <OpenChatLink url={taxiPot.openChatUrl} isMatched={isMatched} />
        {!hasDeparted && (
          <button type="button" onClick={() => setConfirmOpen(true)} className="btn btn-danger-quiet min-h-11">
            {cancelLabel}
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={isCreator ? '택시팟을 취소할까요?' : '후원을 취소할까요?'}
        description={
          !isCreator
            ? '다른 졸업생이 후원할 수 있게 글이 다시 열려요. 오픈채팅으로 먼저 알려 주세요.'
            : isMatched
              ? '후원하는 졸업생의 화면에서도 사라져요. 오픈채팅으로 먼저 알려 주세요.'
              : '목록에서 사라지고 되돌릴 수 없어요.'
        }
        confirmLabel={cancelLabel}
        isPending={cancelMutation.isPending}
        errorMessage={
          cancelMutation.isError
            ? (extractErrorMessage(cancelMutation.error) ?? '취소하지 못했어요. 잠시 후 다시 시도해 주세요.')
            : null
        }
        onConfirm={cancel}
        onCancel={closeConfirm}
      />
    </section>
  );
}

function guide({
  isCreator,
  isMatched,
  hasDeparted,
}: {
  isCreator: boolean;
  isMatched: boolean;
  hasDeparted: boolean;
}): string {
  if (isMatched) {
    return isCreator
      ? '카카오톡 오픈채팅에서 만날 곳과 택시비를 정해 주세요.'
      : '이 브라우저를 닫기 전에 채팅방에 들어가 주세요. 만날 곳과 택시비는 채팅에서 정하면 돼요.';
  }
  if (hasDeparted) return '후원한 졸업생이 없었어요. 새 택시팟을 올릴 수 있어요.';
  return '매칭되면 상대에게 이 링크가 공개돼요. 이 화면을 열어 두면 매칭됐을 때 바로 알려 드려요.';
}
