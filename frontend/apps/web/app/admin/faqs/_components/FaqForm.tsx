'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import type { CreateFederationFaqPayload } from '@duing/types';
import { useFederationFaqCategoriesQuery } from '@duing/hooks';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { AdminBottomBar } from '../../_components/AdminBottomBar';

// CreateFederationFaqPayload 와 UpdateFederationFaqPayload 가 동일 필드 구성이라
// 폼 상태를 그대로 payload 로 사용한다 (NoticeForm 과 달리 별도 parse/lib 불필요).
export type FaqFormState = CreateFederationFaqPayload;

export const EMPTY_FAQ_FORM: FaqFormState = {
  categoryId: 0,
  question: '',
  answer: '',
  pinned: false,
  published: true,
};

type Props = {
  mode?: 'create' | 'edit';
  initialState: FaqFormState;
  submitLabel: string;
  isSubmitting: boolean;
  onSubmit: (state: FaqFormState) => void;
  errorMessage?: string | null;
};

export function FaqForm({ mode = 'create', initialState, submitLabel, isSubmitting, onSubmit, errorMessage }: Props) {
  const [state, setState] = useState<FaqFormState>(initialState);
  const isBelowMd = useIsBelowMd();

  // 새로고침·다른 메뉴로 나가기 전에 묻는다. 저장에 성공하면 페이지가 이동하므로 기준은 처음 값 하나면 된다.
  const snapshot = JSON.stringify(state);
  const [initialSnapshot] = useState(snapshot);
  const { leaveDialog } = useUnsavedChangesGuard(snapshot !== initialSnapshot);

  const categoriesQuery = useFederationFaqCategoriesQuery();

  const update = <K extends keyof FaqFormState>(key: K, value: FaqFormState[K]) => {
    setState((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit({ ...state, question: state.question.trim(), answer: state.answer.trim() });
  };

  const canSubmit = state.categoryId > 0 && state.question.trim() !== '' && state.answer.trim() !== '';

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-md:accent-ink">
      <Field label="카테고리">
        <select
          value={state.categoryId || ''}
          onChange={(event) => update('categoryId', Number(event.target.value))}
          required
          className="px-3 py-2 rounded-md border border-field bg-paper text-[13.5px] max-md:min-h-11 max-md:w-full"
        >
          <option value="" disabled>
            카테고리를 선택하세요
          </option>
          {(categoriesQuery.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </Field>

      <Field label="질문 (≤300자)">
        <input
          type="text" maxLength={300}
          value={state.question}
          onChange={(event) => update('question', event.target.value)}
          required
          className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
        />
      </Field>

      <Field label="답변 (≤4000자)">
        <textarea
          value={state.answer} maxLength={4000} rows={12}
          onChange={(event) => update('answer', event.target.value)}
          required
          className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px]"
        />
      </Field>

      <div className="flex items-center gap-6 max-md:flex-col max-md:items-stretch max-md:gap-0 max-md:divide-y max-md:divide-line max-md:rounded-lg max-md:bg-paper max-md:px-4 max-md:forced-colors:border">
        <label className="inline-flex items-center gap-2 text-[13.5px] max-md:min-h-12">
          <input
            type="checkbox"
            checked={state.pinned}
            onChange={(event) => update('pinned', event.target.checked)}
            className="max-md:order-last max-md:ml-auto max-md:h-5 max-md:w-5 max-md:shrink-0"
          />
          상단 고정
        </label>
        <label className="inline-flex items-center gap-2 text-[13.5px] max-md:min-h-12">
          <input
            type="checkbox"
            checked={state.published}
            onChange={(event) => update('published', event.target.checked)}
            className="max-md:order-last max-md:ml-auto max-md:h-5 max-md:w-5 max-md:shrink-0"
          />
          공개
        </label>
      </div>

      {isBelowMd ? (
        <AdminBottomBar
          label="FAQ 저장"
          error={errorMessage}
          note={canSubmit ? null : `카테고리를 고르고 질문과 답변을 적으면 ${mode === 'create' ? '등록' : '저장'}할 수 있어요`}
        >
          <button type="submit" disabled={isSubmitting || !canSubmit} className="btn btn-primary">
            {isSubmitting && <ButtonSpinner />}
            {submitLabel}
          </button>
        </AdminBottomBar>
      ) : (
        <>
          {errorMessage && (
            <p className="rounded-md bg-coral/10 border border-coral/40 px-3 py-2 text-[13px] text-coral-deep">
              {errorMessage}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting || !canSubmit}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-ink text-paper text-[13.5px] font-semibold disabled:opacity-50"
            >{isSubmitting && <ButtonSpinner />}{submitLabel}</button>
          </div>
        </>
      )}
      {leaveDialog}
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12.5px] font-semibold text-charcoal-2 mb-1.5">{label}</span>
      {children}
    </label>
  );
}
