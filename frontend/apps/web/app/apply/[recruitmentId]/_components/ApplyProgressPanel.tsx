'use client';

import { ProgressRail } from '@/components/progress/ProgressRail';
import { computeApplyProgress, progressGuidance } from '../_lib/applyAnswers';
import type { ProgressRailItem, ProgressRailItemStatus } from '@/components/progress/ProgressRail';
import type { ApplyProgress } from '../_lib/applyAnswers';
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

const STATUS_LABELS: Record<ProgressRailItemStatus, string> = {
  error: '확인 필요',
  done: '답함',
  next: '다음에 쓸 문항',
  todo: '아직 안 씀',
};

// 오류가 답함·다음·미답보다 우선한다 — 답을 고쳐 오류가 걷히면 원래 상태로 돌아간다.
function statusOf(
  questionId: string,
  progress: ApplyProgress,
  fieldErrorQuestionIds: ReadonlySet<string>,
): ProgressRailItemStatus {
  if (fieldErrorQuestionIds.has(questionId)) return 'error';
  if (progress.answeredQuestionIds.has(questionId)) return 'done';
  return progress.nextQuestionId === questionId ? 'next' : 'todo';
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
  const progress = computeApplyProgress(questions, answers);
  const items: ProgressRailItem[] = questions.map((question) => ({
    id: question.id,
    label: question.text,
    status: statusOf(question.id, progress, fieldErrorQuestionIds),
    trailing: question.required ? undefined : '선택',
  }));

  return (
    <ProgressRail
      items={items}
      statusLabels={STATUS_LABELS}
      doneCount={progress.answeredCount}
      countSuffix="답함"
      progressLabel="답한 문항"
      progressSpeech={`${progress.totalCount}문항 중 ${progress.answeredCount}문항 답함`}
      guidance={progressGuidance(progress, fieldErrorQuestionIds.size)}
      blockedMessage={closedLabel === null ? null : `${closedLabel} — 임시저장과 제출을 할 수 없어요`}
      formId={formId}
      submitLabel="지원서 제출하기"
      submitDisabled={submitDisabled}
      isSubmitting={isSubmitting}
      onJumpToItem={onJumpToQuestion}
    />
  );
}
