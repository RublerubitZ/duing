'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  useAdminFacilityBookingQueueQuery,
  useAdminFacilityBookingSummaryQuery,
  useFacilityListQuery,
} from '@duing/hooks';
import type { AdminBookingQueueParams, AdminBookingQueueSort } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { AdminBookingDetailModal } from '../_components/AdminBookingDetailModal';
import { AdminBookingQueueCards } from '../_components/AdminBookingQueueCards';
import { AdminBookingQueueTable } from '../_components/AdminBookingQueueTable';
import { BookingSummaryCards, type AdminQueueTab } from '../_components/BookingSummaryCards';
import { ConsoleCard } from '../../_components/ConsoleCard';
import { EmptyState } from '../../_components/EmptyState';
import { ErrorState } from '../../_components/ErrorState';
import { conflictCardCount } from '../_lib/adminBookingDisplay';

const PAGE_SIZE = 20;

const TAB_LABELS: Record<AdminQueueTab, string> = {
  PENDING: '승인 대기',
  APPROVED: '반영 대기',
  CONFLICT_ATTENTION: '충돌·의심',
  CONFIRMED: '확정',
  ALL: '전체',
};

const SORT_OPTIONS: { label: string; value: AdminBookingQueueSort }[] = [
  { label: '기본 정렬', value: 'DEFAULT' },
  { label: '최근 신청순', value: 'CREATED_DESC' },
  { label: '동아리별', value: 'CLUB' },
  { label: '이용일시 오름차순', value: 'USAGE_ASC' },
  { label: '이용일시 내림차순', value: 'USAGE_DESC' },
];

function statusParamOf(tab: AdminQueueTab): AdminBookingQueueParams['status'] {
  if (tab === 'PENDING' || tab === 'APPROVED' || tab === 'CONFIRMED') return tab;
  if (tab === 'CONFLICT_ATTENTION') return 'CONFLICT';
  return undefined;
}

type BookingManagementTabProps = {
  /** keep-alive 로 hidden 인 동안 false — 포털 모달이 다른 탭 위에 남지 않도록 선택을 비운다. */
  isActive?: boolean;
};

