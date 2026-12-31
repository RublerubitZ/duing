'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';

import { ApiError } from '@duing/api';
import {
  formatDateTimeKst,
  useApproveMatchMutation,
  useBankTransactionsQuery,
  useIgnoreTransactionMutation,
  useUnmatchTransactionMutation,
} from '@duing/hooks';
import type { BankTransaction, MatchCandidate, MatchStatus } from '@duing/types';

import { useToast } from '@/app/_components/toast/ToastProvider';

import { useBackDismiss } from '@/app/_lib/backDismiss';
import { cn } from '@/app/_lib/cn';
import { formatWon } from '@/app/_lib/feeLabels';

import { ManualMatchDialog } from './ManualMatchDialog';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Pagination } from '@/components/Pagination';
import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';

type BankReviewQueueProps = {
  clubId: number;
};

// 이름 비교용 정규화: 앞뒤·내부 공백을 모두 제거한다('홍 길동' vs '홍길동' 같은 표기 차이를 무시).
function normalizeName(name: string): string {
  return name.replace(/\s+/g, '');
}

// 입금자명이 있고(NH/우리는 비어 있음) 매칭 부원명과 다르면 오매칭 가능성 → 총무가 확인하도록 경고를 띄운다.
// 입금자명이 없으면 대조할 대상이 없어 경고하지 않는다. 대리 입금처럼 다른 게 정상인 경우도 있어 승인은 막지 않는다
// (자동매칭은 KB 입금이면 이름이 같을 때만 된다).
function hasNameMismatch(counterparty: string | null, matchedMemberName: string | null): boolean {
  if (!counterparty || !matchedMemberName) return false;
  return normalizeName(counterparty) !== normalizeName(matchedMemberName);
}

function mutationErrorMessage(error: unknown, fallback: string): string {
  // 409(AlreadyMatched): 동기화 타임아웃 등으로 서버 상태가 이미 바뀐 거래에 승인/무시를 시도한 경우다.
  // onSettled 무효화로 큐는 이미 새로고침되므로, 서버 메시지 대신 상황을 설명하는 안내를 노출한다.
  if (error instanceof ApiError && error.status === 409) {
    return '이미 처리된 거래예요. 목록을 새로고침했어요.';
  }
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return fallback;
}

// 자동·수동 매칭을 한 번에 조회해 '매칭 내역' 한 목록으로 보여준다.
const MATCHED_STATUSES: MatchStatus[] = ['AUTO_MATCHED', 'MANUAL_MATCHED'];

export function BankReviewQueue({ clubId }: BankReviewQueueProps) {
  return (
    <div className="space-y-8">
      <TransactionSection
        clubId={clubId}
        status="PENDING"
        title="검토 대기"
        emptyMessage="검토할 입금 거래가 없습니다."
        notice={
          <p className="break-keep text-xs text-charcoal-3">
            청구에 이미 &lsquo;납부 기록&rsquo;을 남긴 입금이면 승인·매칭하지 말고 &lsquo;무시&rsquo;를 눌러 주세요. 승인·매칭하면 다른 청구까지 납부 처리될 수 있어요.
          </p>
        }
        renderTransaction={(transaction) => (
          <PendingTransactionCard key={transaction.id} clubId={clubId} transaction={transaction} />
        )}
      />
      <TransactionSection
        clubId={clubId}
        status={MATCHED_STATUSES}
        title="매칭 내역"
        emptyMessage="매칭된 거래가 없습니다."
        renderTransaction={(transaction) => (
          <MatchedTransactionRow key={transaction.id} clubId={clubId} transaction={transaction} />
        )}
      />
    </div>
  );
}

type TransactionSectionProps = {
  clubId: number;
  status: MatchStatus | MatchStatus[];
  title: string;
  emptyMessage: string;
  notice?: ReactNode;
  renderTransaction: (transaction: BankTransaction) => ReactNode;
};

