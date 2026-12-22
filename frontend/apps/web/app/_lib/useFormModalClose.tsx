'use client';

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useBackDismiss } from '@/app/_lib/backDismiss';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';

type Options = {
  /** 저장하지 않은 입력이 있는가 — 있으면 닫기 전에 묻는다. */
  isDirty: boolean;
  /** 저장 요청이 진행 중인가 — 닫으면 실패를 알 수 없고 글도 사라지므로 그동안은 닫지 않는다. */
  isSaving: boolean;
  onClose: () => void;
};

/**
 * 글을 쓰는 창(직접 그린 모달)의 닫기 — 취소 버튼·바깥 클릭·Esc·뒤로가기를 requestClose 하나로 모은다. 새로고침은
 * useUnsavedChangesGuard 가 묻는다. 저장에 성공해 닫을 때는 onClose 를 직접 부른다.
 * 소비처는 overlayProps 를 바깥 요소에 펼치고, closeDialogs 를 트리 어딘가에 렌더한다(확인 창은 포털이라 안쪽에 두어도 바깥 클릭으로 읽히지 않는다).
 */
export function useFormModalClose({ isDirty, isSaving, onClose }: Options): {
  requestClose: () => void;
  overlayProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onClick: (event: MouseEvent<HTMLElement>) => void;
  };
  closeDialogs: ReactNode;
} {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [refusedBackCount, setRefusedBackCount] = useState(0);
  const pressedOverlayRef = useRef(false);
  const wasConfirmOpenOnKeyDownRef = useRef(false);
  const focusBeforeConfirmRef = useRef<Element | null>(null);
  const { leaveDialog } = useUnsavedChangesGuard(isDirty);

  const openConfirm = () => {
    focusBeforeConfirmRef.current = document.activeElement;
    setIsConfirmOpen(true);
  };

  const requestClose = () => {
    if (isSaving) return;
    if (isDirty) openConfirm();
    else onClose();
  };

  // 뒤로가기를 거부하면 훅이 창의 히스토리 엔트리를 다시 쌓는다.
  useBackDismiss(true, () => {
    if (!isSaving && isDirty) setRefusedBackCount((count) => count + 1);
    else requestClose();
  });
  // 확인 창은 그다음 커밋에서 연다 — 같은 커밋이면 자식인 확인 창의 엔트리가 먼저 쌓여, 다음 뒤로가기가 확인 창 대신 이 창을 집는다.
  useEffect(() => {
    if (refusedBackCount > 0) openConfirm();
  }, [refusedBackCount]);

  // 확인 창을 닫은 Esc 로 곧바로 다시 묻지 않는다 — Radix 가 닫기 전(window capture)에 확인 창이 떠 있었는지 적어 둔다.
  // defaultPrevented 로는 가릴 수 없다: 본문 에디터(ProseMirror)도 Esc 를 preventDefault 한다.
  useEffect(() => {
    const onKeyDownCapture = () => {
      wasConfirmOpenOnKeyDownRef.current = isConfirmOpen;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !wasConfirmOpenOnKeyDownRef.current) requestClose();
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDownCapture, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  });

  const overlayProps = {
    // 글자를 끌어 고르다 창 밖에서 놓아도 click 의 target 은 바깥 요소다 — 누르기 시작한 곳도 바깥일 때만 닫는다.
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      pressedOverlayRef.current = event.target === event.currentTarget;
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      const pressedOverlay = pressedOverlayRef.current;
      pressedOverlayRef.current = false;
      if (pressedOverlay && event.target === event.currentTarget) requestClose();
    },
  };

  const closeDialogs = (
    <>
      <ConfirmDialog
        open={isConfirmOpen}
        title="저장하지 않은 변경이 있어요"
        description="지금 닫으면 입력한 내용이 사라져요."
        confirmLabel="닫기"
        cancelLabel="계속 쓰기"
        onCloseAutoFocus={(event) => {
          // 공용 복귀는 입력칸으로 되돌리지 않는다 — 여기서는 쓰던 자리로 돌아가야 이어 쓴다.
          const target = focusBeforeConfirmRef.current;
          if (!(target instanceof HTMLElement) || !target.isConnected || target === document.body) return;
          event.preventDefault();
          target.focus({ preventScroll: true });
        }}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={() => {
          setIsConfirmOpen(false);
          onClose();
        }}
      />
      {leaveDialog}
    </>
  );

  return { requestClose, overlayProps, closeDialogs };
}
