'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { PromotionRequestStatus } from '@duing/types';
import { formatDateTimeKst, useAdminPromotionRequestListQuery } from '@duing/hooks';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { AdminRequestList } from '../../_components/AdminRequestList';
import { AdminStatusPills } from '../../_components/AdminStatusPills';
import { pickSearchParam } from '../../_lib/searchParamChoice';
import { AdminPromotionRequestsFilterBar } from '../_components/AdminPromotionRequestsFilterBar';
import { AdminPromotionRequestsTable } from '../_components/AdminPromotionRequestsTable';
import {
  PROMOTION_REQUEST_STATUS_BADGE_CLASS,
  PROMOTION_REQUEST_STATUS_LABEL,
} from '../_lib/promotionRequestLabels';

const PAGE_SIZE = 20;

const STATUS_TABS: (PromotionRequestStatus | 'ALL')[] = [
  'ALL',
  'PENDING',
  'ACCEPTED',
  'REJECTED',
];

export function AdminPromotionRequestsListPage() {
  const searchParams = useSearchParams();
  // 총동연 홈 영역 칸이 ?status= 로 첫 탭을 고른다. 주소만 바뀐 이동(사이드바로 같은 메뉴)에도 첫 값부터 다시 시작하도록 key 로 초기화한다.
  const initialStatus = pickSearchParam(searchParams.get('status'), STATUS_TABS) ?? 'ALL';
  return <AdminPromotionRequestsList key={initialStatus} initialStatus={initialStatus} />;
}

function AdminPromotionRequestsList({ initialStatus }: { initialStatus: PromotionRequestStatus | 'ALL' }) {
  const [statusFilter, setStatusFilter] = useState<PromotionRequestStatus | 'ALL'>(initialStatus);
  const [clubIdInput, setClubIdInput] = useState('');
  const [page, setPage] = useState(0);
  const isBelowMd = useIsBelowMd();

  const parsedClubId =
    clubIdInput.trim() !== '' ? Number(clubIdInput) : undefined;

  const listQuery = useAdminPromotionRequestListQuery({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    clubId: parsedClubId,
    page,
    size: PAGE_SIZE,
  });

  const items = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  const handleStatusTabChange = (next: PromotionRequestStatus | 'ALL') => {
    setStatusFilter(next);
    setPage(0);
  };

  const handleClubIdInputChange = (next: string) => {
    setClubIdInput(next);
    setPage(0);
  };

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className="mb-6 max-md:sr-only">
        <h1 className="text-[22px] font-bold text-ink">홍보 요청 관리</h1>
        <p className="mt-1 text-[13.5px] text-charcoal-2">
          접수된 동아리 홍보 요청을 확인하고 처리합니다.
        </p>
      </header>

      <AdminStatusPills
        options={STATUS_TABS.map((tab) => ({ value: tab, label: tab === 'ALL' ? '전체' : PROMOTION_REQUEST_STATUS_LABEL[tab] }))}
        value={statusFilter}
        onChange={handleStatusTabChange}
      />

      <div className="mb-5 max-md:mb-3 max-md:flex max-md:min-h-11 max-md:items-center max-md:justify-between max-md:gap-3">
        {isBelowMd && (
          <p className="text-[13px] text-charcoal-2">
            {listQuery.isSuccess && `${listQuery.data.totalElements.toLocaleString('ko-KR')}건`}
          </p>
        )}
        <AdminPromotionRequestsFilterBar
          status={statusFilter}
          clubIdInput={clubIdInput}
          onStatusChange={handleStatusTabChange}
          onClubIdInputChange={handleClubIdInputChange}
        />
      </div>

      {listQuery.isLoading && <LoadingGate label="홍보 요청 목록 불러오는 중" />}
      {listQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">목록을 불러오지 못했습니다.</p>
      )}
      {listQuery.isSuccess &&
        (isBelowMd ? (
          <AdminRequestList
            items={items.map((request) => ({
              id: request.id,
              href: toRoute(`/admin/promotion-requests/${request.id}`),
              title: request.club.name,
              badge: {
                label: PROMOTION_REQUEST_STATUS_LABEL[request.status],
                className: PROMOTION_REQUEST_STATUS_BADGE_CLASS[request.status],
              },
              detail: request.title,
              timestamp: `${request.requester.name} · ${formatDateTimeKst(request.createdAt)} 신청`,
            }))}
            emptyText="조건에 맞는 홍보 요청이 없습니다."
          />
        ) : (
          <AdminPromotionRequestsTable items={items} />
        ))}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </main>
  );
}