function TransactionSection({ clubId, status, title, emptyMessage, notice, renderTransaction }: TransactionSectionProps) {
  const [page, setPage] = useState(0);
  const {
    data: transactionPage,
    isError,
    fetchStatus,
  } = useBankTransactionsQuery(clubId, { status, page });

  // 승인·무시·매칭취소로 지금 페이지가 범위 밖이 되면 마지막 유효 페이지로 옮긴다(청구 목록 BillList 와 같은 보정).
  // 다시 받는 중에는 판단하지 않는다 — 무효 표시된 옛 캐시는 지난 totalPages 를 들고 있다.
  const loadedTotalPages = fetchStatus === 'idle' ? transactionPage?.totalPages : undefined;
  useEffect(() => {
    if (loadedTotalPages === undefined) return;
    const lastPage = Math.max(0, loadedTotalPages - 1);
    if (page > lastPage) setPage(lastPage);
  }, [loadedTotalPages, page]);

  const isEmpty = !transactionPage?.content.length;

  return (
    <section data-pagination-anchor="" className="space-y-3 scroll-mt-16 md:scroll-mt-6">
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      {/* 다시 받기만 실패했으면 받아 둔 목록을 둔다 — 열려 있던 확인 창이 함께 사라지지 않게. */}
      {isError && isEmpty ? (
        <>
          <QueryErrorCard />
          {/* 페이지를 옮긴 직후의 실패엔 페이지 버튼이 없다 — 돌아갈 길을 둔다. */}
          {page > 0 && (
            <div className="text-center">
              <button
                type="button"
                onClick={(event) => {
                  setPage(0);
                  scrollToPaginatedListStart(event.currentTarget);
                }}
                className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft max-md:min-h-11 max-md:px-4"
              >
                첫 페이지로
              </button>
            </div>
          )}
        </>
      ) : transactionPage === undefined || (isEmpty && fetchStatus !== 'idle') ? (
        // 받는 중인데 목록이 비면(비웠던 쪽으로 다시 감 등) "없습니다"를 단정하지 않고 로딩으로 둔다(BillList 와 같은 기준).
        // 옮긴 쪽을 받는 동안은 높이를 잡아 둔다 — 문서가 짧아지면 WebKit 은 밀려 올라간 스크롤을 되돌리지 않아 앞 섹션에 남는다. 스피너는 화면 밖으로 밀리지 않게 위에 붙인다.
        <LoadingGate label={`${title} 불러오는 중`} className={cn('py-8', page > 0 ? 'min-h-dvh items-start' : 'min-h-0')} />
      ) : transactionPage.totalElements === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
          <p className="text-sm text-charcoal-2">{emptyMessage}</p>
        </div>
      ) : (
        <>
          {notice}
          <ul className="space-y-3">{transactionPage.content.map(renderTransaction)}</ul>
          <Pagination
            page={page}
            totalPages={transactionPage.totalPages}
            onChange={setPage}
            ariaLabel={`${title} 페이지`}
            totalElements={transactionPage.totalElements}
            pageSize={transactionPage.size}
            // 모바일은 범위 표기를 한 줄로 올린다 — 한 줄에 두면 '다음'만 아랫줄로 내려간다.
            className="flex-wrap max-md:[&>button]:min-h-11 max-md:[&>span]:mr-0 max-md:[&>span]:w-full max-md:[&>span]:text-center"
          />
        </>
      )}
    </section>
  );
}

// 일시적인 조회 실패 시 빈 상태 대신 보여줄 안내 카드. 원본 에러는 노출하지 않는다.
function QueryErrorCard() {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <p className="text-sm text-charcoal-2">
        거래를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
      </p>
    </div>
  );
}

type PendingTransactionCardProps = {
  clubId: number;
  transaction: BankTransaction;
};

