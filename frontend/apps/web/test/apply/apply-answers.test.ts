import { describe, expect, it } from 'vitest';

import {
  CHOICE_REQUIRED_MESSAGE,
  TEXT_REQUIRED_MESSAGE,
  TEXT_TOO_LONG_MESSAGE,
  collectAnswerViolations,
  computeApplyProgress,
  fieldErrorSummary,
  isQuestionAnswered,
  progressGuidance,
} from '@/app/apply/[recruitmentId]/_lib/applyAnswers';
import type { DraftAnswer, RecruitmentQuestionItem } from '@duing/types';

const TEXT_REQUIRED: RecruitmentQuestionItem = { id: 'q-text', text: '지원 동기는?', type: 'TEXT', required: true, choices: [] };
const SINGLE_REQUIRED: RecruitmentQuestionItem = {
  id: 'q-single',
  text: '주 활동 요일은?',
  type: 'SINGLE_CHOICE',
  required: true,
  choices: [
    { id: 'mon', label: '월요일' },
    { id: 'tue', label: '화요일' },
  ],
};
const MULTI_OPTIONAL: RecruitmentQuestionItem = {
  id: 'q-multi',
  text: '관심 분야를 모두 고르세요',
  type: 'MULTIPLE_CHOICE',
  required: false,
  choices: [{ id: 'fe', label: '프론트엔드' }],
};
const TEXT_OPTIONAL: RecruitmentQuestionItem = { id: 'q-note', text: '하고 싶은 말', type: 'TEXT', required: false, choices: [] };
const QUESTIONS = [TEXT_REQUIRED, SINGLE_REQUIRED, MULTI_OPTIONAL];

function answersOf(entries: Record<string, string[]>): DraftAnswer[] {
  return Object.entries(entries).map(([questionId, values]) => ({ questionId, values }));
}

describe('isQuestionAnswered', () => {
  it('주관식은 공백만 쓰면 답하지 않은 것이다', () => {
    expect(isQuestionAnswered(TEXT_REQUIRED, ['   \n '])).toBe(false);
    expect(isQuestionAnswered(TEXT_REQUIRED, [])).toBe(false);
    expect(isQuestionAnswered(TEXT_REQUIRED, ['열정'])).toBe(true);
  });

  it('선택형은 하나 이상 고르면 답한 것이다', () => {
    expect(isQuestionAnswered(SINGLE_REQUIRED, [])).toBe(false);
    expect(isQuestionAnswered(SINGLE_REQUIRED, ['mon'])).toBe(true);
  });
});

describe('computeApplyProgress', () => {
  it('답한 수·남은 필수 수·다음 문항을 순서대로 센다', () => {
    const progress = computeApplyProgress(QUESTIONS, answersOf({ 'q-text': ['열정'], 'q-single': [], 'q-multi': [] }));
    expect(progress.answeredCount).toBe(1);
    expect(progress.totalCount).toBe(3);
    expect(progress.requiredCount).toBe(2);
    expect(progress.remainingRequiredCount).toBe(1);
    expect(progress.nextQuestionId).toBe('q-single');
    expect([...progress.answeredQuestionIds]).toEqual(['q-text']);
  });

  it('필수를 다 채우면 다음 문항은 남은 선택 문항이고, 모두 답하면 null 이다', () => {
    const partial = computeApplyProgress(QUESTIONS, answersOf({ 'q-text': ['a'], 'q-single': ['mon'], 'q-multi': [] }));
    expect(partial.remainingRequiredCount).toBe(0);
    expect(partial.nextQuestionId).toBe('q-multi');
    const full = computeApplyProgress(QUESTIONS, answersOf({ 'q-text': ['a'], 'q-single': ['mon'], 'q-multi': ['fe'] }));
    expect(full.nextQuestionId).toBeNull();
    expect(full.answeredCount).toBe(3);
  });

  it('답 목록에 없는 질문은 답하지 않은 것으로 센다', () => {
    const progress = computeApplyProgress(QUESTIONS, []);
    expect(progress.answeredCount).toBe(0);
    expect(progress.nextQuestionId).toBe('q-text');
  });

  it('질문이 없으면 전부 0 이고 다음 문항은 null 이다', () => {
    expect(computeApplyProgress([], [])).toMatchObject({
      answeredCount: 0,
      totalCount: 0,
      requiredCount: 0,
      remainingRequiredCount: 0,
      nextQuestionId: null,
    });
  });
});

describe('progressGuidance', () => {
  it('필드 오류가 있으면 오류 수를 알린다', () => {
    const progress = computeApplyProgress(QUESTIONS, []);
    expect(progressGuidance(progress, 2)).toEqual({ long: '확인이 필요한 문항이 2개 있어요', short: '확인할 문항 2개', tone: 'error' });
  });

  it('오류 수 안내 문장은 검증 요약 낭독과 같은 문장 함수를 쓴다', () => {
    expect(fieldErrorSummary(2)).toBe('확인이 필요한 문항이 2개 있어요');
    expect(progressGuidance(computeApplyProgress(QUESTIONS, []), 3).long).toBe(fieldErrorSummary(3));
  });

  it('남은 필수가 있으면 남은 수를, 없으면 완료를 알린다', () => {
    expect(progressGuidance(computeApplyProgress(QUESTIONS, []), 0)).toEqual({ long: '필수 문항 2개가 남았어요', short: '필수 2개 남음', tone: 'pending' });
    const done = computeApplyProgress(QUESTIONS, answersOf({ 'q-text': ['a'], 'q-single': ['mon'] }));
    expect(progressGuidance(done, 0)).toEqual({ long: '필수 문항에 모두 답했어요', short: '필수 문항 완료', tone: 'done' });
  });

  it('필수 문항이 하나도 없으면 그렇게 알린다', () => {
    expect(progressGuidance(computeApplyProgress([MULTI_OPTIONAL], []), 0)).toEqual({ long: '필수 문항이 없어요', short: '필수 문항 없음', tone: 'done' });
  });
});

describe('collectAnswerViolations', () => {
  it('비운 필수 질문만 유형별 문구로 막는다', () => {
    expect(collectAnswerViolations(QUESTIONS, answersOf({ 'q-text': [' '], 'q-single': [] }))).toEqual({
      'q-text': TEXT_REQUIRED_MESSAGE,
      'q-single': CHOICE_REQUIRED_MESSAGE,
    });
  });

  it('2000자를 넘은 주관식은 필수·선택과 상관없이 막고, 정확히 2000자는 통과한다', () => {
    const violations = collectAnswerViolations(
      [TEXT_REQUIRED, TEXT_OPTIONAL],
      answersOf({ 'q-text': ['a'.repeat(2000)], 'q-note': ['b'.repeat(2001)] }),
    );
    expect(violations).toEqual({ 'q-note': TEXT_TOO_LONG_MESSAGE });
  });

  it('길이 안내 문구는 줄일 한도를 알려 준다', () => {
    expect(TEXT_TOO_LONG_MESSAGE).toBe('2000자를 넘었어요. 2000자 이내로 줄여주세요.');
  });
});
