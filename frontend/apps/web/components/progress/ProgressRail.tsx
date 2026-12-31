'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';

import { runAfterOverlayTraversal } from '@/app/_lib/afterOverlayTraversal';
import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { cn } from '@/app/_lib/cn';
import { Check, X } from '@/components/duing/Icon';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';

export type ProgressRailItemStatus = 'error' | 'done' | 'next' | 'todo';

export type ProgressRailItem = {
  id: string;
  label: string;
  status: ProgressRailItemStatus;
  /** 목록 줄 오른쪽 작은 글('선택'·'2개 남음' 등) — 접근 이름에서는 상태 뒤에 쉼표로 이어 읽힌다. */
  trailing?: string;
};

export type ProgressRailGuidance = { long: string; short: string; tone: 'error' | 'pending' | 'done' };

// 포커스 이동(첫 위반·레일·시트)과 Tab 이 모바일 고정 바(이 레일의 아래 바, 지원서의 sticky 상단 바 53~98px)에 가리지 않게 하는 여백 —
// scroll-margin 은 포커스되는 요소 자신의 값만 쓰인다. 바가 흐름에 있는 짧은 화면(1024 미만이면서 높이 400 이하, 아래 PANEL_CLASS 와
// 같은 조건)은 0 — 가릴 바가 없는데 112px 씩 비켜 스크롤하지 않게. 지원서(ApplyAnswersStep)에서 옮겼다.
export const FOCUS_SCROLL_MARGIN_CLASS = 'scroll-mb-28 scroll-mt-28 max-lg:[@media(max-height:400px)]:scroll-m-0';

type ProgressRailProps = {
  items: ProgressRailItem[];
  /** 항목 상태를 낭독할 말 — 보이는 표시는 원 모양이라 상태는 이 글로만 읽힌다. */
  statusLabels: Record<ProgressRailItemStatus, string>;
  doneCount: number;
  /** 보이는 'n / m …' 의 꼬리('답함'·'완료'). */
  countSuffix: string;
  /** 진행 막대의 접근 이름. */
  progressLabel: string;
  /** 진행 막대 aria-valuetext 이자 보이는 'n / m …' 대신 읽힐 문장. */
  progressSpeech: string;
  guidance: ProgressRailGuidance;
  /** 제출할 수 없는 사유 문장 — 있으면 레일·시트 안내 줄을 이 글로 바꾸고 모바일 요약의 둘째 줄은 숨긴다. */
  blockedMessage: string | null;
  formId: string;
  submitLabel: string;
  submitDisabled: boolean;
  /**
   * 다 채우기 전 — 흐리게 보이고 aria-disabled 로 알리되 누를 수는 있다(눌러서 첫 빈 곳으로 가게).
   * disabled 와 다르다: disabled 는 누를 수도 포커스할 수도 없다(제출 중 등).
   */
  submitAriaDisabled?: boolean;
  isSubmitting: boolean;
  onJumpToItem: (itemId: string) => void;
};

type ProgressBarProps = { doneCount: number; totalCount: number; label: string; speech: string; className?: string };

type ItemNavListProps = {
  items: ProgressRailItem[];
  statusLabels: Record<ProgressRailItemStatus, string>;
  onSelect: (itemId: string) => void;
  className?: string;
};

type StatusMarkProps = { status: ProgressRailItemStatus };

const TONE_CLASS: Record<ProgressRailGuidance['tone'], string> = {
  error: 'text-coral-deep',
  pending: 'text-warm-deep',
  done: 'text-sage-deep',
};

