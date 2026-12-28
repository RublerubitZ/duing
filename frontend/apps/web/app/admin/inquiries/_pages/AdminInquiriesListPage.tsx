'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import type { FederationInquiryStatus } from '@duing/types';
import { formatDateTimeKst, useAdminFederationInquiryListQuery } from '@duing/hooks';

import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { Search } from '@/components/duing/Icon';
import {
  INQUIRY_STATUS_BADGE_CLASS,
  INQUIRY_STATUS_LABEL,
} from '@/app/_lib/federationInquiryLabels';
import { AdminRequestList } from '../../_components/AdminRequestList';
import { AdminStatusPills } from '../../_components/AdminStatusPills';
import { pickSearchParam } from '../../_lib/searchParamChoice';

const PAGE_SIZE = 20;

const STATUS_TABS: (FederationInquiryStatus | 'ALL')[] = [
  'ALL',
  'RECEIVED',
  'IN_PROGRESS',
  'ANSWERED',
  'CLOSED',
];

export function AdminInquiriesListPage() {
  const searchParams = useSearchParams();
  // 총동연 홈 영역 칸이 ?status= 로 첫 탭을 고른다. 주소만 바뀐 이동(사이드바로 같은 메뉴)에도 첫 값부터 다시 시작하도록 key 로 초기화한다.
  const initialStatus = pickSearchParam(searchParams.get('status'), STATUS_TABS) ?? 'ALL';
  return <AdminInquiriesList key={initialStatus} initialStatus={initialStatus} />;
}

function AdminInquiriesList({ initialStatus }: { initialStatus: FederationInquiryStatus | 'ALL' }) {
  const [statusFilter, setStatusFilter] = useState<FederationInquiryStatus | 'ALL'>(initialStatus);
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(0);
  const isBelowMd = useIsBelowMd();

  const listQuery = useAdminFederationInquiryListQuery({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    keyword: keyword || undefined,
    page,
    size: PAGE_SIZE,
  });

  // 접수 탭 옆 미답변 배지 — 현재 필터와 무관하게 항상 RECEIVED 건수만 별도 조회한다.
  const unansweredCountQuery = useAdminFederationInquiryListQuery({
    status: 'RECEIVED',
    page: 0,
    size: 1,
  });
  const unansweredCount = unansweredCountQuery.data?.totalElements ?? 0;

  const items = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  const handleStatusTabChange = (next: FederationInquiryStatus | 'ALL') => {
    setStatusFilter(next);
    setPage(0);
  };

  const handleKeywordSubmit = () => {
    setKeyword(keywordInput);
    setPage(0);
  };

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className="mb-6 max-md:sr-only">
        <h1 className="text-[22px] font-bold text-ink">1:1 문의</h1>
        <p className="mt-1 text-[13.5px] text-charcoal-2">
          학생이 남긴 비밀문의를 확인하고 답변합니다.
        </p>
      </header>

      <AdminStatusPills
        options={STATUS_TABS.map((tab) => ({
          value: tab,
          label: tab === 'ALL' ? '전체' : INQUIRY_STATUS_LABEL[tab],
          count: tab === 'RECEIVED' ? unansweredCount : undefined,
        }))}
        value={statusFilter}
        onChange={handleStatusTabChange}
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleKeywordSubmit();
        }}
        className="mb-5 flex gap-2 max-md:relative max-md:mb-3"
      >
        <input
          type="search"
          value={keywordInput}
          onChange={(event) => setKeywordInput(event.target.value)}
          placeholder="제목 검색"
          className="px-3 py-1.5 rounded-md border border-field bg-paper text-[13px] max-md:min-h-11 max-md:w-full max-md:pr-11"
        />
        <button
          type="submit"
          className="px-3 py-1.5 rounded-md bg-ink text-paper text-[13px] font-semibold max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:grid max-md:w-11 max-md:place-items-center max-md:bg-transparent max-md:p-0 max-md:text-ink"
        >
          <Search size={20} className="md:hidden" aria-hidden />
          <span className="max-md:sr-only">검색</span>
        </button>
      </form>

      {listQuery.isLoading && <LoadingGate label="문의 목록 불러오는 중" />}
      {listQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">목록을 불러오지 못했습니다.</p>
      )}
      {listQuery.isSuccess && isBelowMd && (
        <AdminRequestList
          items={items.map((inquiry) => ({
            id: inquiry.id,
            href: toRoute(`/admin/inquiries/${inquiry.id}`),
            title: inquiry.title,
            badge: { label: INQUIRY_STATUS_LABEL[inquiry.status], className: INQUIRY_STATUS_BADGE_CLASS[inquiry.status] },
            detail: `${inquiry.authorName} · ${inquiry.authorStudentId}`,
            timestamp: formatDateTimeKst(inquiry.createdAt),
          }))}
          emptyText="조건에 맞는 문의가 없습니다."
        />
      )}
      {listQuery.isSuccess && !isBelowMd && items.length === 0 && (
        <p className="py-12 text-center text-charcoal-3 text-[13px]">조건에 맞는 문의가 없습니다.</p>
      )}
      {listQuery.isSuccess && !isBelowMd && items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-graysoft text-charcoal-2">
              <tr>
                <Th>제목</Th>
                <Th>작성자</Th>
                <Th>상태</Th>
                <Th>작성일</Th>
                <Th>상세</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((inquiry) => (
                <tr key={inquiry.id} className="border-t border-line hover:bg-graysoft/50">
                  <Td className="break-keep">{inquiry.title}</Td>
                  <Td className="whitespace-nowrap">
                    {inquiry.authorName} ({inquiry.authorStudentId})
                  </Td>
                  <Td className="whitespace-nowrap">
                    <span
                      className={cn(
                        'inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold',
                        INQUIRY_STATUS_BADGE_CLASS[inquiry.status],
                      )}
                    >
                      {INQUIRY_STATUS_LABEL[inquiry.status]}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTimeKst(inquiry.createdAt)}</Td>
                  <Td className="whitespace-nowrap">
                    <Link
                      href={toRoute(`/admin/inquiries/${inquiry.id}`)}
                      className="text-[12px] text-charcoal-2 hover:text-ink hover:underline"
                    >
                      상세 보기
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </main>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th className="whitespace-nowrap text-left px-3 py-2 font-semibold">{children}</th>
);
const Td = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <td className={cn('px-3 py-2 align-middle', className)}>{children}</td>
);
