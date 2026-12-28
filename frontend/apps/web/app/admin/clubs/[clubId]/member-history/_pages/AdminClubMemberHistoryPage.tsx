'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAdminClubMemberHistoryQuery } from '@duing/hooks';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { AdminClubMemberHistoryTable } from '../_components/AdminClubMemberHistoryTable';
import { ArrowLeft } from '@/components/duing/Icon';

const PAGE_SIZE = 20;

type Props = {
  clubId: number;
};

export function AdminClubMemberHistoryPage({ clubId }: Props) {
  const [page, setPage] = useState(0);

  const historyQuery = useAdminClubMemberHistoryQuery(clubId, { page, size: PAGE_SIZE });

  const items = historyQuery.data?.content ?? [];
  const totalPages = historyQuery.data?.totalPages ?? 0;

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className="mb-6 flex items-center gap-3">
        <Link href={`/admin/clubs/${clubId}`} className="inline-flex items-center gap-1 text-[13px] text-charcoal-2 hover:text-ink max-md:hidden">
          <ArrowLeft size={14} aria-hidden />
          동아리 상세
        </Link>
        <h1 className="text-[22px] font-bold text-ink max-md:sr-only">동아리 권한 변경 이력</h1>
        <span className="text-[13px] text-charcoal-3">(동아리 ID: {clubId})</span>
      </header>

      {historyQuery.isLoading && <LoadingGate label="이력 불러오는 중" />}
      {historyQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">이력을 불러오지 못했습니다.</p>
      )}
      {historyQuery.isSuccess && <AdminClubMemberHistoryTable items={items} />}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </main>
  );
}
