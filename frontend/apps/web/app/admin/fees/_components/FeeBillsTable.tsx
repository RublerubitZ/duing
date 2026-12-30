'use client';

import { useEffect, useState } from 'react';

import { useAdminFeeBillsQuery } from '@duing/hooks';
import { formatDateTimeKst } from '@duing/hooks/datetime';
import type { AdminFeeBillFilter, AdminFeeBillRow, AdminFeePeriodParams } from '@duing/types';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { Pagination } from '@/components/Pagination';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { ConsoleCard } from '../../_components/ConsoleCard';
import { EmptyState } from '../../_components/EmptyState';
import { ErrorState } from '../../_components/ErrorState';
import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';
import { feeBillStatusBadge, formatFeeAmount } from '../_lib/feeAuditLabels';
import { FeeFilterChips } from './FeeFilterChips';
import { FeeMemberName } from './FeeMemberName';

const PAGE_SIZE = 20;

const FILTER_OPTIONS: { label: string; value?: AdminFeeBillFilter }[] = [
  { label: '전체', value: undefined },
  { label: '완납', value: 'PAID' },
  { label: '미납', value: 'UNPAID' },
  { label: '연체', value: 'OVERDUE' },
  { label: '취소', value: 'CANCELLED' },
];

const inputCls =
  'w-full rounded-md border border-field bg-paper px-3 py-2 text-sm text-charcoal transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring max-md:min-h-11';

/**
 * 청구 탭(스펙 §8.3). 필터·페이지는 이 탭 안의 상태다 — 주소에는 기간과 탭만 싣는다.
 * 회원명·학번 검색어는 주소에 싣지 않는다(관리자 콘솔 규약 — 방문 기록·referrer 유출 방지).
 */
