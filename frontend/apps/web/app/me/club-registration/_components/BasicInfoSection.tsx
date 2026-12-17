'use client';

import { CLUB_REGISTRATION_REQUIREMENTS } from '@duing/schemas';
import { CLUB_CATEGORY_OPTIONS } from '@duing/types';
import { Field } from '@/app/_components/Field';
import { cn } from '@/app/_lib/cn';
import { COLLEGE_OPTIONS } from '@/app/_lib/college';
import { clubCategoryLabel } from '@/app/clubs/[clubId]/_lib/clubCategoryLabel';
import { DIVISIONS, formatDivisionLabel } from '@/app/clubs/_lib/clubs';
import { RegistrationSection } from './RegistrationSection';
import { REGISTRATION_INPUT_CLASS } from './fieldStyles';
import { registrationFieldId } from '../_lib/registrationForm';
import type { RegistrationSectionProps } from './RegistrationSection';

export type NameCheckState = 'idle' | 'checking' | 'available' | 'taken';

type Props = RegistrationSectionProps & { nameCheckState: NameCheckState };

type ChoiceRadioProps = {
  inputId: string;
  /** 같은 묶음의 라디오가 함께 쓰는 name — 화살표 키 이동과 '하나만 선택'을 브라우저가 맡는다. */
  groupName: string;
  label: string;
  checked: boolean;
  errorId: string | undefined;
  /** 겉모양(칩·세그먼트 칸) — 라디오 자체는 숨기고 감싼 label 이 모양을 맡는다. */
  className: string;
  onSelect: () => void;
  onBlur: () => void;
};

const { NAME_MAX, DEPARTMENT_MAX } = CLUB_REGISTRATION_REQUIREMENTS;

// 칩·세그먼트 공통 — 네이티브 라디오를 숨기고 label 이 모양을 맡는다. 포커스 링은 label 에 그린다(has-[:focus-visible]).
// 기존 세그먼트(FormSegment·FeeCycleSegment)의 button role="radio" 는 화살표 키 이동·blur 검사·오류 연결이 없어 쓰지 않았다.
// 고대비(강제 색)에서는 바탕색이 사라져 고른 칸이 안 보인다 — 지원서 선택 타일(ApplyAnswersStep)과 같이 시스템 강조색으로 가른다.
const CHOICE_FOCUS_CLASS =
  'relative cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink forced-colors:has-[:checked]:bg-[Highlight] forced-colors:has-[:checked]:text-[HighlightText] forced-colors:has-[:checked]:outline-[CanvasText]';
// 강제 색이 글자 뒤에 까는 Canvas 받침이 HighlightText 글자를 가리지 않게, 고른 칸의 글자만 강제 색 조정을 뺀다(ApplyAnswersStep 의 CHOICE_TEXT_CLASS 와 같다).
const CHOICE_TEXT_CLASS = 'forced-colors:[label:has(:checked)>&]:[forced-color-adjust:none]';
// 시안의 카테고리 칩 — 고르면 ink 바탕. 높이 44px(터치 영역).
const CATEGORY_CHIP_CLASS = cn(
  'inline-flex min-h-11 items-center rounded-full border border-field bg-paper px-4 text-sm font-semibold text-charcoal-2 transition-colors has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper',
  CHOICE_FOCUS_CLASS,
);
// 시안의 소속 2칸 세그먼트 토글 — 콘솔 세그먼트(FormSegment)와 같은 색(bg-graysoft 홈, 고른 칸 paper).
const TYPE_SEGMENT_CLASS = cn(
  'flex min-h-11 items-center justify-center rounded-[9px] px-5 text-sm font-bold text-charcoal-3 transition-colors has-[:checked]:bg-paper has-[:checked]:text-ink-deep has-[:checked]:shadow-sm',
  CHOICE_FOCUS_CLASS,
);

function ChoiceRadio({ inputId, groupName, label, checked, errorId, className, onSelect, onBlur }: ChoiceRadioProps) {
  return (
    <label htmlFor={inputId} className={className}>
      <input
        id={inputId}
        type="radio"
        name={groupName}
        checked={checked}
        onChange={onSelect}
        onBlur={onBlur}
        aria-describedby={errorId}
        className="sr-only"
      />
      <span className={CHOICE_TEXT_CLASS}>{label}</span>
    </label>
  );
}

function NameCheckHint({ state }: { state: NameCheckState }) {
  if (state === 'checking') return <p className="mt-1 text-xs text-charcoal-3">이름을 확인하고 있어요</p>;
  if (state === 'available') return <p className="mt-1 text-xs text-sage-deep">사용할 수 있는 이름이에요</p>;
  return null;
}

