'use client';

import { useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';

import { cn } from '@/app/_lib/cn';
import { Check, X } from '@/components/duing/Icon';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { computeApplyProgress, progressGuidance } from '../_lib/applyAnswers';
import type { ApplyProgress, ProgressGuidanceTone } from '../_lib/applyAnswers';
import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

type ApplyProgressPanelProps = {
  questions: RecruitmentQuestionItem[];
  answers: DraftAnswer[];
  fieldErrorCount: number;
  isClosed: boolean;
  formId: string;
  submitDisabled: boolean;
  isSubmitting: boolean;
  onJumpToQuestion: (questionId: string) => void;
};

type QuestionStatus = 'answered' | 'next' | 'todo';

type ProgressBarProps = { progress: ApplyProgress; className?: string };

type QuestionNavListProps = {
  questions: RecruitmentQuestionItem[];
  progress: ApplyProgress;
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
  answered: '답함',
  next: '다음에 쓸 문항',
  todo: '아직 안 씀',
};

// 모바일 = 아래 고정 바, 데스크톱 = 레일의 sticky 카드. 같은 요소의 클래스로 바꿔 제출 버튼이 DOM 에 하나만 있게 한다.
// 하단 바 규약: data-bottom-bar(토스트가 재서 비켜 뜬다)·z-40(시트·다이얼로그 z-50 아래)·border-t. 데스크톱은 상태 강조 카드처럼 투명 1px(고대비에서만 보임).
const PANEL_CLASS = cn(
  'fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-line bg-paper pb-[calc(0.625rem+env(safe-area-inset-bottom))] pl-2 pr-3 pt-2.5',
  'lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-6 lg:z-auto lg:max-h-[calc(100dvh-3rem)] lg:flex-col lg:items-stretch lg:gap-3.5 lg:rounded-lg lg:border lg:border-transparent lg:px-4 lg:pb-4 lg:pt-[22px]',
);

type PendingJump = {
  questionId: string;
  /** 시트 닫힘이 회수하는 history.back() 의 popstate 를 이미 받았는가. */
  traversed: boolean;
  stopListening: () => void;
};

// popstate 를 못 받는 닫힘(회수할 엔트리가 없는 경우)에서 이동을 놓치지 않을 상한.
const TRAVERSAL_FALLBACK_MS = 400;

function statusOf(questionId: string, progress: ApplyProgress): QuestionStatus {
  if (progress.answeredQuestionIds.has(questionId)) return 'answered';
  return progress.nextQuestionId === questionId ? 'next' : 'todo';
}

function StatusMark({ status }: StatusMarkProps) {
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
        <span className="size-2 rounded-full bg-ink" />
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
      className={cn('h-1.5 shrink-0 overflow-hidden rounded-full bg-sage-mist', className)}
    >
      <div
        className="h-full rounded-full bg-ink transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function QuestionNavList({ questions, progress, onSelect, className }: QuestionNavListProps) {
  return (
    <ol className={cn('flex flex-col gap-0.5', className)}>
      {questions.map((question) => {
        const status = statusOf(question.id, progress);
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
  fieldErrorCount,
  isClosed,
  formId,
  submitDisabled,
  isSubmitting,
  onJumpToQuestion,
}: ApplyProgressPanelProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  // 시트에서 고른 문항 — 시트가 닫히며 포커스를 되돌리는 순간 이 문항으로 보낸다(열기 버튼으로의 복귀가 이동을 덮지 않게).
  const pendingJumpRef = useRef<PendingJump | null>(null);
  const progress = computeApplyProgress(questions, answers);
  const guidance = progressGuidance(progress, fieldErrorCount);
  const toneClass = TONE_CLASS[guidance.tone];
  const hasQuestions = progress.totalCount > 0;

  // 시트가 닫히면 뒤로가기 닫기(useBackDismiss)가 history.back() 으로 엔트리를 회수하고, 브라우저는 그 popstate 뒤 스크롤을
  // 시트 열기 전 자리로 복원한다. 동작 줄이기에서는 닫힘 애니메이션 없이 바로 언마운트돼 포커스 이동이 그 복원보다 먼저
  // 일어나 덮인다 — 그래서 고른 순간부터 popstate 를 지켜보고, 받은 뒤 다음 프레임에 옮긴다.
  function handleSheetSelect(questionId: string) {
    pendingJumpRef.current?.stopListening();
    const markTraversed = () => {
      if (pendingJumpRef.current !== null) pendingJumpRef.current.traversed = true;
    };
    window.addEventListener('popstate', markTraversed, { once: true });
    pendingJumpRef.current = {
      questionId,
      traversed: false,
      stopListening: () => window.removeEventListener('popstate', markTraversed),
    };
    setSheetOpen(false);
  }

  function handleSheetCloseAutoFocus(event: Event) {
    const pendingJump = pendingJumpRef.current;
    if (pendingJump === null) return;
    pendingJumpRef.current = null;
    event.preventDefault();
    pendingJump.stopListening();
    const jump = () => window.requestAnimationFrame(() => onJumpToQuestion(pendingJump.questionId));
    if (pendingJump.traversed) {
      jump();
      return;
    }
    let fallbackTimer = 0;
    const handleTraversed = () => {
      window.clearTimeout(fallbackTimer);
      jump();
    };
    window.addEventListener('popstate', handleTraversed, { once: true });
    fallbackTimer = window.setTimeout(() => {
      window.removeEventListener('popstate', handleTraversed);
      jump();
    }, TRAVERSAL_FALLBACK_MS);
  }

  return (
    <section aria-label="작성 현황" data-bottom-bar className={PANEL_CLASS}>
      {hasQuestions ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setSheetOpen(true)}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:hidden"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold tabular-nums text-ink-deep">
              <span className="sr-only">작성 현황 보기, </span>
              {progress.answeredCount} / {progress.totalCount} 답함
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
        <div className="hidden min-h-0 flex-col gap-3.5 lg:flex">
          <div className="flex items-baseline justify-between gap-3 px-2">
            <p className="text-[15px] font-semibold text-ink-deep">작성 현황</p>
            <p className="text-[13px] tabular-nums text-charcoal-2">
              <strong className="font-semibold text-ink">{progress.answeredCount}</strong> / {progress.totalCount} 답함
            </p>
          </div>
          <ProgressBar progress={progress} className="mx-2" />
          <QuestionNavList
            questions={questions}
            progress={progress}
            onSelect={onJumpToQuestion}
            className="min-h-0 overflow-y-auto"
          />
          {!isClosed && <p className={cn('px-2 text-[12.5px]', toneClass)}>{guidance.long}</p>}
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
          <SheetContent
            side="bottom"
            hideClose
            aria-describedby={undefined}
            onCloseAutoFocus={handleSheetCloseAutoFocus}
            className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-2 text-charcoal"
          >
            <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-line" />
            <div className="flex items-center gap-2 pl-2">
              <SheetTitle className="flex-1 text-lg font-bold">작성 현황</SheetTitle>
              <p className="text-[13.5px] tabular-nums text-charcoal-2">
                <strong className="font-semibold text-ink">{progress.answeredCount}</strong> / {progress.totalCount} 답함
              </p>
              <SheetClose className="grid size-11 place-items-center rounded-full text-charcoal-2 transition-colors hover:bg-graysoft focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
                <X size={20} />
                <span className="sr-only">닫기</span>
              </SheetClose>
            </div>
            <ProgressBar progress={progress} className="mx-2 mb-3 mt-2" />
            <QuestionNavList questions={questions} progress={progress} onSelect={handleSheetSelect} />
            {!isClosed && <p className={cn('mx-2.5 mt-3.5 text-[13px]', toneClass)}>{guidance.long}</p>}
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
