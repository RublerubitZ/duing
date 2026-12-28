'use client';

import { useState, type FormEvent } from 'react';
import {
  formatDateTimeKst,
  useChangeAdminAssemblyDonationStatusMutation,
  useDeleteAdminAssemblyDonationMutation,
  useSaveAdminAssemblyDonationMutation,
} from '@duing/hooks';
import type {
  AdminAssemblyDonation,
  AssemblyDonationCategory,
  AssemblyDonationStatus,
} from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { DONATION_CATEGORY_LABELS, DONATION_STATUS_LABELS } from '@/app/assembly/_lib/donationView';
import {
  parseDonationForm,
  toDonationForm,
  type DonationForm,
  type DonationTextField,
} from '../_lib/assemblyForms';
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

const CATEGORIES = Object.keys(DONATION_CATEGORY_LABELS) as AssemblyDonationCategory[];
const STATUSES = Object.keys(DONATION_STATUS_LABELS) as AssemblyDonationStatus[];

export function DonationPanel({ donations }: { donations: AdminAssemblyDonation[] }) {
  const deleteMutation = useDeleteAdminAssemblyDonationMutation();
  const statusMutation = useChangeAdminAssemblyDonationStatusMutation();
  const { addToast } = useToast();
  const [editingId, setEditing] = useState<number | 'new' | null>(null);
  // 고치던 항목을 다른 관리자가 지우면 편집 상태도 푼다 — 남겨 두면 모든 버튼이 잠긴다.
  const editing =
    editingId === 'new' || donations.some(({ id }) => id === editingId) ? editingId : null;
  const [deleteTarget, setDeleteTarget] = useState<AdminAssemblyDonation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeForm = () => setEditing(null);

  const changeStatus = (donation: AdminAssemblyDonation, status: AssemblyDonationStatus) => {
    statusMutation.mutate(
      { donationId: donation.id, status },
      {
        onSuccess: () =>
          addToast(`‘${donation.title}’ 상태를 ${DONATION_STATUS_LABELS[status]}(으)로 바꿨어요.`),
        onError: (error) =>
          addToast(extractErrorMessage(error) ?? '상태를 바꾸지 못했어요. 다시 시도해주세요.'),
      },
    );
  };

  return (
    <PanelCard
      title="후원 목록"
      description="에브리타임 원문을 확인하고 공개된 내용만 옮겨 적습니다. 같은 후원자의 추가 안내는 새로 만들지 말고 기존 항목에 더해주세요."
      action={
        <button
          type="button"
          onClick={() => setEditing('new')}
          disabled={editing !== null}
          className="btn btn-primary shrink-0"
        >
          후원 추가
        </button>
      }
    >
      {editing === 'new' && <DonationEditor donation={null} onClose={closeForm} />}
      {donations.length === 0 && editing !== 'new' && (
        <p className="text-[13px] text-charcoal-3">등록한 후원 없음</p>
      )}
      <ul className="divide-y divide-line">
        {donations.map((donation) =>
          editing === donation.id ? (
            <li key={donation.id} className="py-4">
              <DonationEditor donation={donation} onClose={closeForm} />
            </li>
          ) : (
            <li key={donation.id} className="py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-[15px] font-semibold text-ink-deep">{donation.title}</p>
                  <p className="mt-1 text-[13px] text-charcoal-2">
                    {donation.categories.map((category) => DONATION_CATEGORY_LABELS[category]).join(' · ')}
                    {donation.donor && ` · ${donation.donor}`}
                  </p>
                  {donation.adminMemo && (
                    <p className="mt-1 whitespace-pre-line text-[13px] text-charcoal-3">
                      메모: {donation.adminMemo}
                    </p>
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs tabular-nums text-charcoal-3">
                    {!donation.visible && <Badge tone="neutral">숨김</Badge>}
                    {formatDateTimeKst(donation.updatedAt)}
                  </p>
                </div>
                <RowActions
                  label={donation.title}
                  disabled={editing !== null}
                  onEdit={() => setEditing(donation.id)}
                  onDelete={() => setDeleteTarget(donation)}
                />
              </div>
              <select
                aria-label={`${donation.title} 상태`}
                value={donation.status}
                disabled={editing !== null || statusMutation.isPending}
                onChange={(event) =>
                  changeStatus(donation, event.target.value as AssemblyDonationStatus)
                }
                className={`${INPUT_CLASS} mt-3 max-w-[180px]`}
              >
                <StatusOptions />
              </select>
            </li>
          ),
        )}
      </ul>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="후원 삭제"
        description={
          deleteTarget
            ? `‘${deleteTarget.title}’ 을(를) 삭제할까요? 되돌릴 수 없습니다.`
            : undefined
        }
        isPending={deleteMutation.isPending}
        busyLabel="후원 삭제 중"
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

function StatusOptions() {
  return STATUSES.map((status) => (
    <option key={status} value={status}>
      {DONATION_STATUS_LABELS[status]}
    </option>
  ));
}

type TextInput = {
  name: DonationTextField;
  label: string;
  maxLength: number;
  /** 있으면 여러 줄 입력. */
  rows?: number;
  required?: boolean;
  placeholder?: string;
};

const TEXT_INPUTS: readonly TextInput[] = [
  { name: 'title', label: '제목', maxLength: 120, required: true },
  { name: 'donor', label: '후원자(공개된 정보만)', maxLength: 120, placeholder: '대구대학교 졸업생 (성명 미공개)' },
  { name: 'content', label: '후원 내용·수량', maxLength: 2000, rows: 4, required: true },
  { name: 'period', label: '후원 일시·기간', maxLength: 200 },
  { name: 'pickupPlace', label: '수령 장소', maxLength: 200, rows: 2 },
  { name: 'pickupTime', label: '수령 가능 시간', maxLength: 200 },
  { name: 'pickupMethod', label: '수령 방법', maxLength: 500, rows: 2 },
  { name: 'caution', label: '유의사항', maxLength: 2000, rows: 4 },
  { name: 'story', label: '원문 취지·소개', maxLength: 5000, rows: 6 },
  { name: 'sourceUrl', label: '원문 게시글 링크', maxLength: 500, placeholder: 'https://' },
  { name: 'inquiryUrl', label: '문의 링크', maxLength: 500, placeholder: 'https://open.kakao.com/' },
  { name: 'adminMemo', label: '관리자 메모(공개되지 않음)', maxLength: 1000, rows: 2 },
];

function DonationEditor({
  donation,
  onClose,
}: {
  donation: AdminAssemblyDonation | null;
  onClose: () => void;
}) {
  const saveMutation = useSaveAdminAssemblyDonationMutation();
  const { addToast } = useToast();
  const [form, setForm] = useState<DonationForm>(() => toDonationForm(donation));
  const [isDirty, setIsDirty] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { leaveDialog } = useUnsavedChangesGuard(isDirty);
  const [baseUpdatedAt] = useState(donation?.updatedAt);
  // 저장이 전체 교체라, 그사이 바뀐 값(상태 등)을 모르고 되돌리지 않게 알린다.
  const changedByOther =
    donation?.updatedAt !== baseUpdatedAt && !saveMutation.isPending && !saveMutation.isSuccess;

  const edit = (changes: Partial<DonationForm>) => {
    setIsDirty(true);
    setErrorMessage(null);
    setForm((previous) => ({ ...previous, ...changes }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseDonationForm(form);
    if ('error' in parsed) {
      setErrorMessage(parsed.error);
      return;
    }
    setErrorMessage(null);
    saveMutation.mutate(
      { donationId: donation?.id ?? null, payload: parsed.payload },
      {
        onSuccess: () => {
          addToast('후원을 저장했어요.');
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
      aria-label={donation ? '후원 수정' : '후원 추가'}
      className="rounded-lg border border-line p-4"
    >
      <fieldset disabled={saveMutation.isPending} className={FIELDSET_CLASS}>
        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold text-ink">분류 (여러 개 가능)</legend>
          <div className="mt-1 flex flex-wrap gap-x-5">
            {CATEGORIES.map((category) => (
              <label
                key={category}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-charcoal"
              >
                <input
                  type="checkbox"
                  checked={form.categories.includes(category)}
                  onChange={(event) =>
                    edit({
                      categories: event.target.checked
                        ? [...form.categories, category]
                        : form.categories.filter((chosen) => chosen !== category),
                    })
                  }
                  className="h-5 w-5 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                />
                {DONATION_CATEGORY_LABELS[category]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field id="donation-status" label="상태" required>
          <select
            id="donation-status"
            value={form.status}
            onChange={(event) => edit({ status: event.target.value as AssemblyDonationStatus })}
            className={INPUT_CLASS}
          >
            <StatusOptions />
          </select>
        </Field>
        {TEXT_INPUTS.map(({ name, label, maxLength, rows, required, placeholder }) => {
          const inputProps = {
            id: `donation-${name}`,
            maxLength,
            placeholder,
            value: form[name],
            onChange: (event: { target: { value: string } }) => edit({ [name]: event.target.value }),
            className: INPUT_CLASS,
          };
          return (
            <Field key={name} id={inputProps.id} label={label} required={required}>
              {rows ? <textarea rows={rows} {...inputProps} /> : <input {...inputProps} />}
            </Field>
          );
        })}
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