function PendingTransactionCard({ clubId, transaction }: PendingTransactionCardProps) {
  const approveMatch = useApproveMatchMutation(clubId);
  const ignoreTransaction = useIgnoreTransactionMutation(clubId);
  const { addToast } = useToast();
  const [isIgnoreOpen, setIgnoreOpen] = useState(false);
  const [isManualMatchOpen, setManualMatchOpen] = useState(false);

  const approve = (candidate: MatchCandidate) => {
    approveMatch.mutate(
      { txId: transaction.id, feeBillId: candidate.feeBillId },
      {
        onSuccess: () => addToast('매칭을 승인했습니다.'),
        onError: (error) =>
          addToast(mutationErrorMessage(error, '매칭 승인에 실패했습니다.'), { variant: 'error' }),
      },
    );
  };

  const hasCandidates = transaction.candidates.length > 0;
  const isPending = approveMatch.isPending || ignoreTransaction.isPending;

  return (
    <li className="rounded-xl border border-line px-4 py-3 max-md:rounded-lg max-md:border-transparent max-md:bg-card">
      <div className="flex items-start justify-between gap-4 max-md:flex-col max-md:items-stretch max-md:gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink max-md:text-lg">{formatWon(transaction.amount)}</p>
          <p className="mt-0.5 text-xs text-charcoal-3">
            입금시각 {formatDateTimeKst(transaction.transactionAt)}
            {transaction.counterparty && ` · ${transaction.counterparty}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setManualMatchOpen(true)}
            disabled={isPending}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-graysoft disabled:opacity-50 max-md:min-h-11 max-md:flex-1 max-md:text-sm"
          >
            부원 선택 후 매칭
          </button>
          <button
            type="button"
            onClick={() => setIgnoreOpen(true)}
            disabled={isPending}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50 max-md:min-h-11 max-md:px-5 max-md:text-sm"
          >
            무시
          </button>
        </div>
      </div>

      {hasCandidates ? (
        <ul className="mt-3 space-y-2 pt-3">
          {transaction.candidates.map((candidate) => (
            <li
              key={candidate.feeBillId}
              className="flex items-center justify-between gap-4 rounded-md bg-graysoft px-3 py-2"
            >
              <div className="min-w-0">
                <p className="break-keep break-words text-sm font-semibold text-ink">
                  {/* 떠난 부원은 이름이 오지 않는다 — 청구 탭(BillList)의 '부원 #번호'와 같은 번호로 구분한다. */}
                  {candidate.memberName ?? `탈퇴한 부원 #${candidate.userId}`} ·{' '}
                  <span className="inline-block max-w-full">{candidate.billingPeriod}</span>
                </p>
                <p className="mt-0.5 text-xs text-charcoal-3">
                  잔액 {formatWon(candidate.remaining)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => approve(candidate)}
                disabled={isPending}
                className="shrink-0 rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-paper transition-colors hover:bg-ink-deep disabled:opacity-50 max-md:min-h-11 max-md:px-4 max-md:text-sm"
              >
                승인
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 pt-3 text-xs text-charcoal-3">
          일치하는 청구가 없습니다
        </p>
      )}

      {isIgnoreOpen && (
        <IgnoreTransactionConfirm
          transaction={transaction}
          mutation={ignoreTransaction}
          onClose={() => setIgnoreOpen(false)}
        />
      )}

      {isManualMatchOpen && (
        <ManualMatchDialog
          clubId={clubId}
          txId={transaction.id}
          depositAmount={transaction.amount}
          counterparty={transaction.counterparty}
          onClose={() => setManualMatchOpen(false)}
        />
      )}
    </li>
  );
}

type IgnoreTransactionConfirmProps = {
  transaction: BankTransaction;
  mutation: ReturnType<typeof useIgnoreTransactionMutation>;
  onClose: () => void;
};

function IgnoreTransactionConfirm({
  transaction,
  mutation,
  onClose,
}: IgnoreTransactionConfirmProps) {
  useBackDismiss(true, onClose);
  const { addToast } = useToast();
  const descriptionId = useId();

  const confirmIgnore = () => {
    mutation.mutate(transaction.id, {
      onSuccess: () => {
        addToast('거래를 무시 처리했습니다.');
        onClose();
      },
      onError: (error) => {
        addToast(mutationErrorMessage(error, '무시 처리에 실패했습니다.'), { variant: 'error' });
        onClose();
      },
    });
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 px-4" role="presentation">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="거래 무시 확인"
        aria-describedby={descriptionId}
        className="w-full max-w-sm rounded-xl bg-paper p-5 shadow-3"
      >
        <h2 className="text-base font-bold text-ink">거래 무시</h2>
        <p id={descriptionId} className="mt-2 break-keep text-sm text-charcoal-2">
          <span className="font-medium text-ink">{formatWon(transaction.amount)}</span> 입금 거래를
          무시할까요? 무시한 거래는 검토 대기에서 사라지고 되돌릴 수 없습니다.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="flex-1 rounded-md border border-line py-2.5 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50 max-md:min-h-11"
          >
            취소
          </button>
          <button
            type="button"
            onClick={confirmIgnore}
            disabled={mutation.isPending}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-danger py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-danger-hover disabled:opacity-50 max-md:min-h-11"
          >
            {mutation.isPending && <ButtonSpinner />}무시
          </button>
        </div>
      </div>
    </div>
  );
}

