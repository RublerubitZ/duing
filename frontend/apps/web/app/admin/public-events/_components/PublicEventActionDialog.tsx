'use client';

import { useState } from 'react';
import { useChangePublicEventHiddenMutation, useDeletePublicEventMutation } from '@duing/hooks';
import type { AdminPublicEvent } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ModerationReasonField } from '@/app/_components/ModerationReasonField';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';

import { reasonHintFor } from '../_lib/publicEventModeration';

const COPY = {
  hide: {
    title: '공개를 내릴까요?',
    confirmLabel: '공개 내리기',
    description: '행사 목록·상세·캘린더에서 사라져요. 부원에게는 부원 일정으로 그대로 보여요.',
  },
  restore: {
    title: '다시 공개할까요?',
    confirmLabel: '다시 공개',
    description: '동아리가 공개를 켜 두었다면 행사 목록과 상세에 다시 보여요.',
  },
  delete: {
    title: '행사를 지울까요?',
    confirmLabel: '삭제',
    description: "부원 일정에서도 사라지고 되돌릴 수 없어요. 밖에서만 안 보이게 하려면 '공개 내리기' 를 써 주세요.",
  },
} as const;

type Props = {
  action: keyof typeof COPY;
  event: AdminPublicEvent;
  onClose: () => void;
};

/** 내리기·다시 공개·삭제 확인 창. 실패하면(다른 관리자가 먼저 처리한 409 포함) 닫지 않고 이유를 남긴다. */
export function PublicEventActionDialog({ action, event, onClose }: Props) {
  const [reason, setReason] = useState('');
  const changeHidden = useChangePublicEventHiddenMutation();
  const deleteEvent = useDeletePublicEventMutation();
  const mutation = action === 'delete' ? deleteEvent : changeHidden;
  const copy = COPY[action];

  const confirm = () => {
    const eventId = event.id;
    const trimmedReason = reason.trim();
    if (action === 'delete') {
      deleteEvent.mutate({ eventId, reason: trimmedReason }, { onSuccess: onClose });
      return;
    }
    changeHidden.mutate(
      { eventId, payload: action === 'hide' ? { hidden: true, reason: trimmedReason } : { hidden: false } },
      { onSuccess: onClose },
    );
  };

  return (
    <ConfirmDialog
      open
      title={copy.title}
      description={<><strong className="text-ink">{event.title}</strong> · {event.clubName}<br />{copy.description}</>}
      confirmLabel={copy.confirmLabel}
      confirmVariant={action === 'restore' ? 'primary' : 'danger'}
      isPending={mutation.isPending}
      errorMessage={mutation.isError ? (extractErrorMessage(mutation.error) ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') : null}
      confirmDisabled={action !== 'restore' && reason.trim() === ''}
      onConfirm={confirm}
      onCancel={onClose}
    >
      {action !== 'restore' && (
        <ModerationReasonField value={reason} onChange={setReason} hint={reasonHintFor(action, event.clubActive)} />
      )}
    </ConfirmDialog>
  );
}
