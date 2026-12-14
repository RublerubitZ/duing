'use client';

import { cn } from '@/app/_lib/cn';
import { TEXT_ANSWER_MAX_LENGTH } from '../_lib/applyAnswers';
import type { DraftAnswer, RecruitmentQuestionChoice, RecruitmentQuestionItem } from '@duing/types';

type Props = {
  questions: RecruitmentQuestionItem[];
  answers: DraftAnswer[];
  errors: Record<string, string>;
  onChange: (next: DraftAnswer[]) => void;
  disabled?: boolean;
};

// 크림 위 흰 카드는 면으로 가른다. 상태 강조 카드 규약(DESIGN.md) — 평소 투명 1px(고대비에서는 시스템 색으로 그려진다), 오류일 때 색만 바꾼다.
// 고대비에서는 그 색도 같은 시스템 색이라 오류 카드에 굵은 외곽선을 더한다(카드는 포커스를 받지 않아 포커스 링과 겹치지 않고, 레이아웃도 밀리지 않는다).
// 패딩은 이 div 에 둔다 — fieldset 에 주면 legend 가 윗변에 붙을 수 있다.
const QUESTION_CARD_CLASS = 'rounded-lg border border-transparent bg-paper p-5 lg:px-7 lg:pb-7 lg:pt-[26px]';

// 포커스 이동(첫 위반·레일·시트)과 Tab 이 모바일 sticky 상단 바(상태에 따라 53~98px)·fixed 하단 바에 가리지 않게 하는 여백 — scroll-margin 은 포커스되는 요소 자신의 값만 쓰인다.
// 바가 흐름에 있는 짧은 화면(1024 미만이면서 높이 400 이하, ApplyForm 상단 바와 같은 조건)은 0 — 가릴 바가 없는데 112px 씩 비켜 스크롤하지 않게.
export const FOCUS_SCROLL_MARGIN_CLASS = 'scroll-mb-28 scroll-mt-28 max-lg:[@media(max-height:400px)]:scroll-m-0';

// 모바일 16px — iOS Safari 는 16px 미만 입력칸에 포커스하면 화면을 확대한다.
const TEXTAREA_CLASS = cn(
  'block min-h-[168px] w-full resize-y rounded-md border border-field bg-paper px-4 py-3.5 text-base leading-[1.65] text-charcoal transition-[border-color,box-shadow] placeholder:text-charcoal-3 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15 disabled:bg-graysoft disabled:text-charcoal-3 lg:text-[15px]',
  FOCUS_SCROLL_MARGIN_CLASS,
);

// min-w-0: 640px 미만 그룹은 암시적 auto 열이라, 타일이 줄어들 수 있어야 끊을 수 없는 긴 선택지가 카드 밖으로 넘치지 않는다.
// 고대비에서는 테두리가 모두 같은 시스템 색이라, 고른 타일은 포커스 외곽선과 다른 수단(고대비 선택 관례 Highlight 바탕·HighlightText 글자)으로 가른다.
// 시스템 색 키워드는 강제 색에서도 유지돼 타일에는 forced-color-adjust 를 두지 않는다(상속돼 input·외곽선까지 강제 색을 잃는다 — 글자만 CHOICE_TEXT_CLASS).
// 외곽선은 강제 색에서 글자색(HighlightText)을 따라가 바깥 Canvas 와 같아지므로 CanvasText 로 둔다 — 고름·포커스가 겹쳐도 둘 다 보이게.
const CHOICE_TILE_CLASS =
  'flex min-h-[52px] min-w-0 cursor-pointer items-center gap-3 rounded-md border border-field bg-paper px-4 py-3 text-[15px] leading-[1.5] text-charcoal transition-colors hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-sage-tint has-[:checked]:ring-1 has-[:checked]:ring-inset has-[:checked]:ring-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink has-[:disabled]:cursor-not-allowed has-[:disabled]:bg-graysoft has-[:disabled]:text-charcoal-3 forced-colors:has-[:checked]:bg-[Highlight] forced-colors:has-[:checked]:text-[HighlightText] forced-colors:has-[:checked]:outline-[CanvasText]';

