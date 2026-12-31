'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  formatDateKst,
  useAdminPromotionListQuery,
  useDeletePromotionMutation,
} from '@duing/hooks';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { toRoute } from '@/app/_lib/route';
import { useManagedRow } from '../../_components/AdminManagedList';
import { AdminPromotionList } from '../_components/AdminPromotionList';
import { AdminPromotionsFilterBar } from '../_components/AdminPromotionsFilterBar';
import { AdminPromotionsTable } from '../_components/AdminPromotionsTable';
import { RENDER_MODE_LABEL } from '../_lib/promotionLabels';

type ActiveFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

const PAGE_SIZE = 20;

function toActiveParam(filter: ActiveFilter): boolean | undefined {
  if (filter === 'ACTIVE') return true;
  if (filter === 'INACTIVE') return false;
  return undefined;
}

export function AdminPromotionsListPage() {
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('ALL');
  const [page, setPage] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  // 삭제 실패는 확인 모달 안에 남긴다(공통 규칙) — 목록 위에 그리면 오버레이 뒤에 갇힌다.
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const listQuery = useAdminPromotionListQuery({
    active: toActiveParam(activeFilter),
    page,
    size: PAGE_SIZE,
  });
  const deleteMutation = useDeletePromotionMutation();
  const managed = useManagedRow(listQuery.data?.content);

  const items = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className="mb-6 flex items-center justify-between max-md:mb-0">
        <div className="max-md:sr-only">
          <h1 className="text-[22px] font-bold text-ink">홍보 배너 관리</h1>
          <p className="mt-1 text-[13.5px] text-charcoal-2">배너를 등록·수정·삭제합니다.</p>
        </div>
        <Link
          href="/admin/promotions/new"
          className="px-4 py-2 rounded-full bg-ink text-paper text-[13.5px] font-semibold max-md:hidden"
        >
          + 배너 등록
        </Link>
      </header>

      <div className="mb-5 max-md:mb-0">
        <AdminPromotionsFilterBar
          activeFilter={activeFilter}
          onActiveFilterChange={(next) => {
            setActiveFilter(next);
            setPage(0);
          }}
        />
      </div>

      <div {...managed.listBoxProps('배너 목록')}>
        {listQuery.isLoading && <LoadingGate className="min-h-0 py-12" label="배너 목록 불러오는 중" />}
        {listQuery.isError && (
          <p className="py-12 text-center text-coral-deep text-[13px]">목록을 불러오지 못했습니다.</p>
        )}
        {listQuery.isSuccess &&
          (managed.isBelowMd && items.length > 0 ? (
            <AdminPromotionList items={items} onManage={managed.open} />
          ) : (
            <AdminPromotionsTable
              items={items}
              onDeleteClick={(id, title) => setDeleteTarget({ id, title })}
            />
          ))}

        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      {managed.item && (
        <ActionSheet
          title={managed.item.title}
          description={`${RENDER_MODE_LABEL[managed.item.renderMode]} · ${managed.item.createdBy.name} · ${formatDateKst(managed.item.createdAt)} 등록`}
          busy={deleteMutation.isPending}
          onClose={managed.close}
          onCloseAutoFocus={managed.handleSheetCloseFocus}
        >
          <div className="flex flex-col">
            <ActionItem
              label="수정"
              result="그림, 글, 연결 대상, 노출 기간을 바꿉니다"
              href={toRoute(`/admin/promotions/${managed.item.id}/edit`)}
            />
            <ActionItem danger label="삭제" result="한 번 더 확인합니다" onClick={() => setDeleteTarget(managed.item)} />
          </div>
        </ActionSheet>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="배너를 삭제할까요?"
        description={deleteTarget ? `"${deleteTarget.title}" 배너가 더 이상 노출되지 않습니다.` : undefined}
        isPending={deleteMutation.isPending}
        busyLabel="배너 삭제 중"
        errorMessage={deleteError}
        onCloseAutoFocus={managed.handleConfirmCloseFocus}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          setDeleteError(null);
          deleteMutation.mutate(deleteTarget.id, {
            onSuccess: () => {
              setDeleteTarget(null);
              managed.finish();
            },
            onError: (error) => setDeleteError(extractErrorMessage(error) ?? '삭제에 실패했습니다.'),
          });
        }}
      >
        <DoubleTapGuard />
      </ConfirmDialog>
    </main>
  );
}
