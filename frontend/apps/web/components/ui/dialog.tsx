'use client';

// shadcn/ui Dialog — 두잉 전용 셋업 (Radix on 두잉 토큰).
// 두잉 보정: 스크림 bg-ink/35(잉크틴트), 패널 bg-card(paper)/border-line/shadow-3(잉크틴트)/rounded-lg(20px),
// 타이틀은 본문 서체(Pretendard) 그대로 — 서체는 하나뿐이고 위계는 weight 로 만든다(DESIGN Typography).
// 빌트인 X 닫기 버튼은 두지 않는다
// (호출처가 비동기 제어 패턴이면 명시 버튼/ESC 로 닫는다). 포털은 .duing 스코프 밖이라 토큰 클래스로만 스타일링한다.
// 동작 줄이기(prefers-reduced-motion): 열림·닫힘 애니메이션은 data-[state=…] 변형이라 특이성이 (0,2,0)이다 — motion-reduce:animate-none(0,1,0)은
// 지지 않으므로 `!` 로 animation 을 끈다. 끄면 Radix Presence 가 닫힘 애니메이션을 기다리지 않고 바로 내린다(sheet·dropdown·popover·두 라이트박스 동일).

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';

import { useBackDismiss } from '@/app/_lib/backDismiss';
import { startedOnClosingLayer } from '@/app/_lib/closingLayerTap';
import { cn } from '@/app/_lib/cn';
import { useOverlayFocusReturn } from '@/app/_lib/overlayFocusReturn';

// 열려 있는 동안 뒤로가기(안드로이드 버튼·제스처, iOS 엣지 스와이프, 브라우저 뒤로가기)를 흡수해
// 페이지 이동 대신 이 다이얼로그만 닫는다. 호출처는 기존과 동일한 props 를 쓴다.
function Dialog({
  open,
  onOpenChange,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Root>) {
  useBackDismiss(open === true, onOpenChange ? () => onOpenChange(false) : null);
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} {...props} />;
}
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function DialogOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        'fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:!animate-none',
        className,
      )}
      {...props}
    />
  );
});

/**
 * `busy` 는 "요청이 나갔고 아직 안 끝났다"를 뜻한다 — true 면 ESC·바깥 클릭 닫기를 막는다.
 *
 * <p>닫힘 정책(#912): 유휴 시 ESC·바깥 클릭 모두 닫힘 허용, busy 중만 차단. 호출처가 인라인
 * `onPointerDownOutside={(e) => e.preventDefault()}` 를 복붙하지 말고 `busy` 를 넘긴다(예외: 양자택일
 * 모달 DraftResumeDialog 1곳만 항상 차단). 닫히면 열기 직전 포커스로 되돌린다(앱은 Trigger 를 쓰지 않음 —
 * overlayFocusReturn 주석 참조).
 *
 * <p>취소 버튼만 `disabled={isPending}` 로 막고 ESC·바깥 클릭은 열어두면 같은 모달에서
 * 버튼으로는 못 닫는데 키보드로는 닫힌다. 사용자는 "취소됐다"고 이해하지만 요청은 그대로 진행돼,
 * 회원 탈퇴처럼 되돌릴 수 없는 작업에서는 모달이 사라진 뒤 결과만 뒤늦게 나타난다.
 *
 * <p>뒤로가기 닫기(`useBackDismiss`)는 여기서 막지 않는다 — 호출처의 `onOpenChange` 게이트가
 * 담당하는 경로라 두 곳에서 같은 판정을 하면 어긋난다. 훅을 직접 부르는 소비처(폼 창의
 * useFormModalClose 등)는 핸들러 안에서 거부한다. 이때 핸들러 자리에 null 을 넣어 떼면 훅이
 * 엔트리를 회수했다 다시 쌓아 히스토리 왕복이 늘어나므로, 엔트리는 유지한 채 거부해야 한다.
 *
 * <p>미전달 시 동작은 이전과 완전히 같다. 잠금이 안 풀리는 상황은 구조적으로 없다 —
 * API 클라이언트가 분류별 타임아웃을 걸고 오프라인은 즉시 실패하므로 pending 은 반드시 풀린다.
 *
 * <p>닫히는 다이얼로그에서 시작한 탭(겹친 수정 창의 "취소" 등)은 바깥 탭으로 받지 않는다 — closingLayerTap 주석 참조.
 */
type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  busy?: boolean;
};

const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(function DialogContent(
  {
    className,
    children,
    busy,
    onOpenAutoFocus,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
    ...props
  },
  ref,
) {
  const focusReturn = useOverlayFocusReturn({ onOpenAutoFocus, onCloseAutoFocus });
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        // 전송 중임을 영역 상태로 표기한다. 이 속성은 "갱신 중이니 노출을 미뤄도 된다"는 억제 힌트라
        // 상태 변화를 읽어 주지는 않는다 — 진행 중임을 실제로 알리려면 호출처가 버튼 밖에 sr-only
        // role="status" 리전을 두고 전송 중 문구를 넣는다(#914). 버튼 안에 감싸면 button 자식은
        // presentational 이라 리전이 무효이고 접근 이름까지 오염된다. 여기서는 표기까지만 한다.
        aria-busy={busy}
        onOpenAutoFocus={focusReturn.onOpenAutoFocus}
        onCloseAutoFocus={focusReturn.onCloseAutoFocus}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
          onEscapeKeyDown?.(event);
        }}
        onPointerDownOutside={(event) => {
          if (busy || startedOnClosingLayer(event.detail.originalEvent.target))
            event.preventDefault();
          onPointerDownOutside?.(event);
        }}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-line bg-card p-6 font-body tracking-body shadow-3',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 motion-reduce:!animate-none',
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-1', className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex justify-end gap-2 pt-2', className)} {...props} />;
}

const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(function DialogTitle({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn('font-body text-base font-semibold text-ink-deep', className)}
      {...props}
    />
  );
});

const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function DialogDescription({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      className={cn('text-xs text-charcoal-3', className)}
      {...props}
    />
  );
});

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
