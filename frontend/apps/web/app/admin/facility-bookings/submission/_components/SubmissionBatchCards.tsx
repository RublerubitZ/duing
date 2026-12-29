import Link from 'next/link';
import { Ellipsis } from 'lucide-react';
import { formatDateKst } from '@duing/hooks';
import type { SubmissionBatchSummary } from '@duing/types';
import { StatusPill } from '@/app/_components/StatusPill';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import {
  BATCH_STATUS_META,
  batchAgeDays,
  batchFacilityLabel,
  batchTitle,
  deriveBatchStatus,
} from '../_lib/submissionBatches';

type Props = {
  batches: SubmissionBatchSummary[];
  onManage: (batch: SubmissionBatchSummary) => void;
  onComplete: (batch: SubmissionBatchSummary) => void;
};

/** 모바일(768px 미만) 제출 목록 — 카드에는 다음에 할 일만 두고, 상세·CSV·취소는 ⋯ 시트에 있다. */
export function SubmissionBatchCards({ batches, onManage, onComplete }: Props) {
  const now = new Date();
  return (
    <ul className="mt-3 grid gap-2.5">
      {batches.map((batch) => (
        <SubmissionBatchCard key={batch.batchId} batch={batch} now={now} onManage={onManage} onComplete={onComplete} />
      ))}
    </ul>
  );
}

function SubmissionBatchCard({
  batch,
  now,
  onManage,
  onComplete,
}: Omit<Props, 'batches'> & { batch: SubmissionBatchSummary; now: Date }) {
  const status = deriveBatchStatus(batch);
  const statusMeta = BATCH_STATUS_META[status];
  const title = batchTitle(batch);
  const ageDays = status === 'REVIEWING' ? batchAgeDays(batch.submittedAt, now) : null;
  const contents = [...(batch.clubNames ?? []), batchFacilityLabel(batch), `${batch.bookingCount}건`];
  const actionClass = 'btn btn-sm min-h-11 flex-auto whitespace-nowrap px-2';

  return (
    <li className="min-w-0 rounded-lg bg-paper p-4 text-[13px] text-charcoal-2 forced-colors:border">
      <div className="flex items-start justify-between gap-2">
        {/* 메모(500자까지)가 제목이다 — 두 줄까지만 보인다. */}
        <p className="line-clamp-2 min-w-0 break-keep text-[15px] font-bold text-ink-deep [overflow-wrap:anywhere]">{title}</p>
        <StatusPill label={statusMeta.label} className={`shrink-0 !px-2 !py-0.5 ${statusMeta.badgeClass}`} />
      </div>
      <p className="mt-1 break-words tabular-nums text-charcoal-3">
        {title !== batch.submissionNo && `${batch.submissionNo} · `}
        {batch.submittedByName ?? '-'}
      </p>
      <p className="mt-1 break-keep [overflow-wrap:anywhere]">{contents.join(' · ')}</p>
      <p className="mt-1 tabular-nums">
        생성일 {formatDateKst(batch.submittedAt)}
        {ageDays !== null && ageDays >= 1 && (
          <>
            {' · '}
            <span className={cn(ageDays >= 3 && 'font-bold text-warm-deep')}>생성 {ageDays}일 경과</span>
          </>
        )}
        {status === 'COMPLETED' && batch.completedAt !== null && ` · 완료 ${formatDateKst(batch.completedAt)}`}
        {status === 'CANCELLED' && batch.cancelledAt !== null && ` · 취소 ${formatDateKst(batch.cancelledAt)}`}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          aria-label={`${batch.submissionNo} 관리`}
          aria-haspopup="dialog"
          onClick={() => onManage(batch)}
          className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
        >
          <Ellipsis size={20} aria-hidden />
        </button>
        {status === 'REVIEWING' ? (
          <>
            <Link
              href={toRoute(`/admin/facility-bookings/submission/${batch.batchId}/transcribe`)}
              aria-label={`${batch.submissionNo} 제출 정보 보기`}
              className={`${actionClass} btn-secondary`}
            >
              제출 정보 보기
            </Link>
            <button
              type="button"
              aria-label={`${batch.submissionNo} 완료 처리`}
              onClick={() => onComplete(batch)}
              className={`${actionClass} btn-primary bg-ink-deep hover:bg-ink`}
            >
              완료 처리
            </button>
          </>
        ) : (
          <Link
            href={toRoute(`/admin/facility-bookings/submission/${batch.batchId}`)}
            aria-label={`${batch.submissionNo} 상세`}
            className={`${actionClass} btn-secondary`}
          >
            상세
          </Link>
        )}
      </div>
    </li>
  );
}