type MatchedTransactionRowProps = {
  clubId: number;
  transaction: BankTransaction;
};

function MatchedTransactionRow({ clubId, transaction }: MatchedTransactionRowProps) {
  const unmatchTransaction = useUnmatchTransactionMutation(clubId);
  const { addToast } = useToast();
  const [isUnmatchOpen, setUnmatchOpen] = useState(false);
  useBackDismiss(isUnmatchOpen, () => setUnmatchOpen(false));

  const hasCounterparty = Boolean(transaction.counterparty);
  const isMismatch = hasNameMismatch(transaction.counterparty, transaction.matchedMemberName);

  return (
    <li
      className={cn(
        'flex items-center justify-between gap-4 rounded-xl border px-4 py-3 max-md:rounded-lg',
        isMismatch ? 'border-coral/40 bg-coral/5' : 'border-line max-md:border-transparent max-md:bg-card',
      )}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          {formatWon(transaction.amount)}
          {transaction.matchStatus === 'MANUAL_MATCHED' && (
            <span className="text-xs font-medium text-charcoal-3">수동</span>
          )}
          {transaction.matchStatus === 'AUTO_MATCHED' && (
            <span className="text-xs font-medium text-charcoal-3">자동</span>
          )}
        </p>
        <p className="mt-0.5 truncate text-xs text-charcoal-2 max-md:whitespace-normal max-md:break-keep max-md:[overflow-wrap:anywhere]">
          {hasCounterparty
            ? `입금자 ${transaction.counterparty} → 매칭 ${transaction.matchedMemberName ?? '—'}`
            : `매칭 ${transaction.matchedMemberName ?? '—'}`}
          {transaction.matchedBillingPeriod && ` · ${transaction.matchedBillingPeriod}`}
        </p>
        <p className="mt-0.5 text-xs text-charcoal-3">
          입금시각 {formatDateTimeKst(transaction.transactionAt)}
        </p>
        {isMismatch && (
          <span className="mt-1.5 inline-flex items-center rounded-full bg-coral/10 px-2 py-0.5 text-[11px] font-semibold text-coral-deep">
            입금자명 불일치 — 확인 필요
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => setUnmatchOpen(true)}
        disabled={unmatchTransaction.isPending}
        className="shrink-0 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/5 disabled:opacity-50 max-md:min-h-11"
      >
        매칭취소
      </button>

      {isUnmatchOpen && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-black/40 px-4"
          role="presentation"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="매칭 취소 확인"
            className="w-full max-w-sm rounded-xl bg-paper p-5 shadow-3"
          >
            <h2 className="text-base font-bold text-ink">매칭 취소</h2>
            <p className="mt-2 text-sm text-charcoal-2">
              <span className="font-medium text-ink">{formatWon(transaction.amount)}</span> 거래의
              매칭을 취소할까요? 연결된 납부 기록이 무효화되고 청구 잔액이 다시 계산됩니다.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setUnmatchOpen(false)}
                disabled={unmatchTransaction.isPending}
                className="flex-1 rounded-md border border-line py-2.5 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50 max-md:min-h-11"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() =>
                  unmatchTransaction.mutate(transaction.id, {
                    onSuccess: () => {
                      addToast('매칭을 취소했습니다.');
                      setUnmatchOpen(false);
                    },
                    onError: (error) => {
                      addToast(mutationErrorMessage(error, '매칭 취소에 실패했습니다.'), {
                        variant: 'error',
                      });
                      setUnmatchOpen(false);
                    },
                  })
                }
                disabled={unmatchTransaction.isPending}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-danger py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-danger-hover disabled:opacity-50 max-md:min-h-11"
              >
                {unmatchTransaction.isPending && <ButtonSpinner />}매칭 취소
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