// 강제 색은 글자 뒤에 Canvas 색 받침을 깔아, 고른 타일의 HighlightText(흰) 글자가 흰 상자에 가려진다(Chromium 에뮬레이션 확인) — 고른 타일의 글자만
// 강제 색 조정을 빼 받침을 없앤다. 글자색은 타일의 HighlightText 를 물려받는다.
const CHOICE_TEXT_CLASS = 'min-w-0 break-words forced-colors:[label:has(:checked)>&]:[forced-color-adjust:none]';

// 여백은 키보드 포커스에만 건다 — 항상 걸면 타일을 마우스·터치로 누를 때 브라우저가 input 으로 스크롤해 화면이 튄다(짧은 화면 0 도 같은 focus-visible 을 겹쳐야 우선순위가 같다).
// 포커스 표시는 타일 외곽선 한 겹 — input 기본 링은 끈다. outline-none 은 '2px 투명 외곽선'이라 고대비에서 시스템 색으로 다시 보인다.
// 타일 외곽선은 :has() 라, :has 를 지원할 때만 끈다 — 미지원 브라우저(Firefox 111~120)는 기본 링이 유일한 포커스 표시다.
const CHOICE_INPUT_CLASS =
  'h-[18px] w-[18px] shrink-0 accent-ink focus-visible:scroll-mb-28 focus-visible:scroll-mt-28 max-lg:[@media(max-height:400px)]:focus-visible:scroll-m-0 supports-[selector(:has(*))]:focus-visible:[outline:none]';

// 마우스 클릭 뒤 프로그램 포커스에는 외곽선을 그리지 않고, 키보드 흐름에서만 위치를 보인다.
export const PROGRAMMATIC_FOCUS_RING_CLASS =
  'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink';

// 선택형 컨테이너는 tabIndex=-1 로 두어 검증 실패 시 프로그램적으로 포커스를 받을 수 있게 한다
// (개별 radio/checkbox 로 보내면 스크린리더가 그룹 안내와 에러 메시지를 건너뛴다).
const CHOICE_GROUP_CLASS = cn('grid gap-2.5 rounded-md sm:grid-cols-2', FOCUS_SCROLL_MARGIN_CLASS, PROGRAMMATIC_FOCUS_RING_CLASS);

// 마감으로 입력이 비활성이면 문항 이동이 이 제목으로 포커스를 보낸다(비활성 입력칸은 포커스를 받지 않는다).
const LEGEND_CLASS = cn('mb-3 block w-full rounded-md p-0', FOCUS_SCROLL_MARGIN_CLASS, PROGRAMMATIC_FOCUS_RING_CLASS);

// 붙여넣기는 브라우저가 maxlength 에서 조용히 자른다 — 닿으면(한도를 넘긴 옛 저장본 포함) 글로 알린다(aria-live).
const TEXT_LIMIT_HINT = `${TEXT_ANSWER_MAX_LENGTH}자까지만 입력돼요.`;

export function questionControlId(questionId: string): string {
  return `q-${questionId}`;
}

function questionErrorId(questionId: string): string {
  return `q-${questionId}-error`;
}

export function questionLegendId(questionId: string): string {
  return `q-${questionId}-legend`;
}

function counterToneClass(textLength: number): string {
  if (textLength > TEXT_ANSWER_MAX_LENGTH) return 'font-semibold text-coral-deep';
  if (textLength === TEXT_ANSWER_MAX_LENGTH) return 'font-semibold text-warm-deep';
  return 'text-charcoal-3';
}

