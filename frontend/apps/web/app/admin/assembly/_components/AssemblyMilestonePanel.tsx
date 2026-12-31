'use client';

import { useState } from 'react';
import { useCreateAdminAssemblyPostMutation } from '@duing/hooks';
import type { AdminAssemblyPost } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { CLOSED_NOTICE_TITLE, OPENED_NOTICE_TITLE } from '@/app/assembly/_lib/assemblyProgress';
import { formatAssemblyDateTime, toKstInputValue } from '@/app/assembly/_lib/assemblyView';
import { INPUT_CLASS, PanelCard } from './assemblyUi';

const MILESTONES = {
  OPENED: {
    noticeTitle: OPENED_NOTICE_TITLE,
    description:
      '의장이 개회를 선언하면 공지해 주세요. 그 전까지 총회 화면은 정족수를 채워도 ‘개회 대기’로 보입니다.',
    timeLabel: '개회를 선언한 시각',
    bodySuffix: '개회를 선언했습니다.',
  },
  CLOSED: {
    noticeTitle: CLOSED_NOTICE_TITLE,
    description:
      '공지하면 총회 화면의 진행 단계가 ‘폐회’로 바뀌고, 집으로 가는 길 택시팟이 맨 위에 나옵니다.',
    timeLabel: '폐회한 시각',
    bodySuffix: '학생총회를 마쳤습니다.',
  },
} as const;

/** 개회 선언·폐회를 시각과 함께 공지한다 — 총회 화면은 이 공지로 진행 단계를 바꾼다. */
export function AssemblyMilestonePanel({
  milestone,
  notices,
}: {
  milestone: keyof typeof MILESTONES;
  notices: AdminAssemblyPost[];
}) {
  const { noticeTitle, description, timeLabel, bodySuffix } = MILESTONES[milestone];
  const createMutation = useCreateAdminAssemblyPostMutation();
  const { addToast } = useToast();
  const [isConfirming, setIsConfirming] = useState(false);
  const [announcedAt, setAnnouncedAt] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const notice = notices.find(({ title }) => title === noticeTitle);
  const inputId = `assembly-milestone-${milestone}`;

  const open = () => {
    setAnnouncedAt(toKstInputValue(new Date()));
    setIsConfirming(true);
  };

  const close = () => {
    setIsConfirming(false);
    setErrorMessage(null);
  };

  const announce = () => {
    setErrorMessage(null);
    createMutation.mutate(
      {
        type: 'NOTICE',
        title: noticeTitle,
        body: `${formatAssemblyDateTime(announcedAt)}에 ${bodySuffix}`,
        visible: true,
      },
      {
        onSuccess: () => {
          close();
          addToast(`‘${noticeTitle}’ 공지를 올렸어요.`);
        },
        onError: (error) =>
          setErrorMessage(extractErrorMessage(error) ?? '공지하지 못했어요. 다시 시도해주세요.'),
      },
    );
  };

  return (
    <PanelCard title={noticeTitle} description={description}>
      {notice ? (
        <p className="break-keep text-[14px] text-charcoal">
          {notice.visible
            ? `${notice.body} 시각을 고치거나 되돌리려면 ‘공지·FAQ’에서 이 공지의 본문을 수정하거나 숨겨 주세요. 제목은 그대로 두어야 합니다.`
            : '공지가 숨겨져 있습니다. ‘공지·FAQ’에서 다시 보이게 할 수 있습니다.'}
        </p>
      ) : (
        <button type="button" onClick={open} className="btn btn-secondary min-h-11">
          {noticeTitle} 공지하기
        </button>
      )}
      <ConfirmDialog
        open={isConfirming}
        title={`${noticeTitle} 공지를 올릴까요?`}
        description="아래 시각으로 공지가 바로 올라갑니다."
        confirmLabel="공지하기"
        confirmVariant="primary"
        confirmDisabled={announcedAt === ''}
        isPending={createMutation.isPending}
        busyLabel={`${noticeTitle} 공지 중`}
        errorMessage={errorMessage}
        onCancel={close}
        onConfirm={announce}
      >
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold text-ink">
          {timeLabel}
        </label>
        <input
          id={inputId}
          type="datetime-local"
          value={announcedAt}
          disabled={createMutation.isPending}
          onChange={(event) => setAnnouncedAt(event.target.value)}
          className={INPUT_CLASS}
        />
      </ConfirmDialog>
    </PanelCard>
  );
}
