'use client';

import { use, useId, useRef, useState } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { BulkApproveResult, JoinRequestStatus } from '@duing/types';
import { useBulkApproveJoinRequestsMutation, useJoinRequestsQuery } from '@duing/hooks';

import { cn } from '@/app/_lib/cn';
import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { toRoute } from '@/app/_lib/route';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { RetryButton } from '@/app/_components/RetryButton';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import { JoinRequestBulkBar } from './_components/JoinRequestBulkBar';
import { JoinRequestCardList } from './_components/JoinRequestCardList';
import { JoinRequestTable } from './_components/JoinRequestTable';
import { JoinRequestDetailPanel } from './_components/JoinRequestDetailPanel';
import { BulkApproveResultDialog } from './_components/BulkApproveResultDialog';
import {
  JOIN_REQUEST_STATUSES,
  joinRequestEmptyMessage,
  joinRequestStatusLabel,
} from './_lib/joinRequestStatus';
import { ArrowLeft } from '@/components/duing/Icon';

// 권한 가드는 [clubId]/layout.tsx 의 ManageGuard 공통이라 이 페이지에는 두지 않는다.
export default function JoinRequestsPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId: clubIdParam } = use(params);
  const currentClubId = parsePositiveIdParam(clubIdParam);
  if (currentClubId === null) {
    notFound();
  }

  return <JoinRequestsView clubId={currentClubId} />;
}

