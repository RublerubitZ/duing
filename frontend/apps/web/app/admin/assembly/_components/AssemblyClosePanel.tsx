'use client';

import { useState } from 'react';
import { useCreateAdminAssemblyPostMutation } from '@duing/hooks';
import type { AdminAssemblyPost } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { CLOSED_NOTICE_TITLE } from '@/app/assembly/_lib/assemblyProgress';
import { formatAssemblyDateTime, toKstInputValue } from '@/app/assembly/_lib/assemblyView';
import { PanelCard } from './assemblyUi';

/** 폐회 공지 — 올리면 진행 단계가 '폐회'가 되고 귀가 안내가 맨 위로 온다. */
export function AssemblyClosePanel({ notices }: { notices: AdminAssemblyPost[] }) {
  const createMutation = useCreateAdminAssemblyPostMutation();
  const { addToast } = useToast();
  const [isConfirming, setIsConfirming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const closedNotice = notices.find(({ title }) => title === CLOSED_NOTICE_TITLE);

  const close = () => {
    setIsConfirming(false);
    setErrorMessage(null);
  };

  const announce = () => {
    setErrorMessage(null);
    const closedAt = formatAssemblyDateTime(toKstInputValue(new Date()));
    createMutation.mutate(
      {
        type: 'NOTICE',
        title: CLOSED_NOTICE_TITLE,
        body: `${closedAt}에 학생총회를 마쳤습니다.`,
        visible: true,
      },
      {
        onSuccess: () => {
          close();
          addToast('폐회를 공지했어요.');
        },
        onError: (error) =>
          setErrorMessage(extractErrorMessage(error) ?? '공지하지 못했어요. 다시 시도해주세요.'),
      },
    );
  };

  return (
    <PanelCard
      title="폐회"
      description="공지하면 총회 화면의 진행 단계가 ‘폐회’로 바뀌고, 집으로 가는 길 택시팟이 맨 위에 나옵니다."
    >
      {closedNotice ? (
        <p className="break-keep text-[14px] text-charcoal">
          {closedNotice.visible
            ? '폐회를 공지했습니다. 되돌리려면 ‘공지·FAQ’에서 이 공지를 숨겨 주세요.'
            : '폐회 공지가 숨겨져 있습니다. ‘공지·FAQ’에서 다시 보이게 할 수 있습니다.'}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setIsConfirming(true)}
          className="btn btn-secondary min-h-11"
        >
          폐회 공지하기
        </button>
      )}
      <ConfirmDialog
        open={isConfirming}
        title="폐회를 공지할까요?"
        description="지금 시각으로 공지가 바로 올라갑니다."
        confirmLabel="공지하기"
        confirmVariant="primary"
        isPending={createMutation.isPending}
        busyLabel="폐회 공지 중"
        errorMessage={errorMessage}
        onCancel={close}
        onConfirm={announce}
      />
    </PanelCard>
  );
}