export function FeeBillsTable({
  clubId,
  period,
}: {
  clubId: number;
  period: AdminFeePeriodParams;
}) {
  const [filter, setFilter] = useState<AdminFeeBillFilter | undefined>(undefined);
  const [input, setInput] = useState('');
  const [page, setPage] = useState(0);
  const isBelowMd = useIsBelowMd();

  const debouncedQuery = useDebouncedValue(input.trim(), 300);
  const billsQuery = useAdminFeeBillsQuery(clubId, {
    ...period,
    filter,
    q: debouncedQuery || undefined,
    page,
    size: PAGE_SIZE,
  });

  // 헤더에서 기간을 바꾸면 조회 대상이 통째로 바뀐다 — 3페이지를 물고 있으면 대개 빈 목록이 나온다.
  useEffect(() => setPage(0), [period.from, period.to]);

  const bills = billsQuery.data?.content ?? [];

  return (
    <div data-pagination-anchor="" className="flex flex-col gap-3 scroll-mt-16 md:scroll-mt-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          aria-label="회원 검색"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setPage(0);
          }}
          placeholder="회원명 또는 학번으로 검색"
          className={inputCls}
        />
        <FeeFilterChips
          ariaLabel="청구 상태 필터"
          options={FILTER_OPTIONS}
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(0);
          }}
        />
      </div>

      {billsQuery.isLoading && (
        <ListRowsSkeleton rows={5} rowClassName="h-12 rounded-md" label="청구 내역 조회 중" />
      )}

      {billsQuery.isError && (
        <ConsoleCard>
          <ErrorState
            message="청구 내역을 불러오지 못했어요."
            onRetry={() => void billsQuery.refetch()}
          />
        </ConsoleCard>
      )}

      {/* 검색·필터·쪽을 바꾸는 동안에는 이전 목록이 그대로 남는다(기간이 바뀌면 조회 훅이 비운다) —
          딤으로 "지금 보이는 게 갱신 전 데이터"라는 신호를 준다. 감사 콘솔이라 이전 조건의
          미수금·수납액을 새 조건의 결과로 읽으면 안 된다(#906). 툴바는 딤 밖이다. */}
      {billsQuery.isSuccess && (
        <div
          aria-busy={billsQuery.isPlaceholderData}
          className={billsQuery.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}
        >
          {bills.length === 0 ? (
            <ConsoleCard>
              <EmptyState
                title="조회 결과가 없습니다"
                body={'검색어를 줄이거나 기간·상태 필터를 바꿔보세요.\n회원명·학번으로 찾을 수 있어요.'}
              />
            </ConsoleCard>
          ) : (
            <ConsoleCard className="max-md:rounded-lg">
              {isBelowMd ? (
                <BillRows bills={bills} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1020px] text-[13px]">
                    <thead className="bg-graysoft text-charcoal-2">
                      <tr>
                        <Th>회원</Th>
                        <Th>학번</Th>
                        <Th align="right">기수</Th>
                        <Th>회차</Th>
                        <Th>정책</Th>
                        <Th align="right">금액</Th>
                        <Th align="right">납부액</Th>
                        <Th>상태</Th>
                        <Th>생성일</Th>
                        <Th>마감일</Th>
                        <Th>납부일</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {bills.map((bill) => {
                        const badge = feeBillStatusBadge(bill.status, bill.overdue);
                        return (
                          <tr key={bill.billId} className="border-t border-line">
                            {/* 탈퇴 회원은 이름·학번·기수만 지워진다 — 청구 기록 자체는 감사 대상이라 남는다. */}
                            <Td>
                              <span className="font-semibold text-charcoal">
                                <FeeMemberName userName={bill.userName} formerMember={bill.formerMember} />
                              </span>
                            </Td>
                            <Td>{bill.studentId ?? '—'}</Td>
                            <Td align="right">{bill.generation ?? '—'}</Td>
                            <Td>{bill.billingPeriod}</Td>
                            <Td>
                              {bill.policyName ?? (
                                <span className="text-charcoal-3">삭제된 정책</span>
                              )}
                            </Td>
                            <Td align="right">{formatFeeAmount(bill.amount)}</Td>
                            <Td align="right">{formatFeeAmount(bill.paidAmount)}</Td>
                            <Td>
                              <span
                                className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </Td>
                            <Td>
                              <span className="whitespace-nowrap text-charcoal-3">
                                {formatDateTimeKst(bill.createdAt)}
                              </span>
                            </Td>
                            <Td>
                              <span className="whitespace-nowrap text-charcoal-3">{bill.dueDate}</span>
                            </Td>
                            <Td>
                              <span className="whitespace-nowrap text-charcoal-3">
                                {bill.lastPaidAt === null ? '—' : formatDateTimeKst(bill.lastPaidAt)}
                              </span>
                            </Td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                page={page}
                totalPages={billsQuery.data?.totalPages ?? 0}
                onChange={setPage}
                ariaLabel="청구 내역 페이지"
                totalElements={billsQuery.data?.totalElements}
                pageSize={PAGE_SIZE}
                className="py-3 max-md:flex-wrap max-md:px-4"
              />
            </ConsoleCard>
          )}
        </div>
      )}
    </div>
  );
}

/** 모바일(768px 미만) 청구 목록 — 표의 열 열한 개를 한 줄에 모두 적는다. */
function BillRows({ bills }: { bills: AdminFeeBillRow[] }) {
  return (
    <ul className="text-[13px] tabular-nums text-charcoal-2">
      {bills.map((bill) => {
        const badge = feeBillStatusBadge(bill.status, bill.overdue);
        const memberMeta = [bill.studentId, bill.generation !== null && `${bill.generation}기`]
          .filter(Boolean)
          .join(' · ');
        return (
          <li
            key={bill.billId}
            className="break-keep border-t border-line px-4 py-3 [overflow-wrap:anywhere] first:border-t-0"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0">
                <span className="text-[15px] font-semibold text-ink-deep">
                  <FeeMemberName userName={bill.userName} formerMember={bill.formerMember} />
                </span>{' '}
                <span className="text-xs text-charcoal-3">{memberMeta}</span>
              </p>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="mt-0.5">
              {bill.billingPeriod} · {bill.policyName ?? '삭제된 정책'}
            </p>
            <p className="mt-0.5 text-charcoal">
              금액 {formatFeeAmount(bill.amount)}원 · 납부액 {formatFeeAmount(bill.paidAmount)}원
            </p>
            <p className="mt-0.5 text-xs text-charcoal-3">
              생성 {formatDateTimeKst(bill.createdAt)} · 마감 {bill.dueDate} ·{' '}
              {bill.lastPaidAt === null ? '납부 없음' : `납부 ${formatDateTimeKst(bill.lastPaidAt)}`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const Th = ({ children, align }: { children: React.ReactNode; align?: 'right' }) => (
  <th className={`px-3 py-2 font-semibold ${align === 'right' ? 'text-right' : 'text-left'}`}>
    {children}
  </th>
);
const Td = ({ children, align }: { children: React.ReactNode; align?: 'right' }) => (
  <td className={`px-3 py-2 align-middle ${align === 'right' ? 'text-right tabular-nums' : ''}`}>
    {children}
  </td>
);