export function BasicInfoSection({ values, errorOf, onChange, onTouch, nameCheckState }: Props) {
  const nameId = registrationFieldId('name');
  const categoryId = registrationFieldId('category');
  const categoryError = errorOf('category');
  const categoryErrorId = categoryError ? `${categoryId}-error` : undefined;
  const typeId = registrationFieldId('centralClub');
  const typeError = errorOf('centralClub');
  const typeErrorId = typeError ? `${typeId}-error` : undefined;
  const divisionId = registrationFieldId('division');
  const collegeId = registrationFieldId('college');
  const departmentId = registrationFieldId('department');

  return (
    <RegistrationSection sectionId="basic">
      <Field id={nameId} label="동아리 이름" required error={errorOf('name')} hint={<NameCheckHint state={nameCheckState} />}>
        <input
          id={nameId}
          type="text"
          value={values.name}
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder="예: 두잉 코딩"
          onChange={(event) => onChange({ name: event.target.value })}
          onBlur={() => onTouch('name')}
          className={REGISTRATION_INPUT_CLASS}
        />
      </Field>

      {/* 시안: 카테고리는 칩 8개 중 하나. 기본값은 두지 않는다(잘못 분류된 채 제출되지 않게). */}
      <div className="flex flex-col gap-1.5">
        <p id={`${categoryId}-label`} className="text-sm font-semibold text-ink">
          카테고리 <span className="text-coral-deep">*</span>
        </p>
        {/* aria-invalid 는 묶음에 단다 — radio 역할은 aria-invalid 를 지원하지 않는다(ARIA). 오류 문구는 묶음과 각 라디오 모두에 잇는다. */}
        <div
          role="radiogroup"
          aria-labelledby={`${categoryId}-label`}
          aria-describedby={categoryErrorId}
          aria-required="true"
          aria-invalid={categoryError !== undefined || undefined}
          className="flex flex-wrap gap-2"
        >
          {CLUB_CATEGORY_OPTIONS.map((category, optionIndex) => (
            <ChoiceRadio
              key={category}
              // 첫 칩이 칸 id 를 가진다 — 다른 칸과 같은 규칙(registrationFieldId)으로 찾을 수 있게.
              inputId={optionIndex === 0 ? categoryId : `${categoryId}-${category}`}
              groupName="club-registration-category"
              label={clubCategoryLabel(category)}
              checked={values.category === category}
              errorId={categoryErrorId}
              className={CATEGORY_CHIP_CLASS}
              onSelect={() => onChange({ category })}
              onBlur={() => onTouch('category')}
            />
          ))}
        </div>
        {categoryError && (
          <p id={categoryErrorId} className="text-xs text-coral-deep">
            {categoryError}
          </p>
        )}
      </div>

      {/* 시안: 라벨 '소속' + 2칸 세그먼트 토글. 처음에는 어느 쪽도 고르지 않는다(소속에 따라 ③ 요건이 달라진다 — 사용자 확인 대기). */}
      <div className="flex flex-col gap-1.5">
        <p id={`${typeId}-label`} className="text-sm font-semibold text-ink">
          소속 <span className="text-coral-deep">*</span>
        </p>
        <div
          role="radiogroup"
          aria-labelledby={`${typeId}-label`}
          aria-describedby={typeErrorId}
          aria-required="true"
          aria-invalid={typeError !== undefined || undefined}
          className="grid grid-cols-2 gap-[3px] rounded-[11px] bg-graysoft p-[3px] md:inline-grid md:self-start"
        >
          <ChoiceRadio
            inputId={typeId}
            groupName="club-registration-type"
            label="중앙동아리"
            checked={values.centralClub === true}
            errorId={typeErrorId}
            className={TYPE_SEGMENT_CLASS}
            onSelect={() => onChange({ centralClub: true })}
            onBlur={() => onTouch('centralClub')}
          />
          <ChoiceRadio
            inputId={`${typeId}-college`}
            groupName="club-registration-type"
            label="단과대 동아리"
            checked={values.centralClub === false}
            errorId={typeErrorId}
            className={TYPE_SEGMENT_CLASS}
            onSelect={() => onChange({ centralClub: false })}
            onBlur={() => onTouch('centralClub')}
          />
        </div>
        {typeError && (
          <p id={typeErrorId} className="text-xs text-coral-deep">
            {typeError}
          </p>
        )}
      </div>

      {values.centralClub === true && (
        <Field id={divisionId} label="분과" required error={errorOf('division')}>
          <select
            id={divisionId}
            value={values.division}
            onChange={(event) => onChange({ division: event.target.value })}
            onBlur={() => onTouch('division')}
            className={REGISTRATION_INPUT_CLASS}
          >
            <option value="" disabled>
              분과 선택
            </option>
            {DIVISIONS.map((division) => (
              <option key={division} value={division}>
                {formatDivisionLabel(division)}
              </option>
            ))}
          </select>
        </Field>
      )}

      {values.centralClub === false && (
        <div className="grid gap-5 md:grid-cols-2">
          <Field id={collegeId} label="단과대학" required error={errorOf('college')}>
            <select
              id={collegeId}
              value={values.college}
              onChange={(event) => onChange({ college: event.target.value })}
              onBlur={() => onTouch('college')}
              className={REGISTRATION_INPUT_CLASS}
            >
              <option value="" disabled>
                단과대학 선택
              </option>
              {COLLEGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id={departmentId}
            label="학과"
            error={errorOf('department')}
            hint={<p className="mt-1 text-xs text-charcoal-3">선택 — 특정 학과에 속하지 않으면 비워 두세요</p>}
          >
            <input
              id={departmentId}
              type="text"
              value={values.department}
              maxLength={DEPARTMENT_MAX}
              placeholder="예: 회계학과"
              onChange={(event) => onChange({ department: event.target.value })}
              onBlur={() => onTouch('department')}
              className={REGISTRATION_INPUT_CLASS}
            />
          </Field>
        </div>
      )}
    </RegistrationSection>
  );
}
