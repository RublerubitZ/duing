'use client';

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';

import {
  useCashbookEntriesQuery,
  useCashbookSummaryQuery,
  useDeleteCashbookEntryMutation,
  useToggleCashbookExclusionMutation,
} from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import type { CashbookCategory, CashbookEntry, CashbookEntryType } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { cashbookCategoryLabel, formatWon } from '@/app/_lib/feeLabels';
import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';
import { currentSemesterPeriod, dayBeforeSemester } from '@/app/_lib/semesterPeriod';
import { useRetryFailedStatus } from '@/app/_lib/useRetryFailedStatus';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

import { SemesterSpan, ViewHeaderRow, viewButtonCls } from './BillViewHeader';
import { CashbookEntryDialog } from './CashbookEntryDialog';
import { LoadingGate } from '@/components/loading/LoadingGate';

type CashbookPanelProps = {
  clubId: number;
  /** KST yyyy-MM-dd. */
  today?: string;
  /** 다시 시도가 성공하거나(#1776) 기간을 바꿔 누른 버튼이 사라지면 포커스를 받을 화면 제목. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
};

type TypeFilter = 'ALL' | CashbookEntryType;

const PAGE_SIZE = 20;
const TYPE_FILTERS: TypeFilter[] = ['ALL', 'INCOME', 'EXPENSE'];
const ALL_CATEGORIES: CashbookCategory[] = ['FEE', 'SPONSOR', 'SUBSIDY', 'MT', 'DINING', 'SNACK', 'SUPPLY', 'MARKETING', 'OTHER'];

function isCashbookCategory(value: string): value is CashbookCategory {
  return ALL_CATEGORIES.some((code) => code === value);
}

export function CashbookPanel({ clubId, today = todayKstDateString(new Date()), headingRef }: CashbookPanelProps) {
  const { addToast } = useToast();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CashbookCategory | 'ALL'>('ALL');
  const semesterStart = currentSemesterPeriod(today).from;
  const [fromDate, setFromDate] = useState(semesterStart);
  const [toDate, setToDate] = useState('');
  const [keyword, setKeyword] = useState('');
  const [hideExcluded, setHideExcluded] = useState(false);
  const [page, setPage] = useState(0);
  const [registerType, setRegisterType] = useState<CashbookEntryType | null>(null);
  const [editTarget, setEditTarget] = useState<CashbookEntry | null>(null);
  // 수정 창을 연 버튼 — 저장한 항목이 지금 보기에서 빠지면 행과 함께 사라진다.
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  // 삭제는 되돌릴 수 없다 — 확인받는 동안 대상 항목을 들고 있는다.
  const [deleteTarget, setDeleteTarget] = useState<CashbookEntry | null>(null);

  // 제외 항목 숨기기는 목록 조건에만 붙인다 — 서버의 합계는 늘 제외 항목을 뺀다. 합계에도 붙이면 누를 때 합계만 새로 받아 옛 이월과 섞인다.
  const filterParams = useMemo(
    () => ({
      ...(typeFilter !== 'ALL' ? { entryType: typeFilter } : {}),
      ...(categoryFilter !== 'ALL' ? { categoryCode: categoryFilter } : {}),
      ...(fromDate ? { from: fromDate } : {}),
      ...(toDate ? { to: toDate } : {}),
      ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
    }),
    [typeFilter, categoryFilter, fromDate, toDate, keyword],
  );

  // page 는 목록 요청에만 붙인다 — 합계는 조건 전체를 세므로 페이지를 넘겨도 다시 부르지 않는다.
  const {
    data: entryPage,
    isLoading,
    fetchStatus,
    isFetchedAfterMount,
    isPlaceholderData,
    refetch: refetchEntries,
  } = useCashbookEntriesQuery(clubId, { ...filterParams, ...(hideExcluded ? { hideExcluded: true } : {}), page, size: PAGE_SIZE });
  const {
    data: summary,
    isSuccess: isSummaryLoaded,
    isError: isSummaryError,
    refetch: refetchSummary,
  } = useCashbookSummaryQuery(clubId, filterParams);

  const isAllTime = fromDate === '' && toDate === '';
  const isSemester = fromDate === semesterStart && toDate === '';
  // 다른 조건으로 거른 합계에 이월을 더하면 맞지 않는다.
  const hasCarryover = isSemester && typeFilter === 'ALL' && categoryFilter === 'ALL' && keyword.trim() === '';
  const carryoverQuery = useCashbookSummaryQuery(clubId, { to: dayBeforeSemester(today) }, { enabled: hasCarryover });
  // 다시 받기가 실패해도 옛 값은 남는다 — 새 값과 섞어 셈하지 않게 둘 다 성공했을 때만 잔액을 말한다.
  const carryover = carryoverQuery.isSuccess ? carryoverQuery.data.bookBalance : undefined;
  const balanceWithCarryover =
    isSummaryLoaded && carryover !== undefined ? carryover + summary.totalIncome - summary.totalExpense : undefined;

  const deleteEntry = useDeleteCashbookEntryMutation(clubId);
  const toggleExclusion = useToggleCashbookExclusionMutation(clubId);
  const failureMessageId = useId();

  // 지우기·제외·분류로 지금 페이지가 범위 밖이 되면 마지막 유효 페이지로 옮긴다(상태 보정 — useEffect 금지는 데이터 패칭 한정).
  // 다시 받는 중(재시도 멈춤 포함)에는 판단하지 않는다 — 새 page 키는 받는 동안 이전 쪽 자리 채움을, 무효 표시된 옛 캐시는 지난 totalPages 를 들고 있다.
  const loadedTotalPages = fetchStatus !== 'idle' ? undefined : entryPage?.totalPages;
  useEffect(() => {
    if (loadedTotalPages === undefined) return;
    const lastPage = Math.max(0, loadedTotalPages - 1);
    if (page > lastPage) setPage(lastPage);
  }, [loadedTotalPages, page]);

  // 이 키에서 실패를 본 뒤 다시 받는 중 — 실패 상자를 두고 버튼만 잠근다(다른 목록 화면과 같은 규칙).
  // 2쪽 이후 실패 뒤에는 이전 쪽 자리 채움이 붙어도 다시 받는 중이다. 실패 캐시가 남은 쪽으로 다시 옮겨 온 직후는
  // isFetchedAfterMount 가 거짓이라 들지 않는다 — 처음 가는 쪽처럼 이전 쪽을 흐리게 둔다.
  // 받는 중 여부는 isFetching 이 아니라 fetchStatus 로 본다(보정 effect·빈 캐시 로딩도 같은 기준 — 첫 로딩 판정 isLoading 만
  // 멈춤을 빼는 의도된 예외다). 재시도 대기 뒤 탭이 가려지면 TanStack 이 재시도를 멈춰(paused) isFetching 이 거짓이 되고,
  // 그러면 잠긴 버튼이 '다시 시도'로 풀리거나 자리 채움 목록이 다시 그려진다.
  const isRetrying = fetchStatus !== 'idle' && isFetchedAfterMount && (entryPage === undefined || isPlaceholderData);
  // 받는 중인데 목록이 비면(무효 표시된 옛 빈 캐시 등) "없습니다"를 단정하지 않고 로딩으로 둔다.
  const isListLoading = !isRetrying && (isLoading || (fetchStatus !== 'idle' && entryPage?.content.length === 0));
  // 처음 가는 쪽·새 조건을 받는 동안 푸터는 이전 쪽 번호를 보인다 — 또 누르면 한 쪽을 건너뛰므로 잠근다(겉모습은 그대로).
  const isFirstPage = entryPage?.page === 0;
  const isLastPage = entryPage?.hasNext === false;
  const isPreviousLocked = isFirstPage || isPlaceholderData;
  const isNextLocked = isLastPage || isPlaceholderData;
  const isRetryShown = !isListLoading && (isRetrying || !entryPage);
  const markRetry = useRetrySuccessFocus(headingRef, isRetryShown, isRetrying);
  const { status: retryFailedStatus, markRetryPressed } = useRetryFailedStatus(isRetrying, isRetryShown);

  /** 시작일만 채운다(빈 값이면 전체 기간). */
  const showFrom = (startDate: string) => {
    setFromDate(startDate);
    setToDate('');
    setPage(0);
  };
  /** 기간 버튼 — 누르면 사라지므로 포커스를 옮긴다. */
  const pressPeriod = (startDate: string) => {
    showFrom(startDate);
    headingRef?.current?.focus({ preventScroll: true });
  };

  const onSaved = (transactionDate: string) => {
    if (!isSemester || transactionDate >= semesterStart) return;
    // 이번 학기 목록에는 없는 날짜다 — 안 적힌 줄 알고 또 적지 않게 전체 기간으로 바꾸고 알린다.
    showFrom('');
    editButtonRef.current = null;
    addToast('저장했어요. 이번 학기 이전 날짜라 전체 기간으로 바꿨어요.');
  };

  const onDelete = (entry: CashbookEntry) => {
    deleteEntry.mutate(entry.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        addToast('장부 항목을 삭제했습니다.');
      },
      onError: (error) => {
        setDeleteTarget(null);
        addToast(error instanceof Error ? error.message : '삭제에 실패했습니다.', { variant: 'error' });
      },
    });
  };

  const onToggleExclusion = (entry: CashbookEntry) => {
    toggleExclusion.mutate(
      { entryId: entry.id, excluded: !entry.excluded },
      {
        onSuccess: () => addToast(entry.excluded ? '집계에 다시 포함했습니다.' : '집계에서 제외했습니다.'),
        onError: (error) =>
          addToast(error instanceof Error ? error.message : '처리에 실패했습니다.', { variant: 'error' }),
      },
    );
  };

  return (
    <div data-pagination-anchor="" className="space-y-4 scroll-mt-16 md:scroll-mt-6">
      <ViewHeaderRow
        name={isSemester ? '이번 학기' : isAllTime ? '전체 기간' : undefined}
        detail={isSemester && <SemesterSpan today={today} />}
      >
        {!isAllTime && (
          <button type="button" onClick={() => pressPeriod('')} className={viewButtonCls}>
            전체 기간 보기
          </button>
        )}
        {!isSemester && (
          <button type="button" onClick={() => pressPeriod(semesterStart)} className={viewButtonCls}>
            이번 학기로
          </button>
        )}
      </ViewHeaderRow>

      {/* 모바일은 여러 칸이면 금액이 꺾인다 — 흰 상자 하나에 이름·금액 한 줄씩 둔다. md 는 사이드바가 붙어 좁다 — 네 칸은 lg 부터. */}
      <div
        className={cn(
          'grid gap-3 max-md:grid-cols-1 max-md:gap-0 max-md:rounded-lg max-md:bg-card max-md:px-4 max-md:py-2',
          hasCarryover ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3',
        )}
      >
        {hasCarryover && <SummaryCard label="지난 학기까지 이월" value={carryover} tone="balance" />}
        <SummaryCard label={hasCarryover ? '이번 학기 수입' : '총수입'} value={summary?.totalIncome} tone="income" />
        <SummaryCard label={hasCarryover ? '이번 학기 지출' : '총지출'} value={summary?.totalExpense} tone="expense" />
        <SummaryCard
          label="장부 잔액"
          value={hasCarryover ? balanceWithCarryover : summary?.bookBalance}
          tone="balance"
          isTotal={hasCarryover}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TYPE_FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setTypeFilter(value);
              setPage(0);
            }}
            className={cn(
              'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors max-md:min-h-11',
              typeFilter === value ? 'border-ink bg-ink text-paper' : 'border-line text-charcoal-2 hover:bg-graysoft',
            )}
          >
            {value === 'ALL' ? '전체' : value === 'INCOME' ? '수입' : '지출'}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setHideExcluded((current) => !current);
            setPage(0);
          }}
          className={cn(
            'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors max-md:min-h-11',
            hideExcluded ? 'border-ink bg-ink text-paper' : 'border-line text-charcoal-2 hover:bg-graysoft',
          )}
        >
          제외 항목 숨기기
        </button>
        <select
          aria-label="카테고리 필터"
          value={categoryFilter}
          onChange={(event) => {
            setCategoryFilter(isCashbookCategory(event.target.value) ? event.target.value : 'ALL');
            setPage(0);
          }}
          className="rounded-md border border-field px-3 py-1.5 text-sm outline-none focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:h-11 max-md:w-full"
        >
          <option value="ALL">전체 카테고리</option>
          {ALL_CATEGORIES.map((code) => (
            <option key={code} value={code}>{cashbookCategoryLabel(code)}</option>
          ))}
        </select>
        {/* 아이폰은 빈 날짜 칸이 빈 상자로 보여 둘을 구분할 수 없다 — 모바일에만 이름을 보인다(접근 이름은 aria-label). */}
        <div className="md:contents max-md:w-[calc(50%-0.25rem)] max-md:space-y-1">
          <span aria-hidden className="block text-xs font-semibold text-charcoal-2 md:hidden">시작일</span>
          <input
            type="date"
            aria-label="시작일"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setPage(0);
            }}
            className="rounded-md border border-field px-3 py-1.5 text-sm outline-none focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:min-h-11 max-md:w-full"
          />
        </div>
        <div className="md:contents max-md:w-[calc(50%-0.25rem)] max-md:space-y-1">
          <span aria-hidden className="block text-xs font-semibold text-charcoal-2 md:hidden">종료일</span>
          <input
            type="date"
            aria-label="종료일"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setPage(0);
            }}
            className="rounded-md border border-field px-3 py-1.5 text-sm outline-none focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:min-h-11 max-md:w-full"
          />
        </div>
        <input
          type="text"
          aria-label="장부 검색"
          placeholder="설명·메모·카테고리 검색"
          value={keyword}
          onChange={(event) => {
            setKeyword(event.target.value);
            setPage(0);
          }}
          className="ml-auto rounded-md border border-field px-3 py-1.5 text-sm outline-none focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:ml-0 max-md:min-h-11 max-md:w-full"
        />
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setRegisterType('INCOME')} className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4 max-md:text-sm">수입 등록</button>
        <button type="button" onClick={() => setRegisterType('EXPENSE')} className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4 max-md:text-sm">지출 등록</button>
      </div>

      {isListLoading ? (
        <LoadingGate label="장부 불러오는 중" className="min-h-0 py-8" />
      ) : isRetrying || !entryPage ? (
        // 실패와 다시 받는 중을 한 분기로 그린다 — '다시 시도' 버튼이 같은 노드로 남아 포커스를 잃지 않는다.
        <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
          <p id={failureMessageId} className="text-sm text-charcoal-2">장부를 불러오지 못했어요.</p>
          <div className="mt-3 flex justify-center gap-2">
            <button
              type="button"
              aria-disabled={isRetrying || undefined}
              aria-describedby={failureMessageId}
              onClick={() => {
                if (isRetrying) return;
                markRetry();
                markRetryPressed();
                void refetchEntries();
                // 함께 실패한 합계도 다시 받는다 — 받은 합계는 그대로 둔다(쪽 이동처럼 다시 부르지 않는다).
                if (isSummaryError) void refetchSummary({ cancelRefetch: false });
                // 꺼진 조회도 refetch 는 보낸다 — 이월을 보일 때만 부른다.
                if (hasCarryover && carryoverQuery.isError) void carryoverQuery.refetch({ cancelRefetch: false });
              }}
              className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4"
            >
              {isRetrying ? '다시 불러오는 중' : '다시 시도'}
            </button>
            {page > 0 && (
              <button
                type="button"
                onClick={() => setPage(0)}
                className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4"
              >
                첫 페이지로
              </button>
            )}
          </div>
          {retryFailedStatus}
        </div>
      ) : entryPage.content.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
          {isSemester ? (
            <>
              <p className="text-sm text-charcoal-2">
                {hasCarryover && !hideExcluded ? '이번 학기에 적은 내역이 아직 없어요.' : '이번 학기에는 조건에 맞는 내역이 없어요.'}
              </p>
              <button
                type="button"
                onClick={() => pressPeriod('')}
                className="mt-3 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4"
              >
                전체 기간 보기
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-charcoal-2">장부 항목이 없습니다.</p>
              <p className="mt-1 text-xs text-charcoal-3">수입·지출을 등록하거나 BANK 거래를 동기화하면 표시됩니다.</p>
            </>
          )}
        </div>
      ) : (
        // 처음 가는 쪽·새 조건을 받는 동안(자리 채움) 목록·푸터를 흐린다 — 이전 조건의 건수를 새 결과로 읽지 않게(#906).
        // aria-busy 는 목록에만 — 쪽 표시 라이브 영역이 busy 영역 안에 들면 보조기기가 알림을 미룰 수 있다.
        // 행 버튼은 잠그지 않는다 — 행 동작은 그 행 id 로만 가고, 삭제는 확인 창에 금액·설명을 보인다.
        <div className={cn('space-y-4', isPlaceholderData && 'opacity-60 transition-opacity')}>
          <ul aria-busy={isPlaceholderData || undefined} className="space-y-2">
            {entryPage.content.map((entry) => (
              <li
                key={entry.id}
                className={cn(
                  // 모바일과 md(사이드바가 붙어 본문이 좁다)에서 한 줄이면 설명·분류가 잘린다 — lg 미만은 설명·분류 줄과 금액·버튼 줄로 나눈다(#1429).
                  'flex flex-col gap-2 rounded-xl border border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4',
                  'max-md:rounded-lg max-md:border-transparent max-md:bg-card',
                  entry.excluded && 'opacity-60',
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink max-lg:break-keep max-lg:break-words lg:truncate">
                    {entry.description}
                    <span className="ml-1.5 text-xs font-normal text-charcoal-3">
                      {cashbookCategoryLabel(entry.categoryCode, entry.customCategory)}
                    </span>
                    {entry.source === 'BANK_API' && (
                      <span className="ml-1.5 rounded bg-graysoft px-1.5 py-0.5 text-[10px] text-charcoal-3">자동</span>
                    )}
                    {entry.excluded && (
                      <span className="ml-1.5 rounded bg-coral/10 px-1.5 py-0.5 text-[10px] text-coral-deep">제외됨</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-charcoal-3">{entry.transactionDate}{entry.memo ? ` · ${entry.memo}` : ''}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 max-lg:justify-end max-md:flex-wrap max-md:gap-2">
                  <span
                    className={cn(
                      'text-sm font-bold max-md:mr-auto',
                      entry.entryType === 'INCOME' ? 'text-sage-deep' : 'text-coral-deep',
                      entry.excluded && 'line-through',
                    )}
                  >
                    {entry.entryType === 'INCOME' ? '+' : '−'}{formatWon(entry.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleExclusion(entry)}
                    disabled={toggleExclusion.isPending}
                    className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50 max-md:min-h-11 max-md:min-w-11"
                  >
                    {entry.excluded ? '복원' : '제외'}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      editButtonRef.current = event.currentTarget;
                      setEditTarget(entry);
                    }}
                    className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft max-md:min-h-11 max-md:min-w-11"
                  >
                    수정
                  </button>
                  {entry.source === 'MANUAL' && (
                    <button type="button" onClick={() => setDeleteTarget(entry)} disabled={deleteEntry.isPending} className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-danger transition-colors hover:bg-danger/5 disabled:opacity-50 max-md:min-h-11 max-md:min-w-11">삭제</button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {/* 같은 화면 청구 목록(BillList)과 같은 푸터 — 쪽 표시·버튼 상태는 받은 응답의 page·hasNext 를 따른다.
              끝 쪽·받는 중에는 disabled 대신 aria-disabled — 누른 버튼이 꺼져 포커스가 문서 앞으로 빠지지 않게(WeekPicker 와 같은 이유).
              끝 쪽만 조건부 클래스로 흐린다 — aria-disabled: 변형을 쓰면 받는 중 잠김까지 흐려져 깜빡인다(#1360). */}
          <footer className="flex items-center justify-between text-xs text-charcoal-3">
            <span>총 {entryPage.totalElements}건</span>
            <nav aria-label="장부 페이지" className="flex items-center gap-2">
              <button
                type="button"
                aria-disabled={isPreviousLocked || undefined}
                onClick={(event) => {
                  if (isPreviousLocked) return;
                  setPage((current) => Math.max(0, current - 1));
                  scrollToPaginatedListStart(event.currentTarget);
                }}
                className={cn('rounded-md border border-line px-2 py-1 max-md:min-h-11 max-md:min-w-11 max-md:px-3', isFirstPage && 'cursor-not-allowed opacity-40')}
              >
                이전
              </button>
              <span aria-live="polite" aria-atomic="true">
                {entryPage.page + 1} / {Math.max(1, entryPage.totalPages)}
              </span>
              <button
                type="button"
                aria-disabled={isNextLocked || undefined}
                onClick={(event) => {
                  if (isNextLocked) return;
                  setPage((current) => current + 1);
                  scrollToPaginatedListStart(event.currentTarget);
                }}
                className={cn('rounded-md border border-line px-2 py-1 max-md:min-h-11 max-md:min-w-11 max-md:px-3', isLastPage && 'cursor-not-allowed opacity-40')}
              >
                다음
              </button>
            </nav>
          </footer>
        </div>
      )}

      {registerType && (
        <CashbookEntryDialog clubId={clubId} entryType={registerType} onSaved={onSaved} onClose={() => setRegisterType(null)} />
      )}
      {editTarget && (
        <CashbookEntryDialog
          clubId={clubId}
          entryType={editTarget.entryType}
          entry={editTarget}
          onSaved={onSaved}
          onCloseAutoFocus={(event) => {
            if (editButtonRef.current?.isConnected) return;
            event.preventDefault();
            headingRef?.current?.focus({ preventScroll: true });
          }}
          onClose={() => setEditTarget(null)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="이 항목을 삭제할까요?"
        description={
          deleteTarget && (
            <>
              {deleteTarget.entryType === 'INCOME' ? '+' : '−'}
              {formatWon(deleteTarget.amount)} · {deleteTarget.description}
              <br />
              되돌릴 수 없어요.
            </>
          )
        }
        isPending={deleteEntry.isPending}
        busyLabel="항목 삭제 중"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDelete(deleteTarget);
        }}
      />
    </div>
  );
}

type SummaryCardProps = {
  label: string;
  /** 못 받았으면(로딩·실패) undefined — 0원으로 단정하지 않고 '—' 를 보인다. */
  value: number | undefined;
  tone: 'income' | 'expense' | 'balance';
  /** 윗줄들을 셈한 줄 — 모바일에서 위에 선을 긋는다. */
  isTotal?: boolean;
};

function SummaryCard({ label, value, tone, isTotal = false }: SummaryCardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-line px-4 py-3 max-md:flex max-md:items-baseline max-md:justify-between max-md:rounded-none max-md:border-0 max-md:px-0 max-md:py-1.5',
        isTotal && 'max-md:mt-1 max-md:border-t max-md:pt-2.5',
      )}
    >
      <p className="text-xs text-charcoal-3 max-md:text-[13px]">{label}</p>
      <p className={cn('mt-1 text-sm font-bold max-md:mt-0 max-md:text-base', tone === 'income' ? 'text-sage-deep' : tone === 'expense' ? 'text-coral-deep' : 'text-ink')}>
        {value === undefined ? '—' : formatWon(value)}
      </p>
    </div>
  );
}
