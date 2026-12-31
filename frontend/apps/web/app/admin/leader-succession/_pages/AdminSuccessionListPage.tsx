'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { SuccessionStatus } from '@duing/types';
import { formatDateTimeKst, useAdminSuccessionListQuery } from '@duing/hooks';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { AdminRequestList } from '../../_components/AdminRequestList';
import { AdminStatusPills } from '../../_components/AdminStatusPills';
import { pickSearchParam } from '../../_lib/searchParamChoice';
import { AdminSuccessionFilterBar } from '../_components/AdminSuccessionFilterBar';
import { AdminSuccessionTable } from '../_components/AdminSuccessionTable';
import { SUCCESSION_STATUS_BADGE_CLASS, SUCCESSION_STATUS_LABEL } from '../_lib/successionLabels';

const PAGE_SIZE = 20;

const STATUS_TABS: (SuccessionStatus | 'ALL')[] = ['ALL', 'PENDING', 'APPROVED', 'REJECTED'];

export function AdminSuccessionListPage() {
  const searchParams = useSearchParams();
  // 총동연 홈 영역 칸이 ?status= 로 첫 탭을 고른다. 주소만 바뀐 이동(사이드바로 같은 메뉴)에도 첫 값부터 다시 시작하도록 key 로 초기화한다.
  const initialStatus = pickSearchParam(searchParams.get('status'), STATUS_TABS) ?? 'ALL';
  return <AdminSuccessionList key={initialStatus} initialStatus={initialStatus} />;
}

function AdminSuccessionList({ initialStatus }: { initialStatus: SuccessionStatus | 'ALL' }) {
  const [statusFilter, setStatusFilter] = useState<SuccessionStatus | 'ALL'>(initialStatus);
  const [clubIdInput, setClubIdInput] = useState('');
  const [page, setPage] = useState(0);
  const isBelowMd = useIsBelowMd();

  const parsedClubId = clubIdInput.trim() !== '' ? Number(clubIdInput) : undefined;

  const listQuery = useAdminSuccessionListQuery({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    clubId: parsedClubId,
    page,
    size: PAGE_SIZE,
  });

  const items = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  const handleStatusTabChange = (next: SuccessionStatus | 'ALL') => {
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
        <h1 className="text-[22px] font-bold text-ink">회장 승계 관리</h1>
        <p className="mt-1 text-[13.5px] text-charcoal-2">접수된 회장 승계 요청을 확인하고 처리합니다.</p>
      </header>

      <AdminStatusPills
        options={STATUS_TABS.map((tab) => ({ value: tab, label: tab === 'ALL' ? '전체' : SUCCESSION_STATUS_LABEL[tab] }))}
        value={statusFilter}
        onChange={handleStatusTabChange}
      />

      <div className="mb-5 max-md:mb-3 max-md:flex max-md:min-h-11 max-md:items-center max-md:justify-between max-md:gap-3">
        {isBelowMd && (
          <p className="text-[13px] text-charcoal-2">
            {listQuery.isSuccess && `${listQuery.data.totalElements.toLocaleString('ko-KR')}건`}
          </p>
        )}
        <AdminSuccessionFilterBar
          status={statusFilter}
          clubIdInput={clubIdInput}
          onStatusChange={handleStatusTabChange}
          onClubIdInputChange={handleClubIdInputChange}
        />
      </div>

      {listQuery.isLoading && <LoadingGate className="min-h-0 py-12" label="승계 요청 목록 불러오는 중" />}
      {listQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">목록을 불러오지 못했습니다.</p>
      )}
      {listQuery.isSuccess &&
        (isBelowMd ? (
          <AdminRequestList
            items={items.map((succession) => ({
              id: succession.id,
              href: toRoute(`/admin/leader-succession/${succession.id}`),
              title: succession.clubName,
              badge: {
                label: SUCCESSION_STATUS_LABEL[succession.status],
                className: SUCCESSION_STATUS_BADGE_CLASS[succession.status],
              },
              detail: `요청자 ${succession.requester.name}`,
              timestamp: `${formatDateTimeKst(succession.createdAt)} 요청`,
            }))}
            emptyText="조건에 맞는 승계 요청이 없습니다."
          />
        ) : (
          <AdminSuccessionTable items={items} />
        ))}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </main>
  );
}