export function BookingManagementTab({ isActive = true }: BookingManagementTabProps) {
  const [activeTab, setActiveTab] = useState<AdminQueueTab>('PENDING');
  const [facilityIdInput, setFacilityIdInput] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<AdminBookingQueueSort>('DEFAULT');
  const [page, setPage] = useState(0);
  const isBelowMd = useIsBelowMd();
  // 모바일에서만 접는다 — 데스크탑은 이 값과 상관없이 네 칸이 늘 보인다.
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterPanelId = useId();
  // 모달 대상 + 이웃 스냅샷(개편 스펙 §3) — 열람·탐색 시점의 큐 기준으로 고정한다.
  // 파생 계산이면 액션 성공 → refetch 로 행이 큐에서 빠지는 즉시 이전/다음이 죽어 연속 검토 동선이 끊긴다.
  const [selectedBooking, setSelectedBooking] = useState<{
    bookingId: number;
    previous: number | null;
    next: number | null;
  } | null>(null);
  // 탭이 hidden 으로 바뀌면(뒤로가기·딥링크) 열린 모달을 닫는다 — 탭 버튼은 오버레이에 가려 클릭할 수 없으므로 히스토리 이동만 해당.
  // 렌더 중 파생 갱신(페이지의 visitedTabs 와 같은 패턴, useEffect 불필요).
  if (!isActive && selectedBooking !== null) {
    setSelectedBooking(null);
  }

  const facilityId = facilityIdInput === '' ? undefined : Number(facilityIdInput);
  const queueFilterCount = [facilityIdInput, dateFrom, dateTo].filter((value) => value !== '').length;
  const hasQueueFilter = queueFilterCount > 0;
  const appliedFilterCount = queueFilterCount + (sort === 'DEFAULT' ? 0 : 1);
  // 서버의 기본 순서는 상태마다 다르다 — 승인 대기만 오래된 신청이 먼저다.
  const sortLabel =
    sort === 'DEFAULT' && activeTab === 'PENDING'
      ? '오래 기다린 순'
      : SORT_OPTIONS.find((option) => option.value === sort)?.label;
  const baseParams: AdminBookingQueueParams = {
    facilityId,
    dateFrom: dateFrom === '' ? undefined : dateFrom,
    dateTo: dateTo === '' ? undefined : dateTo,
    // 기본 정렬은 파라미터를 보내지 않는다 — 서버의 상태별 기본 순서·기존 쿼리키를 그대로 둔다.
    sort: sort === 'DEFAULT' ? undefined : sort,
    page,
    size: PAGE_SIZE,
  };

  const summaryQuery = useAdminFacilityBookingSummaryQuery();
  const queueQuery = useAdminFacilityBookingQueueQuery({ ...baseParams, status: statusParamOf(activeTab) });
  // 충돌·의심 탭 전용 보조 쿼리 — APPROVED 중 conflictSuspected 를 병합(재량 결정 ②)
  const suspectedQuery = useAdminFacilityBookingQueueQuery(
    { ...baseParams, status: 'APPROVED' },
    { enabled: activeTab === 'CONFLICT_ATTENTION' },
  );
  // 활성 시설 목록(가벼움) — 크롤 탭과 같은 훅. 세 관리자 엔드포인트는 같은 활성·정렬 목록을 돌려주므로 가장 작은 응답을 쓴다(#20).
  const facilitiesQuery = useFacilityListQuery();

  const selectTab = (tab: AdminQueueTab) => {
    setActiveTab(tab);
    setPage(0);
  };

  // 필터 칩 건수 병기(개편 스펙 §2) — 큐 필터와 의미가 일치하는 지표만 표기한다.
  // 확정은 summary 가 이달 기준이라 큐 전체 건수와 어긋나고, 전체는 표기 실익이 없다.
  const chipCountOf = (tab: AdminQueueTab): number | undefined => {
    const summaryCounts = summaryQuery.data;
    if (summaryCounts === undefined) return undefined;
    if (tab === 'PENDING') return summaryCounts.pendingCount;
    if (tab === 'APPROVED') return summaryCounts.approvedWaitingCount;
    if (tab === 'CONFLICT_ATTENTION') return conflictCardCount(summaryCounts);
    return undefined;
  };

  const conflictRows = queueQuery.data?.content ?? [];
  const suspectedRows =
    activeTab === 'CONFLICT_ATTENTION'
      ? (suspectedQuery.data?.content ?? []).filter((row) => row.conflictSuspected)
      : [];
  const rows = activeTab === 'CONFLICT_ATTENTION' ? [...conflictRows, ...suspectedRows] : conflictRows;
  // 충돌·의심 탭은 두 쿼리를 같은 page 로 병합하므로 페이지 수도 둘 중 큰 값이어야 한다.
  // CONFLICT 쪽만 쓰면 CONFLICT 0건일 때 totalPages 가 0 이 되어 APPROVED 2페이지째 의심 예약에 도달할 수 없다.
  // (의심 여부는 BE 파생 필드라 서버 필터가 없어 클라이언트 필터 — 일부 페이지는 의심 행이 없을 수 있으나 누락은 없다.)
  const totalPages =
    activeTab === 'CONFLICT_ATTENTION'
      ? Math.max(queueQuery.data?.totalPages ?? 0, suspectedQuery.data?.totalPages ?? 0)
      : (queueQuery.data?.totalPages ?? 0);

  // 충돌·의심 탭은 보조 쿼리(APPROVED)를 병합하므로 로딩·에러 게이트에도 합류시킨다(Task 3 리뷰 반영).
  const isQueueLoading =
    queueQuery.isLoading || (activeTab === 'CONFLICT_ATTENTION' && suspectedQuery.isLoading);
  const isQueueError =
    queueQuery.isError || (activeTab === 'CONFLICT_ATTENTION' && suspectedQuery.isError);

  const openBooking = (bookingId: number) => {
    const rowIndex = rows.findIndex((row) => row.bookingId === bookingId);
    setSelectedBooking({
      bookingId,
      previous: rowIndex > 0 ? (rows[rowIndex - 1]?.bookingId ?? null) : null,
      next: rowIndex !== -1 ? (rows[rowIndex + 1]?.bookingId ?? null) : null,
    });
  };

  // 마지막 페이지의 유일 항목이 액션으로 상태 전이되면 refetch 결과 totalPages 가 줄어
  // 현재 page 가 범위 밖(빈 목록·Pagination 소실)이 된다. 데이터 변화에 맞춰 page 를 클램프.
  // (레포의 useEffect 금지는 데이터 패칭 한정 — PR3 selectionInvalid 전례를 따른 상태 조정)
  // 클램프도 병합된 페이지 수를 기준으로 해야 한다 — CONFLICT 쪽만 보면 의심 예약 2페이지째로 이동하는 즉시 0 으로 되돌린다.
  // 보조 쿼리가 아직 안 왔는데 클램프하면 병합 전 값으로 page 를 되돌리므로, 병합 대상이 모두 도착한 뒤에만 판단한다.
  const mergedDataReady =
    queueQuery.data !== undefined &&
    (activeTab !== 'CONFLICT_ATTENTION' || suspectedQuery.data !== undefined);
  const loadedTotalPages = mergedDataReady ? totalPages : undefined;
  useEffect(() => {
    if (loadedTotalPages === undefined) return;
    if (loadedTotalPages === 0 && page !== 0) setPage(0);
    else if (loadedTotalPages > 0 && page >= loadedTotalPages) setPage(loadedTotalPages - 1);
  }, [loadedTotalPages, page]);

  return (
    <section className="space-y-4">
      {summaryQuery.data && (
        <BookingSummaryCards counts={summaryQuery.data} activeTab={activeTab} onSelectTab={selectTab} />
      )}
      {summaryQuery.isError && (
        <ErrorState
          variant="inline"
          message="대시보드 수치를 불러오지 못했어요."
          onRetry={() => void summaryQuery.refetch()}
        />
      )}

      {/* 목업 CCard — 툴바·테이블·페이지네이션을 한 카드가 감싼다. */}
      <ConsoleCard data-pagination-anchor="" className="scroll-mt-16 max-md:overflow-visible max-md:rounded-none max-md:bg-transparent max-md:forced-colors:border-0 md:scroll-mt-6">
        <div className="flex flex-wrap items-center gap-2 px-[18px] py-3 max-md:block max-md:p-0">
          <div
            className="flex flex-wrap items-center gap-1.5 max-md:-mx-4 max-md:flex-nowrap max-md:gap-2 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="큐 필터"
          >
            {(Object.keys(TAB_LABELS) as AdminQueueTab[]).map((tab) => {
              const chipCount = chipCountOf(tab);
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => selectTab(tab)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold motion-safe:transition-colors max-md:min-h-11 max-md:shrink-0 max-md:px-4 max-md:text-[13px] ${
                    activeTab === tab
                      ? 'border-ink bg-ink text-cream'
                      : 'border-line bg-paper text-charcoal-2 hover:border-sage'
                  }`}
                >
                  {TAB_LABELS[tab]}
                  {/* 공백 텍스트 노드는 접근성 이름을 '승인 대기 7'로 띄어 읽히게 한다. */}
                  {chipCount !== undefined && <> <span className="tabular-nums">{chipCount}</span></>}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 md:hidden">
            <p className="text-[13px] text-charcoal-2">{sortLabel}</p>
            <button
              type="button"
              aria-expanded={isFilterOpen}
              aria-controls={filterPanelId}
              onClick={() => setIsFilterOpen((isOpen) => !isOpen)}
              className="btn btn-secondary btn-sm min-h-11 shrink-0"
            >
              <span>
                필터·정렬
                {appliedFilterCount > 0 && (
                  <>
                    {' '}
                    <span className="tabular-nums text-coral-deep">{appliedFilterCount}</span>
                    <span className="sr-only">개 적용됨</span>
                  </>
                )}
              </span>
              <ChevronDown
                size={16}
                aria-hidden
                className={cn('motion-safe:transition-transform', isFilterOpen && 'rotate-180')}
              />
            </button>
          </div>
          <div
            id={filterPanelId}
            className={cn(
              'ml-auto flex flex-wrap items-center gap-2 max-md:ml-0 max-md:mt-2 max-md:grid min-[390px]:max-md:grid-cols-2 max-md:gap-3 max-md:rounded-lg max-md:bg-paper max-md:p-4 max-md:forced-colors:border',
              !isFilterOpen && 'max-md:hidden',
            )}
          >
            <FilterField label="시설" wide>
              <select
                aria-label="시설 필터"
                className="rounded-[10px] border border-field bg-paper px-3 py-2 text-[13px] font-semibold text-charcoal max-md:min-h-11 max-md:w-full max-md:min-w-0"
                value={facilityIdInput}
                onChange={(event) => { setFacilityIdInput(event.target.value); setPage(0); }}
              >
                <option value="">전체 시설</option>
                {(facilitiesQuery.data ?? []).map((facility) => (
                  <option key={facility.id} value={String(facility.id)}>{facility.roomName}</option>
                ))}
              </select>
            </FilterField>
            <FilterField label="시작일">
              <input
                type="date" aria-label="시작일" value={dateFrom}
                onChange={(event) => { setDateFrom(event.target.value); setPage(0); }}
                className="rounded-[10px] border border-field bg-paper px-3 py-[7px] text-[13px] text-charcoal max-md:min-h-11 max-md:w-full max-md:min-w-0"
              />
            </FilterField>
            <FilterField label="종료일">
              <input
                type="date" aria-label="종료일" value={dateTo}
                onChange={(event) => { setDateTo(event.target.value); setPage(0); }}
                className="rounded-[10px] border border-field bg-paper px-3 py-[7px] text-[13px] text-charcoal max-md:min-h-11 max-md:w-full max-md:min-w-0"
              />
            </FilterField>
            <FilterField label="정렬" wide>
              <select
                aria-label="정렬"
                className="rounded-[10px] border border-field bg-paper px-3 py-2 text-[13px] font-semibold text-charcoal max-md:min-h-11 max-md:w-full max-md:min-w-0"
                value={sort}
                onChange={(event) => { setSort(toSort(event.target.value)); setPage(0); }}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </FilterField>
          </div>
        </div>

        {isQueueLoading && <LoadingGate className="min-h-0 py-8" label="예약 신청 목록 불러오는 중" />}
        {!isQueueLoading && isQueueError && (
          <div role="alert" className="px-[18px] py-8 text-sm text-charcoal-2 max-md:px-0">
            <p>큐를 불러오지 못했어요. 잠시 후 다시 시도해주세요.</p>
            <button
              type="button"
              className="btn btn-ghost mt-2 max-md:min-h-11"
              onClick={() => {
                void queueQuery.refetch();
                if (activeTab === 'CONFLICT_ATTENTION') void suspectedQuery.refetch();
              }}
            >
              다시 시도
            </button>
          </div>
        )}
        {!isQueueLoading && !isQueueError && queueQuery.isSuccess && rows.length === 0 && (
          // 시설·기간 필터가 있을 때만 본문·초기화 버튼 노출 — 탭별 상태와 무관한 안내 문구를 만들지 않는다.
          <EmptyState
            title="해당 조건의 신청이 없어요"
            body={hasQueueFilter ? '시설·기간 필터를 넓혀보세요.' : undefined}
            action={
              hasQueueFilter ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm max-md:min-h-11"
                  onClick={() => {
                    setFacilityIdInput('');
                    setDateFrom('');
                    setDateTo('');
                    setPage(0);
                  }}
                >
                  필터 초기화
                </button>
              ) : undefined
            }
          />
        )}
        {!isQueueLoading &&
          !isQueueError &&
          rows.length > 0 &&
          (isBelowMd ? (
            <AdminBookingQueueCards rows={rows} onSelect={openBooking} />
          ) : (
            <AdminBookingQueueTable rows={rows} onSelect={openBooking} />
          ))}

        {totalPages > 1 && (
          <div className="px-[18px] pb-4 max-md:px-0 max-md:pb-0 max-md:pt-3">
            <Pagination
              page={page}
              totalPages={totalPages}
              onChange={setPage}
              // 충돌·의심 탭은 두 쿼리 병합이라 총계가 부정확 — 범위 표기를 생략한다(개편 스펙 §2).
              totalElements={activeTab === 'CONFLICT_ATTENTION' ? undefined : queueQuery.data?.totalElements}
              pageSize={PAGE_SIZE}
            />
          </div>
        )}
      </ConsoleCard>

      {selectedBooking !== null && (
        // key=bookingId — 이전/다음 이동 시 리마운트로 액션·충돌 패널 등 모달 내부 상태를 초기화한다.
        <AdminBookingDetailModal
          key={selectedBooking.bookingId}
          bookingId={selectedBooking.bookingId}
          neighborIds={{ previous: selectedBooking.previous, next: selectedBooking.next }}
          onNavigate={openBooking}
          onClose={() => setSelectedBooking(null)}
        />
      )}
    </section>
  );
}

/** 필터 한 칸 — 모바일에서만 이름표를 붙인다. 390px 미만은 날짜가 잘려 한 줄에 하나씩 둔다. 데스크탑에서는 상자가 사라져 칸이 줄에 바로 놓인다. */
function FilterField({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={cn('md:contents max-md:grid max-md:min-w-0 max-md:gap-1', wide && 'min-[390px]:max-md:col-span-2')}>
      <span className="text-xs font-semibold text-charcoal-2 md:hidden">{label}</span>
      {children}
    </label>
  );
}

/** select 는 문자열만 돌려주므로 알려진 정렬 키인지 확인하고 좁힌다(`as` 단언 금지). */
function toSort(value: string): AdminBookingQueueSort {
  const matched = SORT_OPTIONS.find((option) => option.value === value);
  return matched ? matched.value : 'DEFAULT';
}
