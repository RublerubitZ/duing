'use client';

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import Link from 'next/link';

import {
  useCancelBillMutation,
  useClubFeeBillsQuery,
  useClubMembersQuery,
} from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import type { BillSearchParams, ClubMember, FeeBill, FeeStatus } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';

import { feeStatusChip, feeStatusLabel, formatWon } from '@/app/_lib/feeLabels';
import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useRetryFailedStatus } from '@/app/_lib/useRetryFailedStatus';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

import { billActions, billProgressPercent } from '../_lib/billActions';
import { billMemberName } from '../_lib/billMemberName';
import { billViewParams, type BillView } from '../_lib/billView';
import { FEE_STATUSES } from '../_lib/feeTabs';
import { BillCard, type BillItemProps } from './BillCard';
import { RecordPaymentDialog } from './RecordPaymentDialog';
import { PaymentHistory } from './PaymentHistory';
import { LoadingGate } from '@/components/loading/LoadingGate';

type BillListProps = {
  clubId: number;
  /** 처음 상태 필터 — 운영진 홈 회비 연체 행은 OVERDUE 로 연다. 없으면 전체. */
  initialStatusFilter?: FeeStatus | '';
  /** 없으면 전체 기간. */
  view?: BillView;
  onViewChange?: (view: BillView) => void;
  /** KST yyyy-MM-dd — 요약 카드와 같은 값을 받는다. */
  today?: string;
  /** 다시 시도가 성공해 누른 버튼이 사라지거나(#1776) 청구 취소를 보내거나 납부를 기록한 뒤 포커스를 받을 화면 제목. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
};

const PAGE_SIZE = 20;

// h-11: 아이폰의 기본 선택 칸은 min-height 를 무시한다.
const inputCls =
  'rounded-md border border-field px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:h-11 max-md:w-full';

// 부원 검색 드롭다운에 한 번에 보여줄 최대 결과 수.
const MEMBER_SEARCH_LIMIT = 8;

export function BillList({
  clubId,
  initialStatusFilter = '',
  view = 'ALL',
  onViewChange,
  today = todayKstDateString(new Date()),
  headingRef,
}: BillListProps) {
  const [page, setPage] = useState(0);
  // 보기가 바뀌면 1쪽으로. 보기는 부모가 바꾸므로 그리는 중에 맞춘다 — effect 로 하면 옛 쪽 번호로 요청이 한 번 더 나간다.
  const [pagedView, setPagedView] = useState(view);
  if (view !== pagedView) {
    setPagedView(view);
    setPage(0);
  }
  const [statusFilter, setStatusFilter] = useState<FeeStatus | ''>(initialStatusFilter);
  const [periodFilter, setPeriodFilter] = useState('');
  const [selectedMember, setSelectedMember] = useState<ClubMember | null>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const BillItem = useIsBelowMd() ? BillCard : BillRow;

  const { data: members } = useClubMembersQuery(clubId);

  // userId → ClubMember 매핑. 청구 행/다이얼로그에서 이름·학번을 빠르게 조회한다.
  const memberByUserId = useMemo(() => {
    const map = new Map<number, ClubMember>();
    for (const member of members ?? []) {
      map.set(member.userId, member);
    }
    return map;
  }, [members]);

  const memberOf = (userId: number): ClubMember | undefined => memberByUserId.get(userId);
  const memberLabel = (bill: FeeBill): string => {
    const { name, isFormer } = billMemberName(bill, memberOf(bill.userId));
    return isFormer ? `${name}(나간 부원)` : name;
  };

  // 이름·학번 부분 일치(대소문자 무시) 검색 결과. 비어 있는 질의는 빈 배열.
  const memberSearchResults = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    if (!query) {
      return [];
    }
    return (members ?? [])
      .filter(
        (member) =>
          member.name.toLowerCase().includes(query) ||
          member.studentId.toLowerCase().includes(query),
      )
      .slice(0, MEMBER_SEARCH_LIMIT);
  }, [members, memberQuery]);

  const params: BillSearchParams = {
    page,
    size: PAGE_SIZE,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(periodFilter.trim() ? { billingPeriod: periodFilter.trim() } : {}),
    ...(selectedMember ? { userId: selectedMember.userId } : {}),
    ...billViewParams(view, today),
  };
  const isFiltered = statusFilter !== '' || periodFilter.trim() !== '' || selectedMember !== null;

  // 쪽·조건을 바꾸는 동안 이전 목록을 남긴다 — 행마다 부원 이름이 보이고 행 동작은 그 청구 id 로만 가서,
  // 수동 매칭(옵션 없이 부원별 조회)처럼 엉뚱한 대상에 붙일 위험이 없다.
  const {
    data: bills,
    isLoading,
    fetchStatus,
    isFetchedAfterMount,
    isPlaceholderData,
    refetch: refetchBills,
  } = useClubFeeBillsQuery(clubId, params, { keepPreviousList: true });
  const failureMessageId = useId();

  // 취소·납부로 지금 페이지가 상태 필터 범위 밖이 되면 마지막 유효 페이지로 옮긴다(장부 CashbookPanel 과 같은 보정 — useEffect 금지는 데이터 패칭 한정).
  // 다시 받는 중(재시도 멈춤 포함)에는 판단하지 않는다 — 새 page 키는 받는 동안 이전 쪽 자리 채움을, 무효 표시된 옛 캐시는 지난 totalPages 를 들고 있다.
  const loadedTotalPages = fetchStatus !== 'idle' ? undefined : bills?.totalPages;
  useEffect(() => {
    if (loadedTotalPages === undefined) return;
    const lastPage = Math.max(0, loadedTotalPages - 1);
    if (page > lastPage) setPage(lastPage);
  }, [loadedTotalPages, page]);

  const [cancelTarget, setCancelTarget] = useState<FeeBill | null>(null);
  const [recordTarget, setRecordTarget] = useState<FeeBill | null>(null);
  const [historyTarget, setHistoryTarget] = useState<FeeBill | null>(null);

  const selectMember = (member: ClubMember) => {
    setSelectedMember(member);
    setMemberQuery('');
    setPage(0);
  };

  const clearMember = () => {
    setSelectedMember(null);
    setPage(0);
  };

  const page0Based = bills?.page ?? 0;
  const totalPages = bills?.totalPages ?? 0;
  const totalElements = bills?.totalElements ?? 0;
  const hasNext = bills?.hasNext ?? false;

  // 이 키에서 실패를 본 뒤 다시 받는 중 — 실패 상자를 두고 버튼만 잠근다(장부·다른 목록 화면과 같은 규칙).
  // 2쪽 이후 실패 뒤에는 이전 쪽 자리 채움이 붙어도 다시 받는 중이다. 실패 캐시가 남은 쪽으로 다시 옮겨 온 직후는
  // isFetchedAfterMount 가 거짓이라 들지 않는다 — 처음 가는 쪽처럼 이전 쪽을 흐리게 둔다.
  // 받는 중 여부는 isFetching 이 아니라 fetchStatus 로 본다(보정 effect·빈 캐시 로딩도 같은 기준 — 첫 로딩 판정 isLoading 만
  // 멈춤을 빼는 의도된 예외다). 재시도 대기 뒤 탭이 가려지면 TanStack 이 재시도를 멈춰(paused) isFetching 이 거짓이 되고,
  // 그러면 잠긴 버튼이 '다시 시도'로 풀리거나 자리 채움 목록이 다시 그려진다.
  const isRetrying = fetchStatus !== 'idle' && isFetchedAfterMount && (bills === undefined || isPlaceholderData);
  // 받는 중인데 목록이 비면(빈 결과를 캐시한 조건으로 돌아감 등) "없습니다"를 단정하지 않고 로딩으로 둔다.
  const isListLoading = !isRetrying && (isLoading || (fetchStatus !== 'idle' && bills?.content.length === 0));
  // 처음 가는 쪽·새 조건을 받는 동안 푸터는 이전 쪽 번호를 보인다 — 또 누르면 한 쪽을 건너뛰므로 잠근다(겉모습은 그대로).
  const isPreviousLocked = page0Based === 0 || isPlaceholderData;
  const isNextLocked = !hasNext || isPlaceholderData;
  const isRetryShown = !isListLoading && (isRetrying || !bills);
  const markRetry = useRetrySuccessFocus(headingRef, isRetryShown, isRetrying);
  const { status: retryFailedStatus, markRetryPressed } = useRetryFailedStatus(isRetrying, isRetryShown);

  return (
    <div data-pagination-anchor="" className="space-y-4 scroll-mt-16 md:scroll-mt-6">
      {/* 이전 학기 미납은 위쪽의 건수·금액과 목록이 늘 같아야 한다 — 거르는 칸을 두지 않는다. */}
      {view !== 'PAST_UNPAID' && (
        <div className="flex flex-wrap items-end gap-3 max-md:grid max-md:grid-cols-2">
          <div className="flex flex-col gap-1 max-md:min-w-0">
            <label htmlFor="bill-filter-period" className="text-xs font-semibold text-charcoal-2">
              회차
            </label>
            <input
              id="bill-filter-period"
              type="text"
              placeholder="2026-07"
              value={periodFilter}
              onChange={(event) => {
                setPeriodFilter(event.target.value);
                setPage(0);
              }}
              className={inputCls}
            />
          </div>
          <div className="flex flex-col gap-1 max-md:min-w-0">
            <label htmlFor="bill-filter-status" className="text-xs font-semibold text-charcoal-2">
              상태
            </label>
            <select
              id="bill-filter-status"
              aria-label="청구 상태 필터"
              value={statusFilter}
              onChange={(event) => {
                const nextStatus = event.target.value;
                setStatusFilter(isFeeStatus(nextStatus) ? nextStatus : '');
                setPage(0);
              }}
              className={inputCls}
            >
              <option value="">전체</option>
              {FEE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {feeStatusLabel(status)}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex flex-col gap-1 max-md:col-span-2">
            <span className="text-xs font-semibold text-charcoal-2">부원</span>
            {selectedMember ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-graysoft px-3 py-2 text-sm text-ink max-md:min-h-11 max-md:justify-between">
                {selectedMember.name} · {selectedMember.studentId}
                <button
                  type="button"
                  aria-label="부원 필터 해제"
                  onClick={clearMember}
                  className="text-charcoal-3 transition-colors hover:text-danger max-md:relative max-md:before:absolute max-md:before:-inset-4 max-md:before:content-['']"
                >
                  ×
                </button>
              </span>
            ) : (
              <>
                <input
                  type="text"
                  aria-label="부원 검색"
                  placeholder="부원 이름·학번 검색"
                  value={memberQuery}
                  onChange={(event) => setMemberQuery(event.target.value)}
                  className={inputCls}
                />
                {memberQuery.trim() && (
                  <ul className="absolute left-0 top-full z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line bg-paper py-1 shadow-2">
                    {memberSearchResults.length === 0 ? (
                      <li className="px-3 py-2 text-sm text-charcoal-3">검색 결과 없음</li>
                    ) : (
                      memberSearchResults.map((member) => (
                        <li key={member.userId}>
                          <button
                            type="button"
                            onClick={() => selectMember(member)}
                            className="flex w-full items-center px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-graysoft max-md:min-h-11"
                          >
                            {member.name} · {member.studentId}
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {isListLoading ? (
        <LoadingGate label="청구 목록 불러오는 중" className="min-h-0 py-8" />
      ) : isRetrying || !bills ? (
        // 실패와 다시 받는 중을 한 분기로 그린다 — '다시 시도' 버튼이 같은 노드로 남아 포커스를 잃지 않는다.
        <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
          <p id={failureMessageId} className="text-sm text-charcoal-2">청구 목록을 불러오지 못했어요.</p>
          <div className="mt-3 flex justify-center gap-2">
            <button
              type="button"
              aria-disabled={isRetrying || undefined}
              aria-describedby={failureMessageId}
              onClick={() => {
                if (isRetrying) return;
                markRetry();
                markRetryPressed();
                void refetchBills();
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
      ) : bills.content.length === 0 ? (
        <EmptyBills view={view} isFiltered={isFiltered} onSearchAll={() => onViewChange?.('ALL')} />
      ) : (
        // 처음 가는 쪽·새 조건을 받는 동안(자리 채움) 목록·푸터를 흐린다 — 이전 조건의 건수를 새 결과로 읽지 않게(#906).
        // aria-busy 는 목록에만 — 쪽 표시 라이브 영역이 busy 영역 안에 들면 보조기기가 알림을 미룰 수 있다.
        // 행 버튼은 잠그지 않는다 — 행 동작은 그 청구 id 로만 가고, 취소는 확인 창에 부원·회차를 보인다.
        <div className={cn('space-y-4', isPlaceholderData && 'opacity-60 transition-opacity')}>
          <ul aria-busy={isPlaceholderData || undefined} className="space-y-2 max-md:space-y-3">
            {bills.content.map((bill) => (
              <BillItem
                key={bill.id}
                clubId={clubId}
                bill={bill}
                member={memberOf(bill.userId)}
                onCancel={() => setCancelTarget(bill)}
                onRecord={() => setRecordTarget(bill)}
                onHistory={() => setHistoryTarget(bill)}
              />
            ))}
          </ul>

          {/* 끝 쪽·받는 중에는 disabled 대신 aria-disabled — 누른 버튼이 꺼져 포커스가 문서 앞으로 빠지지 않게(WeekPicker 와 같은 이유).
              끝 쪽만 조건부 클래스로 흐린다 — aria-disabled: 변형을 쓰면 받는 중 잠김까지 흐려져 깜빡인다(#1360). */}
          <footer className="flex items-center justify-between text-xs text-charcoal-3">
            <span>총 {totalElements}건</span>
            <nav aria-label="청구 목록 페이지" className="flex items-center gap-2">
              <button
                type="button"
                aria-disabled={isPreviousLocked || undefined}
                onClick={(event) => {
                  if (isPreviousLocked) return;
                  setPage((current) => Math.max(0, current - 1));
                  scrollToPaginatedListStart(event.currentTarget);
                }}
                className={cn('rounded-md border border-line px-2 py-1 max-md:min-h-11 max-md:min-w-11 max-md:px-3', page0Based === 0 && 'cursor-not-allowed opacity-40')}
              >
                이전
              </button>
              <span aria-live="polite" aria-atomic="true">
                {page0Based + 1} / {Math.max(1, totalPages)}
              </span>
              <button
                type="button"
                aria-disabled={isNextLocked || undefined}
                onClick={(event) => {
                  if (isNextLocked) return;
                  setPage((current) => current + 1);
                  scrollToPaginatedListStart(event.currentTarget);
                }}
                className={cn('rounded-md border border-line px-2 py-1 max-md:min-h-11 max-md:min-w-11 max-md:px-3', !hasNext && 'cursor-not-allowed opacity-40')}
              >
                다음
              </button>
            </nav>
          </footer>
        </div>
      )}

      {cancelTarget && (
        <CancelBillConfirm
          clubId={clubId}
          bill={cancelTarget}
          memberName={memberLabel(cancelTarget)}
          headingRef={headingRef}
          onClose={() => setCancelTarget(null)}
        />
      )}

      {recordTarget && (
        <RecordPaymentDialog
          clubId={clubId}
          bill={recordTarget}
          memberName={memberLabel(recordTarget)}
          headingRef={headingRef}
          onClose={() => setRecordTarget(null)}
        />
      )}

      {historyTarget && (
        <PaymentHistory
          clubId={clubId}
          bill={historyTarget}
          memberName={memberLabel(historyTarget)}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}

type EmptyBillsProps = { view: BillView; isFiltered: boolean; onSearchAll: () => void };

function EmptyBills({ view, isFiltered, onSearchAll }: EmptyBillsProps) {
  // 이번 학기 0건은 수납 현황 자리가 이미 말한다.
  if (view === 'SEMESTER' && !isFiltered) return null;
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
      {view === 'SEMESTER' ? (
        <>
          <p className="text-sm text-charcoal-2">이번 학기에는 조건에 맞는 청구가 없어요.</p>
          <button
            type="button"
            onClick={onSearchAll}
            className="mt-3 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4"
          >
            전체 기간에서 찾기
          </button>
        </>
      ) : view === 'PAST_UNPAID' ? (
        <p className="text-sm text-charcoal-2">이전 학기 미납이 없어요.</p>
      ) : isFiltered ? (
        <p className="text-sm text-charcoal-2">조건에 맞는 청구가 없어요.</p>
      ) : (
        <>
          <p className="text-sm text-charcoal-2">발행된 청구가 없습니다.</p>
          <p className="mt-1 text-xs text-charcoal-3">
            {'"청구 발행"'} 버튼으로 활성 부원에게 청구서를 발행하세요.
          </p>
        </>
      )}
    </div>
  );
}

function BillRow({ clubId, bill, member, onCancel, onRecord, onHistory }: BillItemProps) {
  const { isCancelled, hasPayments, canRecord, canCancel, hasReceipt } = billActions(bill);
  const statusChip = feeStatusChip(bill.displayStatus);
  const { name, studentId, isFormer } = billMemberName(bill, member);

  return (
    <li className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-semibold text-ink">
            {name}
            {studentId && (
              <span className="ml-1.5 text-xs font-normal text-charcoal-3">{studentId}</span>
            )}
          </p>
          {isFormer && (
            <span className="shrink-0 rounded-full bg-graysoft px-2 py-0.5 text-[11px] font-medium text-charcoal-2">
              나간 부원
            </span>
          )}
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
              statusChip.badgeClass,
            )}
          >
            {statusChip.label}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-charcoal-3">
          {bill.billingPeriod} · {formatWon(bill.amount)} · 마감 {bill.dueDate}
        </p>

        <div className="mt-2">
          <p className="text-xs text-charcoal-2">
            납부 {formatWon(bill.paidAmount)} / {formatWon(bill.amount)}
            {bill.remainingAmount > 0 && (
              <span className="text-charcoal-3"> · 남은 {formatWon(bill.remainingAmount)}</span>
            )}
          </p>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-graysoft">
            <div
              className="h-full rounded-full bg-sage"
              style={{ width: `${billProgressPercent(bill)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {hasReceipt && (
          <Link
            href={toRoute(`/manage/clubs/${clubId}/fees/${bill.id}/receipt`)}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft"
          >
            영수증
          </Link>
        )}
        <button
          type="button"
          onClick={onRecord}
          disabled={!canRecord}
          className={cn(
            'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors',
            canRecord
              ? 'border-line text-ink hover:bg-graysoft'
              : 'cursor-not-allowed border-line text-charcoal-3 opacity-50',
          )}
        >
          납부 기록
        </button>
        <button
          type="button"
          onClick={onHistory}
          className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft"
        >
          내역
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={!canCancel}
          title={!isCancelled && hasPayments ? '납부 기록이 있으면 취소할 수 없어요' : undefined}
          className={cn(
            'rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors',
            canCancel
              ? 'border-line text-danger hover:bg-danger/5'
              : 'cursor-not-allowed border-line text-charcoal-3 opacity-50',
          )}
        >
          {isCancelled ? '취소됨' : '취소'}
        </button>
      </div>
    </li>
  );
}

type CancelBillConfirmProps = {
  clubId: number;
  bill: FeeBill;
  memberName: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
};

function CancelBillConfirm({ clubId, bill, memberName, headingRef, onClose }: CancelBillConfirmProps) {
  const cancelBill = useCancelBillMutation(clubId);
  const { addToast } = useToast();
  // 보낸 뒤 닫히면 누른 버튼은 곧 없어지거나 잠긴다 — 초점을 화면 제목으로 보낸다.
  const isRequestedRef = useRef(false);

  const confirmCancel = () => {
    isRequestedRef.current = true;
    cancelBill.mutate(bill.id, {
      onSuccess: () => {
        addToast('청구를 취소했습니다.');
        onClose();
      },
      onError: (error) => {
        addToast(error instanceof Error ? error.message : '청구 취소에 실패했습니다.', {
          variant: 'error',
        });
        onClose();
      },
    });
  };

  return (
    <ConfirmDialog
      open
      title="청구 취소"
      description={
        <>
          <span className="font-medium text-ink">{memberName}</span> 의{' '}
          <span className="font-medium text-ink">{bill.billingPeriod}</span> 청구를 취소할까요?
          취소된 청구는 목록에 남으며 같은 회차로 다시 발행할 수 있습니다.
        </>
      }
      confirmLabel="청구 취소"
      cancelLabel="닫기"
      isPending={cancelBill.isPending}
      busyLabel="청구 취소 중"
      onCloseAutoFocus={(event) => {
        if (!isRequestedRef.current) return;
        event.preventDefault();
        headingRef?.current?.focus({ preventScroll: true });
      }}
      onConfirm={confirmCancel}
      onCancel={onClose}
    />
  );
}

function isFeeStatus(value: string): value is FeeStatus {
  return FEE_STATUSES.some((status) => status === value);
}