// 모바일 = 아래 고정 바, 데스크톱 = 레일의 sticky 카드. 같은 요소의 클래스로 바꿔 제출 버튼이 DOM 에 하나만 있게 한다.
// 하단 바 규약: data-bottom-bar(토스트가 재서 비켜 뜬다)·z-40(시트·다이얼로그 z-50 아래)·border-t. 데스크톱은 상태 강조 카드처럼 투명 1px(고대비에서만 보임).
// 짧은 화면(1024 미만이면서 높이 400 이하)에서는 고정을 풀어 폼 뒤 흐름에 둔다 — 상단 바와 같은 조건(ApplyForm).
// 데스크톱 최대 높이는 쓰는 화면 main 의 아래 여백(lg:pb-24)만큼 뺀다 — 레일 감싸개가 그 여백 위에서 끝나, 맨 아래 스크롤에서
// 레일이 '창 높이 − 6rem' 안으로 밀려 올라간다. 쓰는 화면은 main 에 같은 lg:pb-24 를 둔다(ApplyForm·동아리 등록 신청서).
const PANEL_CLASS = cn(
  'fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-line bg-paper pb-[calc(0.625rem+env(safe-area-inset-bottom))] pl-2 pr-3 pt-2.5 max-lg:[@media(max-height:400px)]:static',
  'lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-6 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:items-stretch lg:gap-3.5 lg:rounded-lg lg:border lg:border-transparent lg:px-4 lg:pb-4 lg:pt-[22px]',
);

type PendingJump = {
  itemId: string;
  /** 시트 닫힘이 회수하는 history.back() 의 popstate 를 이미 받았는가. */
  traversed: boolean;
};

// 레일이 보이고 열기 버튼(lg:hidden)이 숨는 폭 — Tailwind lg.
const DESKTOP_QUERY = '(min-width: 1024px)';

// matchMedia 가 없는 환경(jsdom 등)은 폭 전환을 보지 않는다(useIsMobileExplore 전례).
const isDesktopViewport = () => typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches;

function StatusMark({ status }: StatusMarkProps) {
  // 오류는 진한 코랄(흰 바탕 대비 충분, 연한 coral 은 3.1:1) 원에 흰 '!' — Icon 에 느낌표가 없어 글자로 둔다. 고대비에서는 글리프로 구분된다.
  if (status === 'error') {
    return (
      <span
        aria-hidden="true"
        className="grid size-[22px] shrink-0 place-items-center rounded-full bg-coral-deep text-[13px] font-bold leading-none text-paper"
      >
        !
      </span>
    );
  }
  if (status === 'done') {
    return (
      <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center rounded-full bg-ink text-paper">
        <Check size={13} strokeWidth={3} />
      </span>
    );
  }
  if (status === 'next') {
    return (
      <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center rounded-full border-2 border-ink">
        <span className="size-2 rounded-full bg-ink forced-colors:bg-[CanvasText]" />
      </span>
    );
  }
  return <span aria-hidden="true" className="size-[22px] shrink-0 rounded-full border-[1.5px] border-field" />;
}

function ProgressBar({ doneCount, totalCount, label, speech, className }: ProgressBarProps) {
  const percent = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={totalCount}
      aria-valuenow={doneCount}
      aria-valuetext={speech}
      className={cn('h-1.5 shrink-0 overflow-hidden rounded-full bg-sage-mist forced-colors:border', className)}
    >
      <div
        className="h-full rounded-full bg-ink transition-[width] duration-300 motion-reduce:transition-none forced-colors:bg-[CanvasText]"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function ItemNavList({ items, statusLabels, onSelect, className }: ItemNavListProps) {
  return (
    <ol className={cn('flex flex-col gap-0.5', className)}>
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onSelect(item.id)}
            className={cn(
              'flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm text-charcoal transition-colors hover:bg-sage-tint focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
              item.status === 'next' && 'bg-sage-tint font-semibold text-ink-deep',
            )}
          >
            <StatusMark status={item.status} />
            <span className="line-clamp-2 min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">{item.label}</span>
            <span className="sr-only">
              , {statusLabels[item.status]}
              {item.trailing ? ', ' : ''}
            </span>
            {item.trailing && <span className="shrink-0 text-xs font-normal text-charcoal-3">{item.trailing}</span>}
          </button>
        </li>
      ))}
    </ol>
  );
}

