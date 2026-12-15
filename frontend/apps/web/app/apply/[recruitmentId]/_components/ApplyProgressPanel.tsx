'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';

import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { cn } from '@/app/_lib/cn';
import { Check, X } from '@/components/duing/Icon';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { runAfterOverlayTraversal } from '@/app/_lib/afterOverlayTraversal';
import { computeApplyProgress, progressGuidance } from '../_lib/applyAnswers';
import type { ApplyProgress, ProgressGuidanceTone } from '../_lib/applyAnswers';
import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

type ApplyProgressPanelProps = {
  questions: RecruitmentQuestionItem[];
  answers: DraftAnswer[];
  /** 제출 검증에 걸린 문항 — 레일·시트에서 '확인 필요'로 표시하고, 개수는 안내 줄에 쓴다. */
  fieldErrorQuestionIds: ReadonlySet<string>;
  /** 제출할 수 없는 사유('모집 마감'·'모집 시작 전') — null 이면 작성 중. 데스크톱 레일은 스크롤해도 보이므로 여기서 사유를 알린다. */
  closedLabel: string | null;
  formId: string;
  submitDisabled: boolean;
  isSubmitting: boolean;
  onJumpToQuestion: (questionId: string) => void;
};

type QuestionStatus = 'error' | 'answered' | 'next' | 'todo';

type ProgressBarProps = { progress: ApplyProgress; className?: string };

type QuestionNavListProps = {
  questions: RecruitmentQuestionItem[];
  progress: ApplyProgress;
  fieldErrorQuestionIds: ReadonlySet<string>;
  onSelect: (questionId: string) => void;
  className?: string;
};

type StatusMarkProps = { status: QuestionStatus };

const TONE_CLASS: Record<ProgressGuidanceTone, string> = {
  error: 'text-coral-deep',
  pending: 'text-warm-deep',
  done: 'text-sage-deep',
};

const STATUS_LABEL: Record<QuestionStatus, string> = {
  error: '확인 필요',
  answered: '답함',
  next: '다음에 쓸 문항',
  todo: '아직 안 씀',
};

// 모바일 = 아래 고정 바, 데스크톱 = 레일의 sticky 카드. 같은 요소의 클래스로 바꿔 제출 버튼이 DOM 에 하나만 있게 한다.
// 하단 바 규약: data-bottom-bar(토스트가 재서 비켜 뜬다)·z-40(시트·다이얼로그 z-50 아래)·border-t. 데스크톱은 상태 강조 카드처럼 투명 1px(고대비에서만 보임).
// 짧은 화면(1024 미만이면서 높이 400 이하)에서는 고정을 풀어 폼 뒤 흐름에 둔다 — 상단 바와 같은 조건(ApplyForm).
// 데스크톱 최대 높이는 ApplyForm main 의 아래 여백(lg:pb-24)만큼 뺀다 — 레일 감싸개가 그 여백 위에서 끝나, 맨 아래 스크롤에서
// 레일이 '창 높이 − 6rem' 안으로 밀려 올라간다. 그보다 크면 위쪽이 창 밖으로 잘리고, 작으면 지금 잘리지 않는 레일까지 줄어든다.
const PANEL_CLASS = cn(
  'fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-line bg-paper pb-[calc(0.625rem+env(safe-area-inset-bottom))] pl-2 pr-3 pt-2.5 max-lg:[@media(max-height:400px)]:static',
  'lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-6 lg:z-auto lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:items-stretch lg:gap-3.5 lg:rounded-lg lg:border lg:border-transparent lg:px-4 lg:pb-4 lg:pt-[22px]',
);

type PendingJump = {
  questionId: string;
  /** 시트 닫힘이 회수하는 history.back() 의 popstate 를 이미 받았는가. */
  traversed: boolean;
};

// 레일이 보이고 열기 버튼(lg:hidden)이 숨는 폭 — Tailwind lg.
const DESKTOP_QUERY = '(min-width: 1024px)';

// matchMedia 가 없는 환경(jsdom 등)은 폭 전환을 보지 않는다(useIsMobileExplore 전례).
const isDesktopViewport = () => typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches;

// 오류가 답함·다음·미답보다 우선한다 — 답을 고쳐 오류가 걷히면 원래 상태로 돌아간다.
function statusOf(questionId: string, progress: ApplyProgress, fieldErrorQuestionIds: ReadonlySet<string>): QuestionStatus {
  if (fieldErrorQuestionIds.has(questionId)) return 'error';
  if (progress.answeredQuestionIds.has(questionId)) return 'answered';
  return progress.nextQuestionId === questionId ? 'next' : 'todo';
}

