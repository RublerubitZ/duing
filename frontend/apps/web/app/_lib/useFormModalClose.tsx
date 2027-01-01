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
  /**
   * 공용 Dialog·Sheet(Radix) 창인가 — Esc·바깥 클릭·뒤로가기를 창이 onOpenChange(false) 로 모아 주므로 여기서 또 받지 않는다.
   * 소비처는 그 콜백과 취소 버튼에 requestClose 를 걸고, overlayProps 는 쓰지 않는다.
   */
  isRadixDialog?: boolean;
};

const currentPath = () => window.location.pathname + window.location.search;

/**
 * 글을 쓰는 창의 닫기 — 취소 버튼·바깥 클릭·Esc·뒤로가기를 requestClose 하나로 모은다. 새로고침은
 * useUnsavedChangesGuard 가 묻는다. 저장에 성공해 닫을 때는 onClose 를 직접 부른다.
 * 한계 — 뒤로가기로 연 확인 창의 엔트리는 조작 없이 쌓인다. 화면을 만지지 않고 곧바로 또 뒤로 가면 iOS·안드로이드 브라우저가 그 엔트리를
 * 건너뛰어 묻지 않고 이전 페이지로 갈 수 있다(useUnsavedChangesGuard 머리 주석과 같은 브라우저 정책).
 * 소비처는 overlayProps 를 바깥 요소에 펼치고, closeDialogs 를 트리 어딘가에 렌더한다(확인 창은 포털이라 안쪽에 두어도 바깥 클릭으로 읽히지 않는다).
 */
export function useFormModalClose({ isDirty, isSaving, onClose, isRadixDialog = false }: Options): {
  requestClose: () => void;
  overlayProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onClick: (event: MouseEvent<HTMLElement>) => void;
  };
  closeDialogs: ReactNode;
} {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [askCount, setAskCount] = useState(0);
  const [openedPath] = useState(currentPath);
  const [openedPathname] = useState(() => window.location.pathname);
  const pressedOverlayRef = useRef(false);
  const focusBeforeConfirmRef = useRef<Element | null>(null);
  const { leaveDialog } = useUnsavedChangesGuard(isDirty);

  const openConfirm = () => {
    focusBeforeConfirmRef.current = document.activeElement;
    setIsConfirmOpen(true);
  };

  const requestClose = () => {
    if (isSaving) return;
    // Radix 창의 뒤로가기는 여기로 온다 — 이미 다른 페이지면 아래와 같은 까닭으로 묻지 않는다. 창을 연 채 쿼리가 바뀌는 화면(회원 목록)이 있어 경로만 본다.
    if (!isDirty || window.location.pathname !== openedPathname) onClose();
    else setAskCount((count) => count + 1);
  };

  // 뒤로가기를 거부하면 훅이 창의 히스토리 엔트리를 다시 쌓는다.
  useBackDismiss(!isRadixDialog, () => {
    // 여러 칸을 한 번에 돌아가 이미 다른 페이지면 막을 수 없다 — 그 위에 엔트리를 쌓지 않고 닫는다(useUnsavedChangesGuard 와 같은 판정).
    if (currentPath() !== openedPath) onClose();
    else requestClose();
  });
  // 확인 창은 그다음 커밋에서 연다 — 같은 커밋이면 자식인 확인 창의 엔트리가 먼저 쌓여, 다음 뒤로가기가 확인 창 대신 이 창을 집는다.
  useEffect(() => {
    if (askCount > 0) openConfirm();
  }, [askCount]);

  useEffect(() => {
    if (isRadixDialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // 한글 조합을 끝내는 Esc 는 닫기가 아니다.
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      // 확인 창(Radix)·본문의 링크 입력 줄이 이미 처리한 Esc 는 건너뛴다. 본문 에디터(ProseMirror)는 Esc 를 늘 preventDefault 하므로 예외다.
      const isInEditor = event.target instanceof Element && event.target.closest('.ProseMirror') !== null;
      if (event.defaultPrevented && !isInEditor) return;
      requestClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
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