export function ApplyAnswersStep({ questions, answers, errors, onChange, disabled = false }: Props) {
  function valuesOf(questionId: string): string[] {
    return answers.find((answer) => answer.questionId === questionId)?.values ?? [];
  }

  function replaceValues(questionId: string, values: string[]) {
    onChange(
      answers.map((answer) => (answer.questionId === questionId ? { questionId, values } : answer)),
    );
  }

  function handleTextChange(questionId: string, text: string) {
    // 백엔드 계약상 TEXT 는 본문 1개이며 무응답은 빈 배열이다.
    replaceValues(questionId, text.length > 0 ? [text] : []);
  }

  function handleSingleChoiceChange(questionId: string, choiceId: string) {
    replaceValues(questionId, [choiceId]);
  }

  function handleMultipleChoiceToggle(question: RecruitmentQuestionItem, choiceId: string, checked: boolean) {
    const currentValues = valuesOf(question.id);
    // 선택지 정의 순서로 다시 만들어 중복(BE 400)과 순서 흔들림을 원천 차단한다.
    const nextValues = question.choices
      .filter((choice) => (choice.id === choiceId ? checked : currentValues.includes(choice.id)))
      .map((choice) => choice.id);
    replaceValues(question.id, nextValues);
  }

  if (questions.length === 0) {
    return (
      <p className="text-sm text-charcoal-3">
        이 모집은 별도 질문이 없습니다. &apos;지원서 제출하기&apos; 버튼으로 바로 지원할 수 있어요.
      </p>
    );
  }

  // 수집 최소화 안내는 주관식이 있을 때만 — 선택형만 있는 지원서엔 의미가 없다. 차단 장치가 아니라 보관기간 파기와 짝인 예방책.
  const hasTextQuestion = questions.some((question) => question.type === 'TEXT');

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      {hasTextQuestion && (
        <p className="px-1 text-[13.5px] text-charcoal-3">
          학번·전화번호 등 개인정보는 꼭 필요한 경우에만 입력해주세요.
        </p>
      )}
      {questions.map((question, index) => {
        const controlId = questionControlId(question.id);
        const legendId = questionLegendId(question.id);
        const errorMessage = errors[question.id];
        const hasError = errorMessage !== undefined;
        const describedBy = hasError ? questionErrorId(question.id) : undefined;
        const selectedValues = valuesOf(question.id);
        const textLength = (selectedValues[0] ?? '').length;

        return (
          <div key={question.id} className={cn(QUESTION_CARD_CLASS, hasError && 'border-coral forced-colors:outline forced-colors:outline-2')}>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend id={legendId} tabIndex={disabled ? -1 : undefined} className={LEGEND_CLASS}>
                <span className="flex items-baseline justify-between gap-3 text-[17px] font-semibold leading-[1.45] tracking-body text-ink-deep lg:text-[18px]">
                  <span className="min-w-0 break-words">
                    <span className="mr-2 tabular-nums text-ink-soft">
                      {index + 1}
                      <span className="sr-only">. </span>
                    </span>
                    {question.text}
                  </span>
                  {question.required ? (
                    <span aria-hidden="true" className="shrink-0 text-[12.5px] font-semibold text-coral-deep">
                      필수
                    </span>
                  ) : (
                    <span className="shrink-0 text-[12.5px] font-normal text-charcoal-3">
                      <span className="sr-only">, </span>선택
                    </span>
                  )}
                </span>
              </legend>

              {question.type === 'MULTIPLE_CHOICE' && (
                <p className="-mt-1.5 mb-3 text-sm text-charcoal-3">여러 개 고를 수 있어요.</p>
              )}

              {question.type === 'TEXT' && (
                <>
                  <textarea
                    id={controlId}
                    aria-labelledby={legendId}
                    aria-required={question.required}
                    aria-invalid={hasError}
                    aria-describedby={describedBy}
                    disabled={disabled}
                    maxLength={TEXT_ANSWER_MAX_LENGTH}
                    value={selectedValues[0] ?? ''}
                    onChange={(event) => handleTextChange(question.id, event.target.value)}
                    // 1024px 미만에서 Tab·Shift+Tab 으로 들어오면 Chromium 은 캐럿만 보이게 스크롤해(scroll-margin 무시) 고정 바에 가린다 — 칸째 들인다.
                    // keyup 은 포커스가 옮겨진 새 칸에서 난다. :focus-visible 로 가르지 않는다 — textarea 는 터치 포커스도 focus-visible 이라 탭할 때 화면이 튄다.
                    onKeyUp={(event) => {
                      if (event.key !== 'Tab' || typeof window.matchMedia !== 'function') return;
                      if (window.matchMedia('(min-width: 1024px)').matches) return;
                      event.currentTarget.scrollIntoView({ block: 'nearest' });
                    }}
                    className={TEXTAREA_CLASS}
                  />
                  <div className="mt-2 flex items-start justify-between gap-3 text-xs">
                    <p aria-live="polite" className="text-warm-deep">
                      {textLength >= TEXT_ANSWER_MAX_LENGTH ? TEXT_LIMIT_HINT : ''}
                    </p>
                    <p className={cn('shrink-0 tabular-nums', counterToneClass(textLength))}>
                      {textLength}/{TEXT_ANSWER_MAX_LENGTH}
                    </p>
                  </div>
                </>
              )}

              {question.type === 'SINGLE_CHOICE' && (
                <div
                  id={controlId}
                  role="radiogroup"
                  tabIndex={-1}
                  aria-labelledby={legendId}
                  aria-required={question.required}
                  aria-invalid={hasError}
                  aria-describedby={describedBy}
                  className={CHOICE_GROUP_CLASS}
                >
                  {question.choices.map((choice: RecruitmentQuestionChoice) => (
                    <label key={choice.id} className={CHOICE_TILE_CLASS}>
                      <input
                        type="radio"
                        name={`question-${question.id}`}
                        value={choice.id}
                        checked={selectedValues.includes(choice.id)}
                        disabled={disabled}
                        onChange={() => handleSingleChoiceChange(question.id, choice.id)}
                        className={CHOICE_INPUT_CLASS}
                      />
                      <span className={CHOICE_TEXT_CLASS}>{choice.label}</span>
                    </label>
                  ))}
                </div>
              )}

              {/*
                컨테이너는 검증 실패 시 포커스를 받는 타깃이다 — role 없는 div 는 포커스돼도 이름·설명이 읽히지 않으므로
                role="group" + 문항 제목(aria-labelledby)을 줘 포커스 때 이름과 오류(aria-describedby)가 함께 읽히게 한다.
                필수 여부·오류 상태는 aria-required/aria-invalid 를 Supported 로 두는 role=checkbox
                (= 개별 input)에 실어야 보조기술에 전달된다 — 그룹 컨테이너로는 전달되지 않는다.
              */}
              {question.type === 'MULTIPLE_CHOICE' && (
                <div
                  id={controlId}
                  role="group"
                  tabIndex={-1}
                  aria-labelledby={legendId}
                  aria-describedby={describedBy}
                  className={CHOICE_GROUP_CLASS}
                >
                  {question.choices.map((choice: RecruitmentQuestionChoice) => (
                    <label key={choice.id} className={CHOICE_TILE_CLASS}>
                      <input
                        type="checkbox"
                        name={`question-${question.id}`}
                        value={choice.id}
                        checked={selectedValues.includes(choice.id)}
                        disabled={disabled}
                        aria-required={question.required}
                        aria-invalid={hasError}
                        onChange={(event) => handleMultipleChoiceToggle(question, choice.id, event.target.checked)}
                        className={CHOICE_INPUT_CLASS}
                      />
                      <span className={CHOICE_TEXT_CLASS}>{choice.label}</span>
                    </label>
                  ))}
                </div>
              )}

              {/* role="alert" 를 두지 않는다 — 검증 실패 때 문항마다 한꺼번에 읽힌다. 오류는 포커스된 칸의 aria-describedby 와 폼의 검증 요약 낭독 영역이 알린다. */}
              {hasError && (
                <p id={questionErrorId(question.id)} className="mt-2.5 text-sm text-coral-deep">
                  {errorMessage}
                </p>
              )}
            </fieldset>
          </div>
        );
      })}
    </div>
  );
}