function JoinRequestsView({ clubId }: { clubId: number }) {
  const [status, setStatus] = useState<JoinRequestStatus>('PENDING');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set());
  const [detailId, setDetailId] = useState<number | null>(null);
  // 결과와 이름 스냅샷을 한 덩어리로 든다 — 따로 두면 한쪽만 갱신돼 사유와 이름이 어긋난다.
  const [bulkResult, setBulkResult] = useState<{
    result: BulkApproveResult;
    names: ReadonlyMap<number, string>;
  } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const requestsQuery = useJoinRequestsQuery(clubId, status);
  const loadFailure = useLoadFailure(withoutStaleData(requestsQuery), headingRef);
  // 다른 상태를 보는 동안에도 대기 칩에 건수를 붙인다 — 대기를 볼 때는 위와 같은 쿼리다.
  const pendingQuery = useJoinRequestsQuery(clubId, 'PENDING');
  const bulkApprove = useBulkApproveJoinRequestsMutation(clubId);
  const { addToast } = useToast();
  const isBelowMd = useIsBelowMd();
  const listRef = useRef<HTMLDivElement>(null);

  const pendingCount = pendingQuery.isSuccess ? pendingQuery.data.length : 0;
  const requests = requestsQuery.data ?? [];
  // 대기 중일 때만 선택·일괄 승인이 성립한다 — 이미 처리된 요청은 다시 승인할 수 없다.
  const selectable = status === 'PENDING';
  // 갱신으로 목록에서 빠진 요청의 선택은 조용히 흘리지 않고 렌더 시점에 걸러낸다.
  const visibleSelectedIds = requests
    .map((each) => each.joinRequestId)
    .filter((joinRequestId) => selectedIds.has(joinRequestId));

  // 승인·거절로 눌렀던 카드나 버튼이 사라지면 초점이 갈 곳을 잃는다. 데스크탑은 전과 같다(tabIndex 가 없어 아무 일도 없다).
  function focusList() {
    listRef.current?.focus({ preventScroll: true });
  }

  function changeStatus(nextStatus: JoinRequestStatus) {
    setStatus(nextStatus);
    // 상태를 넘나들면 앞 탭의 선택·상세가 남아 남의 목록에 붙는다.
    setSelectedIds(new Set());
    setDetailId(null);
  }

  function toggleSelect(joinRequestId: number) {
    // 남겨 두면 다시 고를 때 지난 실패 문구가 따라온다.
    setBulkError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(joinRequestId)) next.delete(joinRequestId);
      else next.add(joinRequestId);
      return next;
    });
  }

  function toggleAll() {
    setBulkError(null);
    setSelectedIds((prev) => {
      const everyVisibleSelected =
        requests.length > 0 && requests.every((each) => prev.has(each.joinRequestId));
      const next = new Set(prev);
      requests.forEach((each) => {
        if (everyVisibleSelected) next.delete(each.joinRequestId);
        else next.add(each.joinRequestId);
      });
      return next;
    });
  }

  async function approveSelected() {
    if (visibleSelectedIds.length === 0) return;
    setBulkError(null);
    // 승인 직후 목록이 갱신되면 실패한 요청(자동 거절·기처리)이 목록에서 빠져 이름을 못 찾는다.
    // 결과 다이얼로그에 쓸 이름은 제출 시점에 떠 둔다.
    const namesAtSubmit = new Map(
      requests
        .filter((each) => selectedIds.has(each.joinRequestId))
        .map((each) => [each.joinRequestId, each.userName]),
    );
    try {
      const result = await bulkApprove.mutateAsync({ joinRequestIds: visibleSelectedIds });
      setSelectedIds(new Set());
      setDetailId(null);
      // 전부 성공하면 다이얼로그로 한 번 더 막지 않는다 — 확인할 실패 사유가 없다.
      if (result.failures.length === 0) {
        addToast(`${result.approvedCount}건을 승인했습니다.`);
        focusList();
        return;
      }
      setBulkResult({ result, names: namesAtSubmit });
    } catch (bulkFailure) {
      setBulkError(extractErrorMessage(bulkFailure) ?? '일괄 승인에 실패했어요.');
    }
  }

  const detailOpen = detailId !== null;
  const bulkBarOpen = selectable && visibleSelectedIds.length > 0;

  return (
    <div
      className={cn(
        'mx-auto max-w-6xl space-y-6 px-6 py-10 max-md:space-y-4 max-md:px-4',
        // 고정 바가 마지막 카드를 가리지 않게(오류 문구가 붙은 높이까지).
        bulkBarOpen && 'max-md:pb-[calc(10rem+env(safe-area-inset-bottom))]',
      )}
    >
      <header>
        <Link
          href={toRoute(`/manage/clubs/${clubId}/members`)}
          className="inline-flex items-center gap-1 text-sm font-medium text-charcoal-3 hover:text-ink max-md:hidden"
        >
          <ArrowLeft size={14} aria-hidden />
          부원 관리
        </Link>
        <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-xl font-bold outline-none max-md:sr-only">가입 요청</h1>
        <p className="mt-1 text-sm text-charcoal-3">
          <span className="max-md:hidden">가입 링크로 접수된 요청을 확인하고 승인·거절합니다. </span>승인하면 바로 동아리 부원이 됩니다.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {JOIN_REQUEST_STATUSES.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={status === each}
            onClick={() => changeStatus(each)}
            className={cn(
              'rounded-full border px-4 py-1.5 text-sm font-medium transition-colors max-md:min-h-11',
              status === each
                ? 'border-ink bg-ink text-paper'
                : 'border-line text-charcoal-2 hover:border-ink hover:text-ink',
            )}
          >
            {joinRequestStatusLabel(each)}
            {isBelowMd && each === 'PENDING' && pendingCount > 0 && ` ${pendingCount}`}
          </button>
        ))}
      </div>

      {bulkBarOpen && !isBelowMd && (
        <div
          role="region"
          aria-label="가입 요청 일괄 작업"
          className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-graysoft/40 px-4 py-3"
        >
          <button
            type="button"
            onClick={approveSelected}
            disabled={bulkApprove.isPending}
            className="btn btn-primary btn-sm"
          >
            {bulkApprove.isPending && <ButtonSpinner />}
            선택 {visibleSelectedIds.length}건 일괄 승인
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="btn btn-ghost btn-sm"
          >
            선택 해제
          </button>
          {bulkError && (
            <p role="alert" className="text-sm text-coral-deep">
              {bulkError}
            </p>
          )}
        </div>
      )}

      {!loadFailure.isShown && requestsQuery.isPending && <LoadingGate label="가입 요청 목록 불러오는 중" />}
      {loadFailure.isShown && (
        <div className="py-12 text-center">
          <p id={loadFailureId} role="alert" className="text-sm text-coral-deep">
            {extractErrorMessage(loadFailure.error) ?? '가입 요청을 불러오지 못했어요.'}
          </p>
          <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
        </div>
      )}

      {requestsQuery.isSuccess && (
        <div
          className={
            detailOpen
              ? 'gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start'
              : undefined
          }
        >
          <div
            ref={listRef}
            role={isBelowMd ? 'group' : undefined}
            aria-label={isBelowMd ? '가입 요청 목록' : undefined}
            tabIndex={isBelowMd ? -1 : undefined}
            className="min-w-0 outline-none"
          >
            {isBelowMd && requests.length > 0 ? (
              <JoinRequestCardList
                requests={requests}
                selectable={selectable}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleAll={toggleAll}
                onOpenDetail={setDetailId}
              />
            ) : (
              <JoinRequestTable
                requests={requests}
                selectable={selectable}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleAll={toggleAll}
                onOpenDetail={setDetailId}
                emptyMessage={joinRequestEmptyMessage(status)}
              />
            )}
          </div>
          {detailId !== null && (
            <div className="mt-4 lg:sticky lg:top-4 lg:mt-0">
              <JoinRequestDetailPanel
                // 요청이 바뀌면 본문을 새로 마운트한다 — 앞 요청의 실패 메시지가 다음 요청 화면에 남는다.
                key={detailId}
                clubId={clubId}
                joinRequestId={detailId}
                userName={requests.find((each) => each.joinRequestId === detailId)?.userName}
                onFocusList={focusList}
                onClose={() => setDetailId(null)}
                onDecided={(decidedId) => {
                  setDetailId(null);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.delete(decidedId);
                    return next;
                  });
                }}
              />
            </div>
          )}
        </div>
      )}

      {bulkBarOpen && isBelowMd && (
        <JoinRequestBulkBar
          selectedCount={visibleSelectedIds.length}
          pending={bulkApprove.isPending}
          error={bulkError}
          onApprove={approveSelected}
          onClear={() => setSelectedIds(new Set())}
        />
      )}

      {bulkResult !== null && (
        <BulkApproveResultDialog
          result={bulkResult.result}
          names={bulkResult.names}
          onFocusList={isBelowMd ? focusList : undefined}
          onClose={() => setBulkResult(null)}
        />
      )}
    </div>
  );
}
