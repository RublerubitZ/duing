'use client';

import { useState, type FormEvent } from 'react';
import { formatDateTimeKst, useUpdateAdminAssemblySponsorshipMutation } from '@duing/hooks';
import type { AdminAssemblySponsorship } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import {
  parseSponsorshipForm,
  toSponsorshipForm,
  type SponsorshipForm,
} from '../_lib/assemblyForms';
import { FIELDSET_CLASS, FormActions, FormMessage, INPUT_CLASS, PanelCard } from './assemblyUi';

const NUMBER_FIELDS = [
  { key: 'currentAmount', label: '현재 금액 (원)', maxLength: 12 },
  { key: 'targetAmount', label: '목표 금액 (원)', maxLength: 12 },
  { key: 'sponsorCount', label: '후원자 수 (명)', maxLength: 9 },
] as const;

export function SponsorshipPanel({ sponsorship }: { sponsorship: AdminAssemblySponsorship }) {
  const saveMutation = useUpdateAdminAssemblySponsorshipMutation();
  const { addToast } = useToast();
  // 안내(InfoPanel)와 같은 규칙 — 손댄 뒤에는 재조회가 입력을 건드리지 않는다.
  const [draft, setDraft] = useState<{
    form: SponsorshipForm;
    baseUpdatedAt: string | null;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const form = draft?.form ?? toSponsorshipForm(sponsorship);
  // 저장 중에는 내 저장으로 바뀐 값이 먼저 도착하므로 알리지 않는다.
  const changedByOther =
    draft !== null && !saveMutation.isPending && draft.baseUpdatedAt !== sponsorship.updatedAt;
  const { leaveDialog } = useUnsavedChangesGuard(draft !== null);

  const edit = (changes: Partial<SponsorshipForm>) => {
    setErrorMessage(null);
    setDraft((previous) => ({
      form: { ...(previous?.form ?? toSponsorshipForm(sponsorship)), ...changes },
      baseUpdatedAt: previous ? previous.baseUpdatedAt : sponsorship.updatedAt,
    }));
  };

  const discard = () => {
    setDraft(null);
    setErrorMessage(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseSponsorshipForm(form);
    if ('error' in parsed) {
      setErrorMessage(parsed.error);
      return;
    }
    setErrorMessage(null);
    saveMutation.mutate(parsed.payload, {
      onSuccess: () => {
        discard();
        addToast('후원 현황을 저장했어요.');
      },
      onError: (error) =>
        setErrorMessage(extractErrorMessage(error) ?? '저장하지 못했어요. 다시 시도해주세요.'),
    });
  };

  return (
    <PanelCard
      title="후원"
      description={
        sponsorship.updatedAt
          ? `${formatDateTimeKst(sponsorship.updatedAt)} 저장`
          : '아직 저장한 적이 없습니다.'
      }
    >
      <form onSubmit={handleSubmit} onKeyDown={preventEnterSubmit}>
        <fieldset disabled={saveMutation.isPending} className={FIELDSET_CLASS}>
          <Field id="sponsorship-title" label="제목">
            <input
              id="sponsorship-title"
              maxLength={120}
              value={form.title}
              onChange={(event) => edit({ title: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <Field id="sponsorship-body" label="내용">
            <textarea
              id="sponsorship-body"
              rows={4}
              maxLength={3000}
              value={form.body}
              onChange={(event) => edit({ body: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {NUMBER_FIELDS.map((field) => (
              <Field key={field.key} id={`sponsorship-${field.key}`} label={field.label}>
                <input
                  id={`sponsorship-${field.key}`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={field.maxLength}
                  value={form[field.key]}
                  onChange={(event) => edit({ [field.key]: event.target.value })}
                  className={INPUT_CLASS}
                />
              </Field>
            ))}
          </div>
          {changedByOther && (
            <FormMessage tone="notice">
              작성하는 동안 다른 관리자가 후원 현황을 바꿨어요. 저장하면 지금 입력한 내용으로 모두
              바뀝니다. 최신 내용을 보려면 되돌리기를 눌러주세요.
            </FormMessage>
          )}
          {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}
          <FormActions
            isPending={saveMutation.isPending}
            canSave={draft !== null}
            cancelLabel="되돌리기"
            onCancel={draft ? discard : undefined}
          />
        </fieldset>
      </form>
      {leaveDialog}
    </PanelCard>
  );
}
