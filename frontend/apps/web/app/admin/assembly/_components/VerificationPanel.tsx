'use client';

import { useState } from 'react';
import { formatDateTimeKst, useAdminAssemblyVerificationsQuery } from '@duing/hooks';
import type { AdminAssemblyVerification, AdminAssemblyVerificationStatus } from '@duing/types';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { ErrorState } from '@/app/admin/_components/ErrorState';
import { RIDE_DIRECTION_LABELS, TRANSPORT_LABELS } from '@/app/assembly/_lib/assemblyView';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Pagination } from '@/components/Pagination';
import { Badge, PanelCard, StatusFilter, type BadgeTone } from './assemblyUi';
import { VerificationReviewDialog } from './VerificationReviewDialog';

const PAGE_SIZE = 50;

const STATUS_OPTIONS = [
  { value: 'PENDING', label: '대기' },
  { value: 'APPROVED', label: '승인' },
  { value: 'REJECTED', label: '거절' },
  { value: 'ALL', label: '전체' },
] as const satisfies readonly { value: AdminAssemblyVerificationStatus | 'ALL'; label: string }[];

const STATUS_BADGE: Record<AdminAssemblyVerificationStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: '대기', tone: 'waiting' },
  APPROVED: { label: '승인', tone: 'positive' },
  REJECTED: { label: '거절', tone: 'warning' },
};

export function VerificationPanel() {
  const { addToast } = useToast();
  const [status, setStatus] = useState<AdminAssemblyVerificationStatus | 'ALL'>('PENDING');
  const [page, setPage] = useState(0);
  // 처리한 신청은 목록 재조회를 기다리지 않고 바로 뺀다 — 연달아 처리할 때 같은 사람이 다시 나오지 않게.
  const [processedIds, setProcessedIds] = useState<ReadonlySet<number>>(new Set());
  // 닫히는 애니메이션 동안 내용이 비지 않게 열림과 대상을 따로 둔다.
  const [review, setReview] = useState<{ target: AdminAssemblyVerification; open: boolean } | null>(
    null,
  );

  const listQuery = useAdminAssemblyVerificationsQuery({
    status: status === 'ALL' ? undefined : status,
    page,
    size: PAGE_SIZE,
  });
  const verificationPage = listQuery.data;
  const totalPages = verificationPage?.totalPages ?? 0;
  // 대기 목록을 처리해 페이지 수가 줄면 마지막 페이지로 되돌아온다.
  if (verificationPage && page > 0 && page >= totalPages) setPage(Math.max(0, totalPages - 1));

  const verifications = (verificationPage?.content ?? []).filter(
    (verification) => verification.status !== 'PENDING' || !processedIds.has(verification.id),
  );

  const closeReview = () => setReview((previous) => previous && { ...previous, open: false });

  /** 목록에서 지금 신청 다음의 대기 신청으로 넘어간다. 지금 신청이 목록에서 이미 빠졌으면 처음부터 찾는다. */
  const goNext = () => {
    if (!review) return;
    const currentIndex = verifications.findIndex(({ id }) => id === review.target.id);
    const next = verifications
      .slice(currentIndex + 1)
      .find(
        (verification) => verification.status === 'PENDING' && verification.id !== review.target.id,
      );
    if (next) {
      setReview({ target: next, open: true });
      return;
    }
    closeReview();
    addToast('목록에 있는 대기 신청을 모두 확인했어요.');
  };

  return (
    <PanelCard
      title="재학생 인증"
      description="20초마다 새 신청을 확인합니다. 승인하거나 거절하면 사진은 바로 삭제됩니다."
    >
      <StatusFilter
        label="인증 상태"
        options={STATUS_OPTIONS}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
      />

      <div data-pagination-anchor="" className="mt-5 scroll-mt-16 md:scroll-mt-6">
        {verificationPage && listQuery.isError && (
          <ErrorState
            variant="inline"
            message="새 신청을 확인하지 못했어요."
            onRetry={() => void listQuery.refetch()}
          />
        )}
        {verificationPage ? (
          <>
            <p role="status" className="text-[13px] font-semibold tabular-nums text-charcoal-2">
              {STATUS_OPTIONS.find((option) => option.value === status)?.label}{' '}
              {verificationPage.totalElements.toLocaleString('ko-KR')}건
            </p>
            {verifications.length === 0 && (
              <p className="py-10 text-center text-[13px] text-charcoal-3">신청 없음</p>
            )}
            <ul className="divide-y divide-line">
              {verifications.map((verification) => (
                <li
                  key={verification.id}
                  className="flex items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-deep">
                      {verification.name}
                      <span className="font-normal tabular-nums text-charcoal-2">
                        {verification.studentId}
                      </span>
                      <Badge tone={STATUS_BADGE[verification.status].tone}>
                        {STATUS_BADGE[verification.status].label}
                      </Badge>
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-charcoal-3">
                      {RIDE_DIRECTION_LABELS[verification.direction]} ·{' '}
                      {TRANSPORT_LABELS[verification.transport]} ·{' '}
                      {formatDateTimeKst(verification.createdAt)} 신청
                      {verification.reviewedAt &&
                        ` · ${formatDateTimeKst(verification.reviewedAt)} ${verification.reviewedByName ?? '알 수 없음'} 처리`}
                    </p>
                    {verification.rejectReason && (
                      <p className="mt-1 text-[13px] text-charcoal-2">
                        사유: {verification.rejectReason}
                      </p>
                    )}
                  </div>
                  {verification.status === 'PENDING' && (
                    <button
                      type="button"
                      aria-label={`${verification.name} 사진 확인`}
                      onClick={() => setReview({ target: verification, open: true })}
                      className="btn btn-primary shrink-0"
                    >
                      사진 확인
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </>
        ) : listQuery.isError ? (
          <ErrorState
            message="신청 목록을 불러오지 못했어요."
            onRetry={() => void listQuery.refetch()}
          />
        ) : (
          <LoadingGate className="min-h-0 py-16" label="인증 신청 불러오는 중" />
        )}
      </div>

      {review && (
        <VerificationReviewDialog
          target={review.target}
          open={review.open}
          onClose={closeReview}
          onNext={goNext}
          onProcessed={(verificationId) => {
            setProcessedIds((previous) => new Set(previous).add(verificationId));
            goNext();
          }}
        />
      )}
    </PanelCard>
  );
}