/** '5문항 중 3문항 답함' — 진행 막대 aria-valuetext 와, 보이는 '3 / 5 답함' 대신 읽힐 글. */
function answeredSpeechOf(progress: ApplyProgress): string {
  return `${progress.totalCount}문항 중 ${progress.answeredCount}문항 답함`;
}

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
  if (status === 'answered') {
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

function ProgressBar({ progress, className }: ProgressBarProps) {
  const percent =
    progress.totalCount === 0 ? 0 : Math.round((progress.answeredCount / progress.totalCount) * 100);
  return (
    <div
      role="progressbar"
      aria-label="답한 문항"
      aria-valuemin={0}
      aria-valuemax={progress.totalCount}
      aria-valuenow={progress.answeredCount}
      aria-valuetext={answeredSpeechOf(progress)}
      className={cn('h-1.5 shrink-0 overflow-hidden rounded-full bg-sage-mist forced-colors:border', className)}
    >
      <div
        className="h-full rounded-full bg-ink transition-[width] duration-300 motion-reduce:transition-none forced-colors:bg-[CanvasText]"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function QuestionNavList({ questions, progress, fieldErrorQuestionIds, onSelect, className }: QuestionNavListProps) {
  return (
    <ol className={cn('flex flex-col gap-0.5', className)}>
      {questions.map((question) => {
        const status = statusOf(question.id, progress, fieldErrorQuestionIds);
        return (
          <li key={question.id}>
            <button
              type="button"
              onClick={() => onSelect(question.id)}
              className={cn(
                'flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm text-charcoal transition-colors hover:bg-sage-tint focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
                status === 'next' && 'bg-sage-tint font-semibold text-ink-deep',
              )}
            >
              <StatusMark status={status} />
              <span className="min-w-0 flex-1 truncate">{question.text}</span>
              <span className="sr-only">
                , {STATUS_LABEL[status]}
                {question.required ? '' : ', '}
              </span>
              {!question.required && <span className="shrink-0 text-xs font-normal text-charcoal-3">선택</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function ApplyProgressPanel({
  questions,
  answers,
  fieldErrorQuestionIds,
  closedLabel,
  formId,
  submitDisabled,
  isSubmitting,
  onJumpToQuestion,
}: ApplyProgressPanelProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  // 시트에서 고른 문항 — 시트가 닫히며 포커스를 되돌리는 순간 이 문항으로 보낸다(열기 버튼으로의 복귀가 이동을 덮지 않게).
  const pendingJumpRef = useRef<PendingJump | null>(null);
  // 대기 중인 이동이 건 popstate 리스너·폴백 타이머·프레임을 한 번에 걷는다 — 새 선택·닫힘 뒤 대기를 걸기 직전·언마운트 때 부르고, 이동이 실행되면 비운다.
  const cancelPendingWaitRef = useRef<() => void>(() => {});
  const railRef = useRef<HTMLDivElement>(null);
  const progress = computeApplyProgress(questions, answers);
  const guidance = progressGuidance(progress, fieldErrorQuestionIds.size);
  const answeredSpeech = answeredSpeechOf(progress);
  const toneClass = TONE_CLASS[guidance.tone];
  const hasQuestions = progress.totalCount > 0;
  const isClosed = closedLabel !== null;

  // Radix FocusScope 는 닫힘 정리에서 setTimeout(0) 으로 onCloseAutoFocus 를 부른다 — 닫힘 중 언마운트되면 이 정리 뒤에
  // 불리므로, 고른 문항 자체를 버려 그때 대기를 새로 걸지 않게 한다.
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

  // 다시 열면 앞서 고른 문항으로의 늦은 이동(리스너·폴백 타이머·프레임)을 버린다 — 새로 연 시트 뒤에서 포커스가 옮겨지지 않게.
  function handleSheetOpen() {
    cancelPendingWaitRef.current();
    pendingJumpRef.current = null;
    setSheetOpen(true);
  }

  // 시트가 닫히면 뒤로가기 닫기(useBackDismiss)가 history.back() 으로 엔트리를 회수하고, 브라우저는 그 popstate 뒤 스크롤을
  // 시트 열기 전 자리로 복원한다. 동작 줄이기에서는 닫힘 애니메이션 없이 바로 언마운트돼 포커스 이동이 그 복원보다 먼저
  // 일어나 덮인다 — 그래서 고른 순간부터 popstate 를 지켜보고, 받은 뒤 다음 프레임에 옮긴다.
  function handleSheetSelect(questionId: string) {
    cancelPendingWaitRef.current();
    const pendingJump: PendingJump = { questionId, traversed: false };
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
      // 데스크톱 폭에서는 열기 버튼이 숨어 있어 되돌리면 body 로 빠진다 — 레일 문항 목록 첫 버튼으로 보낸다.
      const railFirstButton = railRef.current?.querySelector<HTMLButtonElement>('li button');
      if (!isDesktopViewport() || !railFirstButton) return;
      event.preventDefault();
      railFirstButton.focus();
      return;
    }
    pendingJumpRef.current = null;
    event.preventDefault();
    cancelPendingWaitRef.current();
    // 닫히는 동안 다시 고른 문항은 이미 지나간 popstate 를 받지 못한다 — 기다릴 자기 이동이 없으면 폴백(400ms) 없이
    // 다음 프레임에 옮긴다(ApplyForm 마감 배너와 같은 판정).
    cancelPendingWaitRef.current = runAfterOverlayTraversal(() => {
      cancelPendingWaitRef.current = () => {};
      onJumpToQuestion(pendingJump.questionId);
    }, pendingJump.traversed || !hasPendingSelfTraversal());
  }

  return (
    <section aria-label="작성 현황" data-bottom-bar className={PANEL_CLASS}>
      {hasQuestions ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={handleSheetOpen}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:hidden"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold tabular-nums text-ink-deep">
              <span className="sr-only">작성 현황 보기, </span>
              <span className="sr-only">{answeredSpeech}</span>
              <span aria-hidden="true">
                {progress.answeredCount} / {progress.totalCount} 답함
              </span>
            </span>
            {!isClosed && (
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

      {hasQuestions && (
        <div ref={railRef} className="hidden min-h-0 flex-col gap-3.5 lg:flex">
          <div className="flex items-baseline justify-between gap-3 px-2">
            <p className="text-[15px] font-semibold text-ink-deep">작성 현황</p>
            <p className="text-[13px] tabular-nums text-charcoal-2">
              <span aria-hidden="true">
                <strong className="font-semibold text-ink">{progress.answeredCount}</strong> / {progress.totalCount} 답함
              </span>
              <span className="sr-only">{answeredSpeech}</span>
            </p>
          </div>
          <ProgressBar progress={progress} className="mx-2" />
          <QuestionNavList
            questions={questions}
            progress={progress}
            fieldErrorQuestionIds={fieldErrorQuestionIds}
            onSelect={onJumpToQuestion}
            className="min-h-0 overflow-y-auto"
          />
          <p className={cn('break-keep px-2 text-[12.5px]', isClosed ? 'text-coral-deep' : toneClass)}>
            {isClosed ? `${closedLabel} — 임시저장과 제출을 할 수 없어요` : guidance.long}
          </p>
        </div>
      )}

      <button
        type="submit"
        form={formId}
        disabled={submitDisabled}
        className="btn btn-primary min-h-12 shrink-0 px-5 disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[50px] lg:w-full lg:text-[15px]"
      >
        {isSubmitting && <ButtonSpinner />}지원서 제출하기
      </button>

      {hasQuestions && (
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
                    <strong className="font-semibold text-ink">{progress.answeredCount}</strong> / {progress.totalCount} 답함
                  </span>
                  <span className="sr-only">{answeredSpeech}</span>
                </p>
                <SheetClose className="grid size-11 place-items-center rounded-full text-charcoal-2 transition-colors hover:bg-graysoft focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                  <X size={20} />
                  <span className="sr-only">닫기</span>
                </SheetClose>
              </div>
              <ProgressBar progress={progress} className="mx-2 mt-2" />
            </div>
            <QuestionNavList
              questions={questions}
              progress={progress}
              fieldErrorQuestionIds={fieldErrorQuestionIds}
              onSelect={handleSheetSelect}
            />
            <p className={cn('mx-2.5 mt-3.5 break-keep text-[13px]', isClosed ? 'text-coral-deep' : toneClass)}>
              {isClosed ? `${closedLabel} — 임시저장과 제출을 할 수 없어요` : guidance.long}
            </p>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
