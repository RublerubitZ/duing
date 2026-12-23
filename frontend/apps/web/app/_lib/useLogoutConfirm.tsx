'use client';

import { useState, type ReactNode } from 'react';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { confirmUnsavedBeforeLogout, runAfterOverlayClose } from '@/app/_lib/useUnsavedChangesGuard';
import { hasRecruitmentDraft } from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';

/**
 * 로그아웃 버튼이 서버에 요청하기 전에 사라질 글을 묻는다. 화면에 쓰던 입력은 그 화면의 가드가 묻고,
 * 없으면 다른 화면에서 임시저장한 모집 글(로그아웃이 지운다 — clearOperatorLocalState)을 여기서 묻는다.
 * 소비처는 logoutDialog 를 렌더하고, confirmBeforeLogout 이 false 면 로그아웃하지 않는다.
 */
export function useLogoutConfirm(userId: number | undefined): {
  confirmBeforeLogout: () => Promise<boolean>;
  logoutDialog: ReactNode;
} {
  const [pendingLogout, setPendingLogout] = useState<{ settle: (confirmed: boolean) => void } | null>(null);

  const confirmBeforeLogout = () =>
    confirmUnsavedBeforeLogout(
      hasRecruitmentDraft(userId)
        ? (settle) => runAfterOverlayClose(() => setPendingLogout({ settle }))
        : undefined,
    );

  // 확인 창 엔트리의 회수가 끝난 뒤 답한다(useUnsavedChangesGuard 의 settleLogout 과 같은 이유).
  const settleLogout = (confirmed: boolean) => {
    const settle = pendingLogout?.settle;
    setPendingLogout(null);
    if (settle) runAfterOverlayClose(() => settle(confirmed));
  };

  return {
    confirmBeforeLogout,
    logoutDialog: (
      <ConfirmDialog
        open={pendingLogout !== null}
        title="작성 중이던 모집 글이 있어요"
        description="지금 로그아웃하면 새 모집 작성에 임시저장한 내용이 지워져요."
        confirmLabel="로그아웃"
        onCancel={() => settleLogout(false)}
        onConfirm={() => settleLogout(true)}
      />
    ),
  };
}
