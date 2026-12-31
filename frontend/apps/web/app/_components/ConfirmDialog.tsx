'use client';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import type { ReactNode } from 'react';

import { ButtonSpinner } from '@/components/loading/Spinner';

type Props = {
  open: boolean;
  title: string;
  /**
   * 서식이 필요한 안내(대상 이름 강조 등)를 위해 ReactNode 를 받는다. 문자열도 그대로 통과한다.
   * <p> 안에 렌더되므로 인라인 요소만 넣는다 — div 등 블록 요소는 하이드레이션 경고가 된다.
   */
  description?: ReactNode;
  confirmLabel?: string;
  /** 취소 버튼 글. 기본 '취소' — 확인 버튼이 '보내기'처럼 되돌릴 수 있는 일이면 '더 볼게요'처럼 바꿔 쓴다. */
  cancelLabel?: string;
  /**
   * 확인 버튼의 색. 기본은 파괴적 액션용 danger — 공개처럼 되돌릴 수 있는 확인에는 primary 를 쓴다.
   */
  confirmVariant?: 'danger' | 'primary';
  isPending?: boolean;
  /** 전송 중 보조기술 안내 문구('○○ 중'). 처리 중에만 status 리전에 실린다. */
  busyLabel?: string;
  /**
   * 확인 액션이 실패했을 때의 안내. 넘기면 모달을 닫지 말고 이 값을 채운다 — 소비처가 오류를
   * 화면 본문에 그리면 모달이 열려 있는 동안 오버레이·aria-hidden 뒤에 갇힌다.
   * 취소·재시도 시 소비처가 직접 비운다(상태 소유자가 소비처이므로 별도 리셋 콜백은 두지 않는다).
   */
  errorMessage?: string | null;
  /**
   * 확인 전에 한 단계를 더 요구하는 파괴적 액션용 슬롯(예: 문구 타이핑 확인). 설명 아래·푸터 위에 그린다.
   * 넘기지 않으면 이 노드 자체가 없어 기존 소비처 DOM 은 그대로다.
   */
  children?: ReactNode;
  /** 추가 단계를 아직 통과하지 못한 상태 — 확인 버튼만 잠근다(취소는 열어둔다). */
  confirmDisabled?: boolean;
  /**
   * 열릴 때 첫 포커스를 어디에 둘지 소비처가 정한다(DialogContent 로 그대로 넘긴다) — preventDefault 하면 기본(창 안 첫 입력칸·버튼)을 건너뛴다.
   * children 에 입력칸이 있어 모바일에서 키보드가 곧바로 올라오는 소비처용. 넘기지 않으면 지금 동작 그대로다.
   */
  onOpenAutoFocus?: (event: Event) => void;
  /**
   * 닫힐 때 포커스를 어디로 보낼지 소비처가 정한다(DialogContent 로 그대로 넘긴다) — preventDefault 하면 기본 복귀(열기 직전 자리)를 건너뛴다.
   * 복귀 자리가 닫히는 사이 비활성이 되는 소비처용. 넘기지 않으면 지금 동작 그대로다.
   */
  onCloseAutoFocus?: (event: Event) => void;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * 파괴적(삭제 등) 액션 확인용 공통 모달. 네이티브 confirm() 대신 디자인 시스템 Dialog 로 통일한다.
 * 처리 중(isPending)에는 외부 클릭·ESC 로 닫히지 않게 막아 중복 실행을 방지한다.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '삭제',
  cancelLabel = '취소',
  confirmVariant = 'danger',
  isPending = false,
  busyLabel = '처리 중',
  errorMessage = null,
  children,
  confirmDisabled = false,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onCancel();
      }}
    >
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-sm"
        busy={isPending}
        // 토스트가 창 위로 비켜 뜬다 — 시트 위에 뜬 확인 창의 버튼을 덮지 않게(시트의 같은 표시와 짝이다).
        data-bottom-bar=""
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle className="break-keep [overflow-wrap:anywhere]">{title}</DialogTitle>
          {description && <DialogDescription className="break-keep [overflow-wrap:anywhere]">{description}</DialogDescription>}
        </DialogHeader>

        {/* 실패는 모달 안에 남긴다 — 바깥에 그리면 오버레이와 aria-hidden 뒤에 갇혀 눈에도
            스크린리더에도 닿지 않는다. role="alert" 이 나중에 나타나는 이 문구를 즉시 읽게 한다.
            errorMessage 를 넘기지 않으면 이 노드 자체가 없어 기존 소비처 DOM 은 그대로다. */}
        {errorMessage && (
          <p role="alert" className="rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep break-keep [overflow-wrap:anywhere]">
            {errorMessage}
          </p>
        )}

        {children}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm max-md:min-h-11">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending || confirmDisabled}
            className={
              confirmVariant === 'primary'
                ? 'btn btn-sm btn-primary disabled:opacity-50 max-md:min-h-11'
                : 'btn btn-sm btn-danger disabled:opacity-50 max-md:min-h-11'
            }
          >
            {isPending && <ButtonSpinner />}
            {confirmLabel}
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? busyLabel : null}</span>
      </DialogContent>
    </Dialog>
  );
}
