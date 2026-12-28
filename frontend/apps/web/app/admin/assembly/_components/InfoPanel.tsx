'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAdminAssemblyQuery, useUpdateAdminAssemblyInfoMutation } from '@duing/hooks';
import type { AdminAssemblyInfo } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import {
  newAgendaLine,
  parseInfoForm,
  toInfoForm,
  type AgendaLine,
  type AssemblyInfoForm,
} from '../_lib/assemblyForms';
import { AgendaVoteFields } from './AgendaVoteFields';
import { FIELDSET_CLASS, FormActions, FormMessage, INPUT_CLASS, PanelCard } from './assemblyUi';

const AGENDA_MAX_LINES = 20;
// 서버의 안건 한도 300자에서 표결 결과를 덧붙일 자리를 뺀다.
const AGENDA_TITLE_MAX_LENGTH = 230;

/** 저장이 전체 교체라 불러온 안내(info)가 있을 때만 이 폼을 그린다. */
export function InfoPanel({
  info,
  attendeeCount,
}: {
  info: AdminAssemblyInfo;
  attendeeCount: number;
}) {
  const { refetch } = useAdminAssemblyQuery();
  const saveMutation = useUpdateAdminAssemblyInfoMutation();
  const { addToast } = useToast();

  // 손대기 전에는 서버 값을 따라가고, 손댄 뒤에는 재조회가 입력을 건드리지 않는다.
  const [draft, setDraft] = useState<{ form: AssemblyInfoForm; base: AdminAssemblyInfo } | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [addedAgendaId, setAddedAgendaId] = useState<number | null>(null);
  const form = draft?.form ?? toInfoForm(info);
  // 저장 중에는 내 저장으로 바뀐 값이 먼저 도착하므로 알리지 않는다.
  const changedByOther =
    draft !== null &&
    !saveMutation.isPending &&
    JSON.stringify(draft.base) !== JSON.stringify(info);
  const { leaveDialog } = useUnsavedChangesGuard(draft !== null);

  const edit = (changes: Partial<AssemblyInfoForm>) => {
    setErrorMessage(null);
    setDraft((previous) => ({
      form: { ...(previous?.form ?? toInfoForm(info)), ...changes },
      base: previous?.base ?? info,
    }));
  };

  const discard = () => {
    setDraft(null);
    setErrorMessage(null);
  };

  const addAgendaLine = () => {
    const id = Math.max(-1, ...form.agenda.map((line) => line.id)) + 1;
    setAddedAgendaId(id);
    edit({ agenda: [...form.agenda, newAgendaLine(id)] });
  };

  const editAgendaLine = (lineId: number, changes: Partial<AgendaLine>) =>
    edit({
      agenda: form.agenda.map((other) => (other.id === lineId ? { ...other, ...changes } : other)),
    });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    const parsed = parseInfoForm(form);
    if ('error' in parsed) {
      setErrorMessage(parsed.error);
      return;
    }
    // 전체 교체라 다른 관리자가 방금 적은 표수를 지울 수 있다 — 저장 직전에 다시 받아, 모르고 덮는 저장만 멈춘다.
    setIsChecking(true);
    const latest = await refetch();
    setIsChecking(false);
    if (latest.isError || !latest.data) {
      setErrorMessage('최신 내용을 확인하지 못해 저장하지 않았어요. 다시 시도해주세요.');
      return;
    }
    // 누를 때 화면이 알던 값(info)과 다르면 멈춘다 — 새 값이 도착해 아래 안내가 나오고, 보고 다시 누르면 저장된다.
    if (JSON.stringify(latest.data.info) !== JSON.stringify(info)) return;
    saveMutation.mutate(parsed.payload, {
      onSuccess: () => {
        discard();
        addToast('총회 안내를 저장했어요.');
      },
      onError: (error) =>
        setErrorMessage(extractErrorMessage(error) ?? '저장하지 못했어요. 다시 시도해주세요.'),
    });
  };

  return (
    <PanelCard title="총회 안내" description="비워 둔 항목은 총회 화면에 ‘공지 예정’으로 보입니다.">
      <form onSubmit={(event) => void handleSubmit(event)} onKeyDown={preventEnterSubmit}>
        <fieldset disabled={isChecking || saveMutation.isPending} className={FIELDSET_CLASS}>
          <Field id="assembly-slogan" label="슬로건">
            <input
              id="assembly-slogan"
              maxLength={120}
              value={form.slogan}
              onChange={(event) => edit({ slogan: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <Field id="assembly-message" label="메시지">
            <textarea
              id="assembly-message"
              rows={3}
              maxLength={500}
              value={form.message}
              onChange={(event) => edit({ message: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="assembly-starts-at" label="총회 일시">
              <input
                id="assembly-starts-at"
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) => edit({ startsAt: event.target.value })}
                className={INPUT_CLASS}
              />
            </Field>
            <Field id="assembly-entry-starts-at" label="입장 시작">
              <input
                id="assembly-entry-starts-at"
                type="datetime-local"
                value={form.entryStartsAt}
                onChange={(event) => edit({ entryStartsAt: event.target.value })}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <Field id="assembly-place" label="장소">
            <input
              id="assembly-place"
              maxLength={120}
              value={form.place}
              onChange={(event) => edit({ place: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <Field id="assembly-eligibility" label="참석 대상">
            <textarea
              id="assembly-eligibility"
              rows={2}
              maxLength={300}
              value={form.eligibility}
              onChange={(event) => edit({ eligibility: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>

          <div role="group" aria-label="안건">
            <p className="mb-1.5 text-sm font-semibold text-ink">안건</p>
            <ul className="space-y-5">
              {form.agenda.map((line, index) => (
                <li key={line.id}>
                  <div className="flex items-center gap-1">
                    <input
                      aria-label={`안건 ${index + 1}`}
                      maxLength={AGENDA_TITLE_MAX_LENGTH}
                      autoFocus={line.id === addedAgendaId}
                      value={line.text}
                      onChange={(event) => editAgendaLine(line.id, { text: event.target.value })}
                      className={INPUT_CLASS}
                    />
                    <button
                      type="button"
                      aria-label={`안건 ${index + 1} 삭제`}
                      onClick={() =>
                        edit({ agenda: form.agenda.filter((other) => other.id !== line.id) })
                      }
                      className="btn btn-danger-quiet h-11 w-11 shrink-0 p-0"
                    >
                      <X size={18} aria-hidden />
                    </button>
                  </div>
                  <AgendaVoteFields
                    line={line}
                    agendaNumber={index + 1}
                    attendeeCount={attendeeCount}
                    onChange={(changes) => editAgendaLine(line.id, changes)}
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={addAgendaLine}
              disabled={form.agenda.length >= AGENDA_MAX_LINES}
              className="btn btn-secondary mt-2"
            >
              안건 추가
            </button>
          </div>

          <Field id="assembly-entry-guide" label="입장 안내">
            <textarea
              id="assembly-entry-guide"
              rows={5}
              maxLength={3000}
              value={form.entryGuide}
              onChange={(event) => edit({ entryGuide: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>

          {changedByOther && (
            <FormMessage tone="notice">
              작성하는 동안 다른 관리자가 안내를 바꿨어요. 저장하면 지금 입력한 내용으로 모두
              바뀝니다. 최신 내용을 보려면 되돌리기를 눌러주세요.
            </FormMessage>
          )}
          {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}
          <FormActions
            isPending={isChecking || saveMutation.isPending}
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
