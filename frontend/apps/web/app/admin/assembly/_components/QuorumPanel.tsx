'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '@duing/api';
import {
  formatDateTimeKst,
  useAdminAssemblyQuery,
  useUpdateAdminAssemblyQuorumMutation,
} from '@duing/hooks';
import type { AdminAssembly, AdminAssemblyQuorum } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { parseCount } from '../_lib/assemblyForms';
import { AssemblyMilestonePanel } from './AssemblyMilestonePanel';
import { QuorumReachedNotice } from './QuorumReachedNotice';
import { ResultImagePanel } from './ResultImagePanel';
import { FIELDSET_CLASS, FormActions, FormMessage, INPUT_CLASS, PanelCard } from './assemblyUi';

const QUICK_STEPS = [
  { delta: -1, label: '−1' },
  { delta: 1, label: '+1' },
  { delta: 10, label: '+10' },
] as const;

/** base = 입력을 시작할 때(또는 충돌 뒤 다시) 본 서버 값. 저장할 때 expected* 로 보낸다. */
type QuorumDraft = {
  current: string;
  target: string;
  base: Pick<AdminAssemblyQuorum, 'current' | 'target'>;
};

const people = (count: number) => `${count.toLocaleString('ko-KR')}명`;
const targetText = (target: number | null) =>
  target === null ? '목표 미정' : `목표 ${people(target)}`;

const toDraft = (quorum: AdminAssemblyQuorum): QuorumDraft => ({
  current: String(quorum.current),
  target: quorum.target === null ? '' : String(quorum.target),
  base: { current: quorum.current, target: quorum.target },
});

