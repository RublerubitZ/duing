import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

// 서버 ApplicationAnswerRules.TEXT_MAX_LENGTH(임시저장·제출 요청의 @Size 상한)와 같은 값 — 넘치면 제출은 문항 안내로 막고, 자동저장은 보내지 않고 화면에 안내한다.
export const TEXT_ANSWER_MAX_LENGTH = 300;

export const TEXT_REQUIRED_MESSAGE = '필수 문항이에요. 답변을 입력해주세요.';
export const CHOICE_REQUIRED_MESSAGE = '필수 문항이에요. 항목을 선택해주세요.';
export const TEXT_TOO_LONG_MESSAGE = `${TEXT_ANSWER_MAX_LENGTH}자를 넘었어요. ${TEXT_ANSWER_MAX_LENGTH}자 이내로 줄여주세요.`;

export type ApplyProgress = {
  answeredCount: number;
  totalCount: number;
  requiredCount: number;
  remainingRequiredCount: number;
  /** 순서상 첫 미답 문항 — 모두 답했으면 null. */
  nextQuestionId: string | null;
  answeredQuestionIds: ReadonlySet<string>;
};

export type ProgressGuidanceTone = 'error' | 'pending' | 'done';

export type ProgressGuidance = { long: string; short: string; tone: ProgressGuidanceTone };

function valuesOf(answers: DraftAnswer[], questionId: string): string[] {
  return answers.find((answer) => answer.questionId === questionId)?.values ?? [];
}

/** 답했는가 — 필수 검증과 진행 현황이 같은 규칙을 쓴다. 주관식은 공백만이면 안 쓴 것, 선택형은 하나 이상 골랐으면 쓴 것. */
export function isQuestionAnswered(question: RecruitmentQuestionItem, values: string[]): boolean {
  if (question.type === 'TEXT') return (values[0] ?? '').trim() !== '';
  return values.length > 0;
}

/**
 * 제출 전 검증 — 체크박스 그룹은 HTML `required` 로 표현할 수 없으므로 주관식까지 JS 로 일원화한다
 * (브라우저 기본 말풍선과 인라인 안내의 이중 노출 방지).
 * 길이는 서버 ApplicationAnswerRules.TEXT_MAX_LENGTH 와 같은 한도다 — 넘친 채 보내면 확인 창에 영문 필드 경로가 섞인 400 이 뜬다(불러온 옛 저장본·조합 중 넘침).
 */
export function collectAnswerViolations(
  questionItems: RecruitmentQuestionItem[],
  answers: DraftAnswer[],
): Record<string, string> {
  const violations: Record<string, string> = {};
  questionItems.forEach((question) => {
    const values = valuesOf(answers, question.id);
    if (question.type === 'TEXT' && (values[0] ?? '').length > TEXT_ANSWER_MAX_LENGTH) {
      violations[question.id] = TEXT_TOO_LONG_MESSAGE;
      return;
    }
    if (!question.required || isQuestionAnswered(question, values)) return;
    violations[question.id] = question.type === 'TEXT' ? TEXT_REQUIRED_MESSAGE : CHOICE_REQUIRED_MESSAGE;
  });
  return violations;
}

export function computeApplyProgress(
  questionItems: RecruitmentQuestionItem[],
  answers: DraftAnswer[],
): ApplyProgress {
  const answeredQuestionIds = new Set<string>();
  let requiredCount = 0;
  let remainingRequiredCount = 0;
  let nextQuestionId: string | null = null;
  for (const question of questionItems) {
    if (question.required) requiredCount += 1;
    if (isQuestionAnswered(question, valuesOf(answers, question.id))) {
      answeredQuestionIds.add(question.id);
      continue;
    }
    if (question.required) remainingRequiredCount += 1;
    if (nextQuestionId === null) nextQuestionId = question.id;
  }
  return {
    answeredCount: answeredQuestionIds.size,
    totalCount: questionItems.length,
    requiredCount,
    remainingRequiredCount,
    nextQuestionId,
    answeredQuestionIds,
  };
}

/** 제출 검증 요약 — 레일·시트 안내 줄과 검증 요약 낭독이 같은 문장을 쓴다. */
export function fieldErrorSummary(fieldErrorCount: number): string {
  return `확인이 필요한 문항이 ${fieldErrorCount}개 있어요`;
}

/** 진행 패널 안내 줄 — 긴 문장은 데스크톱 레일·시트, 짧은 문장은 모바일 아래 바. */
export function progressGuidance(progress: ApplyProgress, fieldErrorCount: number): ProgressGuidance {
  if (fieldErrorCount > 0) {
    return { long: fieldErrorSummary(fieldErrorCount), short: `확인할 문항 ${fieldErrorCount}개`, tone: 'error' };
  }
  const remaining = progress.remainingRequiredCount;
  if (remaining > 0) return { long: `필수 문항 ${remaining}개가 남았어요`, short: `필수 ${remaining}개 남음`, tone: 'pending' };
  if (progress.requiredCount === 0) return { long: '필수 문항이 없어요', short: '필수 문항 없음', tone: 'done' };
  return { long: '필수 문항에 모두 답했어요', short: '필수 문항 완료', tone: 'done' };
}
