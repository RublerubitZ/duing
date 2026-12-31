'use client';

import { useRef, useState, type RefObject } from 'react';

import { ApiError } from '@duing/api';
import {
  useClubFeePoliciesQuery,
  useDeleteFeePolicyMutation,
  useUpdateFeePolicyMutation,
} from '@duing/hooks';
import type { FeePolicy } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';

import { billingTypeLabel, formatWon } from '@/app/_lib/feeLabels';

import { CreatePolicyDialog } from './CreatePolicyDialog';
import { LoadingGate } from '@/components/loading/LoadingGate';

type PolicyListProps = {
  clubId: number;
  /** 정책 삭제를 보내거나 다시 시도가 성공한 뒤 포커스를 받을 화면 제목. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
};

export function PolicyList({ clubId, headingRef }: PolicyListProps) {
  const policiesQuery = useClubFeePoliciesQuery(clubId);
  const policies = policiesQuery.data;
  const loadFailure = useLoadFailure(policiesQuery, headingRef);
  const [editTarget, setEditTarget] = useState<FeePolicy | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeePolicy | null>(null);

  if (loadFailure.isShown) {
    return <ListLoadError message="회비 정책을 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />;
  }

  if (!policies) {
    return <LoadingGate label="회비 정책 불러오는 중" className="min-h-0 py-8" />;
  }

  if (policies.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
        <p className="text-sm text-charcoal-2">아직 등록된 회비 정책이 없습니다.</p>
        <p className="mt-1 text-xs text-charcoal-3">
          {'"정책 추가"'} 버튼으로 첫 회비 정책을 만들어 보세요.
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-2">
        {policies.map((policy) => (
          <PolicyRow
            key={policy.id}
            clubId={clubId}
            policy={policy}
            onEdit={() => setEditTarget(policy)}
            onDelete={() => setDeleteTarget(policy)}
          />
        ))}
      </ul>

      {editTarget && (
        <CreatePolicyDialog
          clubId={clubId}
          policy={editTarget}
          onClose={() => setEditTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeletePolicyConfirm
          clubId={clubId}
          policy={deleteTarget}
          headingRef={headingRef}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}

type PolicyRowProps = {
  clubId: number;
  policy: FeePolicy;
  onEdit: () => void;
  onDelete: () => void;
};

function PolicyRow({ clubId, policy, onEdit, onDelete }: PolicyRowProps) {
  const updatePolicy = useUpdateFeePolicyMutation(clubId);
  const { addToast } = useToast();

  const toggleActive = () => {
    updatePolicy.mutate(
      { policyId: policy.id, payload: { active: !policy.active } },
      {
        onError: (error) => {
          addToast(
            error instanceof Error ? error.message : '활성 상태 변경에 실패했습니다.',
            { variant: 'error' },
          );
        },
      },
    );
  };

  return (
    <li
      className={cn(
        'flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3 transition-opacity',
        // 모바일은 이름을 한 줄 위로 올린다 — 한 줄이면 스위치·버튼에 밀려 이름이 잘린다.
        'max-md:flex-col max-md:items-stretch max-md:gap-1 max-md:rounded-lg max-md:border-transparent max-md:bg-card',
        !policy.active && 'opacity-60',
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2 max-md:whitespace-normal max-md:break-keep max-md:text-[15px] max-md:[overflow-wrap:anywhere]">
          {policy.name}
          {policy.targetType === 'SELECTED_MEMBERS' && (
            <span className="ml-2 rounded bg-ink/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-ink max-md:ml-0">
              특정 부원
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-charcoal-3">
          {billingTypeLabel(policy.billingType)} · {formatWon(policy.amount)}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-3 max-md:gap-2">
        <span className="flex items-center gap-2 max-md:mr-auto">
          <span
            className={cn(
              'text-xs font-medium tabular-nums',
              policy.active ? 'text-sage-deep' : 'text-charcoal-3',
            )}
          >
            {policy.active ? '활성' : '비활성'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={policy.active}
            aria-label={`${policy.name} 활성화`}
            disabled={updatePolicy.isPending}
            onClick={toggleActive}
            className={cn(
              'relative h-5 w-9 shrink-0 rounded-full transition-colors',
              "max-md:before:absolute max-md:before:-inset-x-1 max-md:before:-inset-y-3 max-md:before:content-['']",
              'disabled:cursor-not-allowed disabled:opacity-50',
              policy.active ? 'bg-sage' : 'bg-charcoal-3/30',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-paper shadow-sm transition-transform',
                policy.active && 'translate-x-4',
              )}
            />
          </button>
        </span>
        <span className="h-4 w-px bg-line max-md:hidden" aria-hidden />
        <button
          type="button"
          onClick={onEdit}
          className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4 max-md:text-sm"
        >
          수정
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/5 max-md:min-h-11 max-md:px-4 max-md:text-sm"
        >
          삭제
        </button>
      </div>
    </li>
  );
}

type DeletePolicyConfirmProps = {
  clubId: number;
  policy: FeePolicy;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
};

function DeletePolicyConfirm({ clubId, policy, headingRef, onClose }: DeletePolicyConfirmProps) {
  const deletePolicy = useDeleteFeePolicyMutation(clubId);
  const { addToast } = useToast();
  // 보낸 뒤 닫히면 누른 버튼은 곧 없어지거나 잠긴다 — 초점을 화면 제목으로 보낸다.
  const isRequestedRef = useRef(false);

  const confirmDelete = () => {
    isRequestedRef.current = true;
    deletePolicy.mutate(policy.id, {
      onSuccess: () => {
        addToast('회비 정책을 삭제했습니다.');
        onClose();
      },
      onError: (error) => {
        // 409 DeleteForbidden: 청구 이력이 있어 삭제 불가 — 비활성화를 유도한다.
        if (error instanceof ApiError && error.status === 409) {
          addToast('이미 청구 이력이 있는 정책은 삭제할 수 없습니다. 대신 비활성화하세요.', {
            variant: 'error',
          });
        } else {
          addToast(error instanceof Error ? error.message : '정책 삭제에 실패했습니다.', {
            variant: 'error',
          });
        }
        onClose();
      },
    });
  };

  return (
    <ConfirmDialog
      open
      title="회비 정책 삭제"
      description={
        <>
          <span className="font-medium text-ink">{policy.name}</span> 정책을 삭제할까요? 청구 이력이
          있는 정책은 삭제할 수 없습니다.
        </>
      }
      isPending={deletePolicy.isPending}
      busyLabel="회비 정책 삭제 중"
      onCloseAutoFocus={(event) => {
        if (!isRequestedRef.current) return;
        event.preventDefault();
        headingRef?.current?.focus({ preventScroll: true });
      }}
      onConfirm={confirmDelete}
      onCancel={onClose}
    />
  );
}