export function QuorumPanel({ assembly }: { assembly: AdminAssembly }) {
  const { quorum, quorumHistory } = assembly;
  const { refetch } = useAdminAssemblyQuery();
  const saveMutation = useUpdateAdminAssemblyQuorumMutation();
  const { addToast } = useToast();

  // 손대기 전에는 서버 값을 그대로 따라가고, 손댄 뒤에는 재조회가 입력을 건드리지 않는다.
  const [draft, setDraft] = useState<QuorumDraft | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const form = draft ?? toDraft(quorum);

  const edit = (change: (previous: QuorumDraft) => Partial<QuorumDraft>) => {
    setErrorMessage(null);
    setDraft((previous) => {
      const base = previous ?? toDraft(quorum);
      return { ...base, ...change(base) };
    });
  };

  const discard = () => {
    setDraft(null);
    setConflictMessage(null);
    setErrorMessage(null);
  };

  const showConflict = async () => {
    const latest = await refetch();
    if (latest.isError || !latest.data) {
      setConflictMessage(
        '다른 관리자가 먼저 바꿨어요. 지금 값을 불러오지 못했어요. 다시 저장해주세요.',
      );
      return;
    }
    const latestQuorum = latest.data.quorum;
    setDraft(
      (previous) =>
        previous && {
          ...previous,
          base: { current: latestQuorum.current, target: latestQuorum.target },
        },
    );
    setConflictMessage(
      `다른 관리자가 먼저 바꿨어요. 지금 값은 ${people(latestQuorum.current)} · ${targetText(latestQuorum.target)}. 다시 저장하면 입력한 값으로 바뀝니다.`,
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const current = parseCount(form.current);
    if (current === null) {
      setErrorMessage('현재 인원은 0 이상의 숫자로 입력해주세요.');
      return;
    }
    const target = parseCount(form.target);
    if (form.target.trim() !== '' && !target) {
      setErrorMessage('목표 인원은 1 이상의 숫자로 입력해주세요.');
      return;
    }
    setErrorMessage(null);
    setConflictMessage(null);
    saveMutation.mutate(
      {
        current,
        target,
        expectedCurrent: form.base.current,
        expectedTarget: form.base.target,
      },
      {
        onSuccess: () => {
          discard();
          addToast(`정족수를 ${people(current)}으로 저장했어요.`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) {
            void showConflict();
            return;
          }
          setErrorMessage(extractErrorMessage(error) ?? '저장하지 못했어요. 다시 시도해주세요.');
        },
      },
    );
  };

  const percent = quorum.target ? Math.floor((quorum.current / quorum.target) * 100) : null;

  return (
    <div className="space-y-5">
      <PanelCard
        title="정족수"
        description={
          quorum.updatedAt
            ? `${formatDateTimeKst(quorum.updatedAt)} 저장`
            : '아직 저장한 적이 없습니다.'
        }
      >
        <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <strong className="text-[36px] font-bold leading-tight text-ink-deep">
            {people(quorum.current)}
          </strong>
          <span className="text-[15px] text-charcoal-2">
            {targetText(quorum.target)}
            {percent !== null && ` · ${percent}%`}
          </span>
        </p>
        {percent !== null && (
          <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-sage-mist">
            <div
              className="h-full rounded-full bg-ink"
              style={{ width: `${Math.min(100, percent)}%` }}
            />
          </div>
        )}

        <QuorumReachedNotice assembly={assembly} />

        <form onSubmit={handleSubmit} className="mt-6">
          <fieldset disabled={saveMutation.isPending} className={FIELDSET_CLASS}>
            <Field id="quorum-current" label="현재 인원">
              <input
                id="quorum-current"
                inputMode="numeric"
                autoComplete="off"
                maxLength={9}
                value={form.current}
                onChange={(event) => {
                  const { value } = event.target;
                  edit(() => ({ current: value }));
                }}
                className={INPUT_CLASS}
              />
            </Field>
            <div role="group" aria-label="현재 인원 빠른 입력" className="grid grid-cols-3 gap-2">
              {QUICK_STEPS.map((step) => (
                <button
                  key={step.delta}
                  type="button"
                  onClick={() =>
                    edit((previous) => ({
                      current: String(
                        Math.max(
                          0,
                          (parseCount(previous.current) ?? previous.base.current) + step.delta,
                        ),
                      ),
                    }))
                  }
                  className="btn btn-secondary min-h-12 text-base tabular-nums"
                >
                  {step.label}
                </button>
              ))}
            </div>
            <Field
              id="quorum-target"
              label="목표 인원"
              hint={
                <p className="mt-1 text-xs text-charcoal-3">
                  비워 두면 총회 화면에 &lsquo;공지 예정&rsquo;으로 보입니다.
                </p>
              }
            >
              <input
                id="quorum-target"
                inputMode="numeric"
                autoComplete="off"
                maxLength={9}
                value={form.target}
                onChange={(event) => {
                  const { value } = event.target;
                  edit(() => ({ target: value }));
                }}
                className={INPUT_CLASS}
              />
            </Field>
            {conflictMessage && <FormMessage tone="notice">{conflictMessage}</FormMessage>}
            {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}
            <FormActions
              isPending={saveMutation.isPending}
              canSave={draft !== null}
              cancelLabel="되돌리기"
              onCancel={draft ? discard : undefined}
            />
          </fieldset>
        </form>
      </PanelCard>

      <AssemblyMilestonePanel milestone="OPENED" notices={assembly.notices} />
      <AssemblyMilestonePanel milestone="CLOSED" notices={assembly.notices} />
      <ResultImagePanel assembly={assembly} />

      <PanelCard title="변경 이력" description="최근 50건까지 보입니다.">
        {quorumHistory.length === 0 ? (
          <p className="text-[13px] text-charcoal-3">변경 이력 없음</p>
        ) : (
          <ul className="divide-y divide-line">
            {quorumHistory.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-[13px]"
              >
                <span className="font-semibold tabular-nums text-charcoal">
                  {people(entry.current)} · {targetText(entry.target)}
                </span>
                <span className="tabular-nums text-charcoal-3">
                  {entry.changedByName ?? '알 수 없음'} · {formatDateTimeKst(entry.changedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}