export function ProgressRail({
  items,
  statusLabels,
  doneCount,
  countSuffix,
  progressLabel,
  progressSpeech,
  guidance,
  blockedMessage,
  formId,
  submitLabel,
  submitDisabled,
  submitAriaDisabled = false,
  isSubmitting,
  onJumpToItem,
}: ProgressRailProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  // 시트에서 고른 항목 — 시트가 닫히며 포커스를 되돌리는 순간 이 항목으로 보낸다(열기 버튼으로의 복귀가 이동을 덮지 않게).
  const pendingJumpRef = useRef<PendingJump | null>(null);
  // 대기 중인 이동이 건 popstate 리스너·폴백 타이머·프레임을 한 번에 걷는다 — 새 선택·닫힘 뒤 대기를 걸기 직전·언마운트 때 부르고, 이동이 실행되면 비운다.
  const cancelPendingWaitRef = useRef<() => void>(() => {});
  const railRef = useRef<HTMLDivElement>(null);
  const totalCount = items.length;
  const toneClass = TONE_CLASS[guidance.tone];
  const hasItems = totalCount > 0;
  const isBlocked = blockedMessage !== null;

  // Radix FocusScope 는 닫힘 정리에서 setTimeout(0) 으로 onCloseAutoFocus 를 부른다 — 닫힘 중 언마운트되면 이 정리 뒤에
  // 불리므로, 고른 항목 자체를 버려 그때 대기를 새로 걸지 않게 한다.
  useEffect(
    () => () => {
      cancelPendingWaitRef.current();
      pendingJumpRef.current = null;
    },
    [],
  );

  // 시트를 연 채 레일이 보이는 폭으로 넓어지면 시트를 닫는다 — 데스크톱에는 시트를 다시 열 버튼이 없다.
  useEffect(() => {
    if (!sheetOpen || typeof window.matchMedia !== 'function') return;
    const desktopMediaQuery = window.matchMedia(DESKTOP_QUERY);
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) setSheetOpen(false);
    };
    desktopMediaQuery.addEventListener('change', handleViewportChange);
    return () => desktopMediaQuery.removeEventListener('change', handleViewportChange);
  }, [sheetOpen]);

  // 다시 열면 앞서 고른 항목으로의 늦은 이동(리스너·폴백 타이머·프레임)을 버린다 — 새로 연 시트 뒤에서 포커스가 옮겨지지 않게.
  function handleSheetOpen() {
    cancelPendingWaitRef.current();
    pendingJumpRef.current = null;
    setSheetOpen(true);
  }

  // 시트가 닫히면 뒤로가기 닫기(useBackDismiss)가 history.back() 으로 엔트리를 회수하고, 브라우저는 그 popstate 뒤 스크롤을
  // 시트 열기 전 자리로 복원한다. 동작 줄이기에서는 닫힘 애니메이션 없이 바로 언마운트돼 포커스 이동이 그 복원보다 먼저
  // 일어나 덮인다 — 그래서 고른 순간부터 popstate 를 지켜보고, 받은 뒤 다음 프레임에 옮긴다.
  function handleSheetSelect(itemId: string) {
    cancelPendingWaitRef.current();
    const pendingJump: PendingJump = { itemId, traversed: false };
    const markTraversed = () => {
      pendingJump.traversed = true;
    };
    window.addEventListener('popstate', markTraversed, { once: true });
    cancelPendingWaitRef.current = () => window.removeEventListener('popstate', markTraversed);
    pendingJumpRef.current = pendingJump;
    setSheetOpen(false);
  }

  function handleSheetCloseAutoFocus(event: Event) {
    const pendingJump = pendingJumpRef.current;
    if (pendingJump === null) {
      // 데스크톱 폭에서는 열기 버튼이 숨어 있어 되돌리면 body 로 빠진다 — 레일 항목 목록 첫 버튼으로 보낸다.
      const railFirstButton = railRef.current?.querySelector<HTMLButtonElement>('li button');
      if (!isDesktopViewport() || !railFirstButton) return;
      event.preventDefault();
      railFirstButton.focus();
      return;
    }
    pendingJumpRef.current = null;
    event.preventDefault();
    cancelPendingWaitRef.current();
    // 닫히는 동안 다시 고른 항목은 이미 지나간 popstate 를 받지 못한다 — 기다릴 자기 이동이 없으면 폴백(400ms) 없이
    // 다음 프레임에 옮긴다(ApplyForm 마감 배너와 같은 판정).
    cancelPendingWaitRef.current = runAfterOverlayTraversal(() => {
      cancelPendingWaitRef.current = () => {};
      onJumpToItem(pendingJump.itemId);
    }, pendingJump.traversed || !hasPendingSelfTraversal());
  }

  return (
    <section aria-label="작성 현황" data-bottom-bar className={PANEL_CLASS}>
      {hasItems ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={handleSheetOpen}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:hidden"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold tabular-nums text-ink-deep">
              <span className="sr-only">작성 현황 보기, </span>
              <span className="sr-only">{progressSpeech}</span>
              <span aria-hidden="true">
                {doneCount} / {totalCount} {countSuffix}
              </span>
            </span>
            {!isBlocked && (
              <span className={cn('truncate text-xs font-semibold', toneClass)}>
                <span className="sr-only">, </span>
                {guidance.short}
              </span>
            )}
          </span>
          <ChevronUp aria-hidden="true" className="size-[18px] shrink-0 text-charcoal-2" />
        </button>
      ) : (
        <span aria-hidden="true" className="flex-1 lg:hidden" />
      )}

      {hasItems && (
        <div ref={railRef} className="hidden min-h-0 flex-col gap-3.5 lg:flex">
          <div className="flex items-baseline justify-between gap-3 px-2">
            <p className="text-[15px] font-semibold text-ink-deep">작성 현황</p>
            <p className="text-[13px] tabular-nums text-charcoal-2">
              <span aria-hidden="true">
                <strong className="font-semibold text-ink">{doneCount}</strong> / {totalCount} {countSuffix}
              </span>
              <span className="sr-only">{progressSpeech}</span>
            </p>
          </div>
          <ProgressBar doneCount={doneCount} totalCount={totalCount} label={progressLabel} speech={progressSpeech} className="mx-2" />
          <ItemNavList items={items} statusLabels={statusLabels} onSelect={onJumpToItem} className="min-h-0 overflow-y-auto" />
          <p className={cn('break-keep px-2 text-[12.5px]', isBlocked ? 'text-coral-deep' : toneClass)}>
            {isBlocked ? blockedMessage : guidance.long}
          </p>
        </div>
      )}

      <button
        type="submit"
        form={formId}
        disabled={submitDisabled}
        // disabled 와 함께 달지 않는다 — 보내는 중이면 disabled 하나로 알린다.
        aria-disabled={(!submitDisabled && submitAriaDisabled) || undefined}
        className="btn btn-primary min-h-12 shrink-0 px-5 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50 lg:min-h-[50px] lg:w-full lg:text-[15px]"
      >
        {isSubmitting && <ButtonSpinner />}
        {submitLabel}
      </button>

      {hasItems && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          {/* 시트 자체가 스크롤 영역이다. 머리는 sticky 로 고정하고, 위 여백을 머리 감싸개가 가져야 sticky 기준선과 어긋나 생기는 틈으로 목록이 비치지 않는다.
              scroll-pt 는 시트 안 Tab·Shift+Tab 포커스가 sticky 머리(약 92px)에 가리지 않게 한다. */}
          <SheetContent
            side="bottom"
            hideClose
            aria-describedby={undefined}
            onCloseAutoFocus={handleSheetCloseAutoFocus}
            className="scroll-pt-24 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-0 text-charcoal"
          >
            <div className="sticky top-0 z-10 bg-card pb-3 pt-2">
              <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-line" />
              <div className="flex items-center gap-2 pl-2">
                <SheetTitle className="flex-1">작성 현황</SheetTitle>
                <p className="text-[13.5px] tabular-nums text-charcoal-2">
                  <span aria-hidden="true">
                    <strong className="font-semibold text-ink">{doneCount}</strong> / {totalCount} {countSuffix}
                  </span>
                  <span className="sr-only">{progressSpeech}</span>
                </p>
                <SheetClose className="grid size-11 place-items-center rounded-full text-charcoal-2 transition-colors hover:bg-graysoft focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                  <X size={20} />
                  <span className="sr-only">닫기</span>
                </SheetClose>
              </div>
              <ProgressBar
                doneCount={doneCount}
                totalCount={totalCount}
                label={progressLabel}
                speech={progressSpeech}
                className="mx-2 mt-2"
              />
            </div>
            <ItemNavList items={items} statusLabels={statusLabels} onSelect={handleSheetSelect} />
            <p className={cn('mx-2.5 mt-3.5 break-keep text-[13px]', isBlocked ? 'text-coral-deep' : toneClass)}>
              {isBlocked ? blockedMessage : guidance.long}
            </p>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
