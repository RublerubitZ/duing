'use client';

import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { NOTICE_CATEGORY_OPTIONS } from '../../../notices/_lib/categoryLabels';
import { ImageUploader } from '../../../_components/ImageUploader';
import { NoticeRichEditorLazy } from '../../../_components/NoticeRichEditorLazy';
import { AdminBottomBar } from '../../_components/AdminBottomBar';
import { NoticeTagInput } from './NoticeTagInput';
import { VisibilityPicker } from './VisibilityPicker';
import type { NoticeFormState } from '../_lib/parseNoticeFormState';

type Props = {
  mode?: 'create' | 'edit';
  initialState: NoticeFormState;
  submitLabel: string;
  isSubmitting: boolean;
  onSubmit: (state: NoticeFormState) => void;
  errorMessage?: string | null;
};

const countFilledEventFields = ({ eventStartAt, eventEndAt, location, host, audience }: NoticeFormState) =>
  [eventStartAt, eventEndAt, location, host, audience].filter((value) => value.trim() !== '').length;

export function NoticeForm({ mode = 'create', initialState, submitLabel, isSubmitting, onSubmit, errorMessage }: Props) {
  const [state, setState] = useState<NoticeFormState>(initialState);

  // 새로고침·다른 메뉴로 나가기 전에 묻는다. 저장에 성공하면 페이지가 이동하므로 기준은 처음 값 하나면 된다.
  // 본문은 에디터가 시드를 처음 직렬화한 HTML 을 기준으로 견준다 — 폼을 연 것만으로 바뀐 것으로 보지 않게(ClubInfoForm 과 같은 기준).
  const contentBaselineRef = useRef<string | null>(null);
  const snapshot = JSON.stringify({ ...state, content: null });
  const [initialSnapshot] = useState(snapshot);
  const { leaveDialog } = useUnsavedChangesGuard(
    snapshot !== initialSnapshot ||
      (contentBaselineRef.current !== null && state.content !== contentBaselineRef.current),
  );

  const tagInputId = useId();
  const eventPanelId = useId();
  const isBelowMd = useIsBelowMd();
  // 행사 정보는 모바일에서만 접힌다(CSS) — 접혀 있어도 값은 그대로 전송된다.
  const [isEventOpen, setIsEventOpen] = useState(() => countFilledEventFields(initialState) > 0);
  const eventFilledCount = countFilledEventFields(state);

  const update = <K extends keyof NoticeFormState>(key: K, value: NoticeFormState[K]) => {
    setState((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(state);
  };

  const notifyToggleEnabled = state.visibility === 'PUBLIC';
  const isSaveDisabled = isSubmitting || !state.coverImageUrl;

  const expiresAtField = (
    <Field label="만료일 (선택)">
      <input
        type="date"
        value={state.expiresAt ? state.expiresAt.slice(0, 10) : ''}
        onChange={(event) => update('expiresAt', event.target.value ? `${event.target.value}T23:59` : null)}
        className="px-3 py-2 rounded-md border border-field bg-paper text-[13.5px] max-md:min-h-11 max-md:w-full"
      />
    </Field>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-md:accent-ink">
      <Field label="제목 (≤120자)">
        <input
          type="text" maxLength={120}
          value={state.title}
          onChange={(event) => update('title', event.target.value)}
          required
          className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
        />
      </Field>

      <Field label="요약 (≤300자, 카드 노출용)">
        <textarea
          value={state.summary} maxLength={300} rows={2}
          onChange={(event) => update('summary', event.target.value)}
          required
          className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px]"
        />
      </Field>

      <Field label="대표 이미지 (3:4 세로형 권장)">
        <ImageUploader
          value={state.coverImageUrl}
          onChange={(url) => update('coverImageUrl', url)}
          purpose="NOTICE_COVER"
          aspectRatio="3/4"
          placeholder="대표 이미지를 업로드하세요"
          altText="대표 이미지"
          compactOnMobile
        />
      </Field>

      <div>
        <span className="block text-[12.5px] font-semibold text-charcoal-2 mb-1.5">본문</span>
        <NoticeRichEditorLazy
          value={state.content}
          format={state.contentFormat}
          onChange={(html) => {
            if (contentBaselineRef.current === null) contentBaselineRef.current = html;
            update('content', html);
          }}
        />
      </div>

      <Field label="외부 링크 (선택)">
        <input
          type="url"
          value={state.linkUrl}
          onChange={(event) => update('linkUrl', event.target.value)}
          className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
        />
      </Field>

      <fieldset className="space-y-3 rounded-md border border-line p-4 max-md:space-y-0 max-md:rounded-lg max-md:border-0 max-md:bg-paper max-md:p-0 max-md:forced-colors:border">
        <legend className="px-1 text-[12.5px] font-semibold text-charcoal-2 max-md:sr-only">행사 정보 (선택)</legend>
        {isBelowMd && (
          <button
            type="button"
            aria-expanded={isEventOpen}
            aria-controls={eventPanelId}
            onClick={() => setIsEventOpen((isOpen) => !isOpen)}
            className="flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left"
          >
            <span className="mr-auto text-sm font-semibold text-charcoal">행사 정보 (선택)</span>{' '}
            {!isEventOpen && (
              <span className="text-[13px] text-charcoal-2">
                {eventFilledCount > 0 ? `입력 ${eventFilledCount}개` : '일시, 장소, 주최'}
              </span>
            )}
            <ChevronDown
              size={18}
              aria-hidden
              className={cn('shrink-0 text-charcoal-2 motion-safe:transition-transform', isEventOpen && 'rotate-180')}
            />
          </button>
        )}
        <div
          id={eventPanelId}
          // 넓은 화면에서 쓰던 칸이 좁아지며 접히지 않게 한다.
          onFocus={() => setIsEventOpen(true)}
          // 접힌 칸에는 브라우저가 초점을 줄 수 없어 저장이 말없이 막힌다 — 초점을 주기 전에 펼친다.
          onInvalid={() => flushSync(() => setIsEventOpen(true))}
          className={cn('space-y-3 max-md:px-4 max-md:pb-4 max-md:pt-1', !isEventOpen && 'max-md:hidden')}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="block text-[12px] text-charcoal-3 mb-1">시작 일시</span>
              <input
                type="datetime-local"
                value={state.eventStartAt}
                onChange={(event) => update('eventStartAt', event.target.value)}
                className="w-full px-3 py-2 rounded-md border border-field bg-paper text-[13.5px] max-md:min-h-11"
              />
            </label>
            <label className="block">
              <span className="block text-[12px] text-charcoal-3 mb-1">종료 일시</span>
              <input
                type="datetime-local"
                value={state.eventEndAt}
                onChange={(event) => update('eventEndAt', event.target.value)}
                className="w-full px-3 py-2 rounded-md border border-field bg-paper text-[13.5px] max-md:min-h-11"
              />
            </label>
          </div>
          <label className="block">
            <span className="block text-[12px] text-charcoal-3 mb-1">장소</span>
            <input
              type="text" maxLength={200}
              value={state.location}
              onChange={(event) => update('location', event.target.value)}
              className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="block text-[12px] text-charcoal-3 mb-1">주최</span>
              <input
                type="text" maxLength={200}
                value={state.host}
                onChange={(event) => update('host', event.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
              />
            </label>
            <label className="block">
              <span className="block text-[12px] text-charcoal-3 mb-1">대상</span>
              <input
                type="text" maxLength={200}
                value={state.audience}
                onChange={(event) => update('audience', event.target.value)}
                className="w-full px-3.5 py-2 rounded-md border border-field bg-paper text-[14px] max-md:min-h-11"
              />
            </label>
          </div>
        </div>
      </fieldset>

      {/* 만료일은 모바일에서만 카테고리 옆에 선다 — 390px 미만은 날짜가 잘려 한 줄에 하나씩 둔다. */}
      <div className="max-md:grid max-md:grid-cols-1 max-md:gap-6 min-[390px]:max-md:grid-cols-2 min-[390px]:max-md:gap-3">
        <Field label="카테고리">
          <select
            value={state.category}
            onChange={(event) => {
              const next = event.target.value;
              if (next === 'FESTIVAL' || next === 'FAIR' || next === 'FUNDING' || next === 'CONTEST' || next === 'GENERAL') {
                update('category', next);
              }
            }}
            className="px-3 py-2 rounded-md border border-field bg-paper text-[13.5px] max-md:min-h-11 max-md:w-full"
          >
            {NOTICE_CATEGORY_OPTIONS.filter((opt) => opt.value !== 'ALL').map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </Field>
        {isBelowMd && expiresAtField}
      </div>

      {/* 라벨을 텍스트 입력란에만 묶는다(htmlFor) — 묶음 전체를 <label> 로 감싸면 라벨 글자 클릭이 첫 태그 × 를 누른다. */}
      <div>
        <label htmlFor={tagInputId} className="block text-[12.5px] font-semibold text-charcoal-2 mb-1.5">
          태그 (최대 8개)
        </label>
        <NoticeTagInput inputId={tagInputId} value={state.tags} onChange={(next) => update('tags', next)} />
      </div>

      <FieldGroup label="노출 범위">
        <VisibilityPicker
          visibility={state.visibility}
          clubScopeRole={state.clubScopeRole}
          targetClubIds={state.targetClubIds}
          onVisibilityChange={(next) => update('visibility', next)}
          onClubScopeRoleChange={(next) => update('clubScopeRole', next)}
          onTargetClubIdsChange={(next) => update('targetClubIds', next)}
        />
      </FieldGroup>

      {!isBelowMd && expiresAtField}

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
            checked={notifyToggleEnabled ? state.notifyOnPublish : true}
            disabled={!notifyToggleEnabled}
            onChange={(event) => update('notifyOnPublish', event.target.checked)}
            className="max-md:order-last max-md:ml-auto max-md:h-5 max-md:w-5 max-md:shrink-0"
          />
          알림 발송
          {!notifyToggleEnabled && (
            <span className="text-[11.5px] text-charcoal-3 max-md:text-xs">(공개 범위 외에서는 자동 발송)</span>
          )}
        </label>
      </div>

      {isBelowMd ? (
        <AdminBottomBar
          label="공지 저장"
          error={errorMessage}
          note={state.coverImageUrl ? null : `대표 이미지를 올리면 ${mode === 'create' ? '발행' : '저장'}할 수 있어요`}
        >
          <button type="submit" disabled={isSaveDisabled} className="btn btn-primary">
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
              disabled={isSaveDisabled}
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

// 버튼이 든 입력 묶음(노출 범위)용 — <label> 로 감싸면 라벨 글자를 누를 때 안의 첫 버튼이 눌린다
// (노출 범위 첫 항목인 전체 공개로 바뀐다).
function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <span id={labelId} className="block text-[12.5px] font-semibold text-charcoal-2 mb-1.5">{label}</span>
      {children}
    </div>
  );
}
