'use client';

import { useState, type FormEvent } from 'react';
import {
  useDeleteAdminAssemblyPrepaidMutation,
  useSaveAdminAssemblyPrepaidMutation,
} from '@duing/hooks';
import type { AdminAssemblyPrepaid } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { parsePrepaidForm, toPrepaidForm, type PrepaidForm } from '../_lib/assemblyForms';
import {
  Badge,
  FIELDSET_CLASS,
  FormActions,
  FormMessage,
  INPUT_CLASS,
  PanelCard,
  RowActions,
  VisibleCheckbox,
} from './assemblyUi';

export function PrepaidPanel({ prepaids }: { prepaids: AdminAssemblyPrepaid[] }) {
  const deleteMutation = useDeleteAdminAssemblyPrepaidMutation();
  const [editingId, setEditing] = useState<number | 'new' | null>(null);
  // 고치던 항목을 다른 관리자가 지우면 편집 상태도 푼다 — 남겨 두면 모든 버튼이 잠긴다.
  const editing =
    editingId === 'new' || prepaids.some(({ id }) => id === editingId) ? editingId : null;
  const [deleteTarget, setDeleteTarget] = useState<AdminAssemblyPrepaid | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeForm = () => setEditing(null);

  return (
    <PanelCard
      title="선결제"
      description="매장에 미리 결제해 둔 물품입니다."
      action={
        <button
          type="button"
          onClick={() => setEditing('new')}
          disabled={editing !== null}
          className="btn btn-primary shrink-0"
        >
          선결제 추가
        </button>
      }
    >
      {editing === 'new' && <PrepaidEditor prepaid={null} onClose={closeForm} />}
      {prepaids.length === 0 && editing !== 'new' && (
        <p className="text-[13px] text-charcoal-3">등록한 선결제 없음</p>
      )}
      <ul className="divide-y divide-line">
        {prepaids.map((prepaid) =>
          editing === prepaid.id ? (
            <li key={prepaid.id} className="py-4">
              <PrepaidEditor prepaid={prepaid} onClose={closeForm} />
            </li>
          ) : (
            <li key={prepaid.id} className="flex items-start justify-between gap-3 py-4">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-[15px] font-semibold text-ink-deep">
                  {prepaid.store} · {prepaid.item}
                </p>
                <p className="mt-1 text-[13px] tabular-nums text-charcoal-2">
                  {prepaid.remainingQuantity.toLocaleString('ko-KR')}개 남음 / 전체{' '}
                  {prepaid.totalQuantity.toLocaleString('ko-KR')}개
                </p>
                {prepaid.usageGuide && (
                  <p className="mt-1 whitespace-pre-line text-[13px] text-charcoal-3">
                    {prepaid.usageGuide}
                  </p>
                )}
                {!prepaid.visible && (
                  <p className="mt-2">
                    <Badge tone="neutral">숨김</Badge>
                  </p>
                )}
              </div>
              <RowActions
                label={`${prepaid.store} ${prepaid.item}`}
                disabled={editing !== null}
                onEdit={() => setEditing(prepaid.id)}
                onDelete={() => setDeleteTarget(prepaid)}
              />
            </li>
          ),
        )}
      </ul>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="선결제 삭제"
        description={
          deleteTarget
            ? `${deleteTarget.store} · ${deleteTarget.item} 을(를) 삭제할까요? 되돌릴 수 없습니다.`
            : undefined
        }
        isPending={deleteMutation.isPending}
        busyLabel="선결제 삭제 중"
        errorMessage={deleteError}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          setDeleteError(null);
          deleteMutation.mutate(deleteTarget.id, {
            onSuccess: () => setDeleteTarget(null),
            onError: (error) => setDeleteError(extractErrorMessage(error) ?? '삭제하지 못했어요.'),
          });
        }}
      />
    </PanelCard>
  );
}

function PrepaidEditor({
  prepaid,
  onClose,
}: {
  prepaid: AdminAssemblyPrepaid | null;
  onClose: () => void;
}) {
  const saveMutation = useSaveAdminAssemblyPrepaidMutation();
  const { addToast } = useToast();
  const [form, setForm] = useState<PrepaidForm>(() => toPrepaidForm(prepaid));
  const [isDirty, setIsDirty] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { leaveDialog } = useUnsavedChangesGuard(isDirty);
  const [baseUpdatedAt] = useState(prepaid?.updatedAt);
  // 저장이 전체 교체라, 그사이 바뀐 값(남은 수량 등)을 모르고 되돌리지 않게 알린다.
  const changedByOther =
    prepaid?.updatedAt !== baseUpdatedAt && !saveMutation.isPending && !saveMutation.isSuccess;

  const edit = (changes: Partial<PrepaidForm>) => {
    setIsDirty(true);
    setErrorMessage(null);
    setForm((previous) => ({ ...previous, ...changes }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parsePrepaidForm(form);
    if ('error' in parsed) {
      setErrorMessage(parsed.error);
      return;
    }
    setErrorMessage(null);
    saveMutation.mutate(
      { prepaidId: prepaid?.id ?? null, payload: parsed.payload },
      {
        onSuccess: () => {
          addToast('선결제를 저장했어요.');
          onClose();
        },
        onError: (error) =>
          setErrorMessage(extractErrorMessage(error) ?? '저장하지 못했어요. 다시 시도해주세요.'),
      },
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={preventEnterSubmit}
      aria-label={prepaid ? '선결제 수정' : '선결제 추가'}
      className="rounded-lg border border-line p-4"
    >
      <fieldset disabled={saveMutation.isPending} className={FIELDSET_CLASS}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field id="prepaid-store" label="매장" required>
            <input
              id="prepaid-store"
              maxLength={80}
              value={form.store}
              onChange={(event) => edit({ store: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <Field id="prepaid-item" label="품목" required>
            <input
              id="prepaid-item"
              maxLength={120}
              value={form.item}
              onChange={(event) => edit({ item: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field id="prepaid-total" label="전체 수량" required>
            <input
              id="prepaid-total"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={form.totalQuantity}
              onChange={(event) => edit({ totalQuantity: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
          <Field id="prepaid-remaining" label="남은 수량" required>
            <input
              id="prepaid-remaining"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={form.remainingQuantity}
              onChange={(event) => edit({ remainingQuantity: event.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <Field id="prepaid-guide" label="이용 방법">
          <textarea
            id="prepaid-guide"
            rows={3}
            maxLength={500}
            value={form.usageGuide}
            onChange={(event) => edit({ usageGuide: event.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <VisibleCheckbox checked={form.visible} onChange={(visible) => edit({ visible })} />
        {changedByOther && (
          <FormMessage tone="notice">
            작성하는 동안 다른 관리자가 이 항목을 바꿨어요. 저장하면 지금 입력한 내용으로 모두
            바뀝니다. 최신 내용을 보려면 취소한 뒤 다시 열어주세요.
          </FormMessage>
        )}
        {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}
        <FormActions isPending={saveMutation.isPending} onCancel={onClose} />
      </fieldset>
      {leaveDialog}
    </form>
  );
}
