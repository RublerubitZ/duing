'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { ReportStatus, ReportTargetType } from '@duing/types';
import { useAdminReportListQuery } from '@duing/hooks';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { pickSearchParam } from '../../_lib/searchParamChoice';
import { AdminReportsFilterBar } from '../_components/AdminReportsFilterBar';
import { AdminReportsTable } from '../_components/AdminReportsTable';
import { REPORT_STATUS_LABEL } from '../_lib/reportLabels';

const PAGE_SIZE = 20;

const STATUS_TABS: (ReportStatus | 'ALL')[] = ['ALL', 'PENDING', 'RESOLVED', 'DISMISSED'];

export function AdminReportsListPage() {
  const searchParams = useSearchParams();
  // 총동연 홈 영역 칸이 ?status= 로 첫 탭을 고른다. 주소만 바뀐 이동(사이드바로 같은 메뉴)에도 첫 값부터 다시 시작하도록 key 로 초기화한다.
  const initialStatus = pickSearchParam(searchParams.get('status'), STATUS_TABS) ?? 'ALL';
  return <AdminReportsList key={initialStatus} initialStatus={initialStatus} />;
}

function AdminReportsList({ initialStatus }: { initialStatus: ReportStatus | 'ALL' }) {
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'ALL'>(initialStatus);
  const [targetTypeFilter, setTargetTypeFilter] = useState<ReportTargetType | 'ALL'>('ALL');
  const [page, setPage] = useState(0);

  const listQuery = useAdminReportListQuery({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    targetType: targetTypeFilter === 'ALL' ? undefined : targetTypeFilter,
    page,
    size: PAGE_SIZE,
  });

  const items = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  const handleStatusTabChange = (next: ReportStatus | 'ALL') => {
    setStatusFilter(next);
    setPage(0);
  };

  const handleTargetTypeChange = (next: ReportTargetType | 'ALL') => {
    setTargetTypeFilter(next);
    setPage(0);
  };

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className="mb-6">
        <h1 className="text-[22px] font-bold text-ink max-md:sr-only">신고 관리</h1>
        <p className="mt-1 text-[13.5px] text-charcoal-2">접수된 신고를 확인하고 처리합니다.</p>
      </header>

      <div className="mb-4 flex gap-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => handleStatusTabChange(tab)}
            className={`px-3 py-1.5 rounded-full text-[13px] font-semibold transition-colors ${
              statusFilter === tab
                ? 'bg-ink text-paper'
                : 'text-charcoal-2 hover:bg-graysoft'
            }`}
          >
            {tab === 'ALL' ? '전체' : REPORT_STATUS_LABEL[tab]}
          </button>
        ))}
      </div>

      <div className="mb-5">
        <AdminReportsFilterBar
          status={statusFilter}
          targetType={targetTypeFilter}
          onStatusChange={handleStatusTabChange}
          onTargetTypeChange={handleTargetTypeChange}
        />
      </div>

      {listQuery.isLoading && <LoadingGate className="min-h-0 py-12" label="신고 목록 불러오는 중" />}
      {listQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">목록을 불러오지 못했습니다.</p>
      )}
      {listQuery.isSuccess && (
        <AdminReportsTable items={items} />
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </main>
  );
}
