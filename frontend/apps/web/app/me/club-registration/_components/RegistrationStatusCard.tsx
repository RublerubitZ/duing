import { formatDateKst, formatDateTimeKst } from '@duing/hooks';
import { cn } from '@/app/_lib/cn';
import { Check } from '@/components/duing/Icon';
import type { ReactNode } from 'react';
import type { ClubStatus, MyClubRegistrationSummary } from '@duing/types';

type Props = {
  summary: MyClubRegistrationSummary;
  /** 현황 화면이 붙이는 제출 내용·동작 버튼 자리. */
  children?: ReactNode;
};

/** message 가 null 이면 안내 문장을 두지 않는다 — 심사 중은 심사 단계(ReviewSteps), 반려는 배지와 '총동연 메모' 상자가 같은 내용을 보여 준다. */
type StatusPresentation = { label: string; badgeClass: string; message: string | null };

// 콘솔 상태 배지 규약(DESIGN.md) — 대기 warm, 경고 coral, 긍정 sage, 종료 중립.
const STATUS_PRESENTATION: Record<ClubStatus, StatusPresentation> = {
  PENDING_APPROVAL: {
    label: '심사 중',
    badgeClass: 'bg-warm/10 text-warm-deep',
    message: null,
  },
  REJECTED: {
    label: '반려',
    badgeClass: 'bg-coral/10 text-coral-deep',
    // 시안: 배지·이름·'총동연 메모' 상자만 — 반려 사실은 배지 '반려'가 글로 준다.
    message: null,
  },
  ACTIVE: {
    label: '승인',
    badgeClass: 'bg-sage/10 text-sage-deep',
    message: '승인되어 동아리가 공개됐어요. 운영진 콘솔에서 동아리를 꾸며 보세요.',
  },
  INACTIVE: {
    label: '운영 중단',
    badgeClass: 'bg-paper text-charcoal-2 ring-1 ring-inset ring-line',
    message: '승인됨 · 지금은 운영 중단 상태예요. 다시 운영하려면 총동연에 문의해 주세요.',
  },
};

const STEP_MARK_CLASS = 'grid size-6 shrink-0 place-items-center rounded-full';

/** 심사 중 현황의 세로 단계(시안 공통 보드) — 제출함 → 총동연 검토 중(지금) → 승인 · 회장 등록. */
function ReviewSteps({ submittedAt }: { submittedAt: string }) {
  return (
    <ol aria-label="심사 단계" className="flex flex-col gap-3.5">
      <li className="flex gap-3">
        <span aria-hidden="true" className={cn(STEP_MARK_CLASS, 'bg-ink text-paper')}>
          <Check size={13} strokeWidth={3} />
        </span>
        <div>
          <p className="text-sm font-semibold text-ink-deep">
            신청서 제출<span className="sr-only"> (완료)</span>
          </p>
          <p className="text-xs tabular-nums text-charcoal-3">{formatDateTimeKst(submittedAt)}</p>
        </div>
      </li>
      <li aria-current="step" className="flex gap-3">
        <span aria-hidden="true" className={cn(STEP_MARK_CLASS, 'border-2 border-ink bg-sage/10')} />
        <div>
          <p className="text-sm font-semibold text-ink-deep">총동연 검토 중</p>
          <p className="break-keep text-xs text-charcoal-3">결과가 나오면 알림으로 알려 드려요</p>
        </div>
      </li>
      <li className="flex gap-3">
        <span aria-hidden="true" className={cn(STEP_MARK_CLASS, 'border-[1.5px] border-field')} />
        <p className="pt-0.5 text-sm text-charcoal-2">승인 · 회장 등록</p>
      </li>
    </ol>
  );
}

export function RegistrationStatusCard({ summary, children }: Props) {
  // 백엔드가 먼저 배포한 새 상태가 와도 화면이 깨지지 않게 심사 중으로 본다.
  const presentation = STATUS_PRESENTATION[summary.status] ?? STATUS_PRESENTATION.PENDING_APPROVAL;
  // 단계 표시도 같은 폴백을 따른다 — 모르는 상태는 심사 중으로 그린다.
  const isUnderReview = presentation === STATUS_PRESENTATION.PENDING_APPROVAL;
  return (
    <section
      aria-labelledby="club-registration-status-heading"
      className="flex flex-col gap-4 rounded-lg bg-paper p-5 forced-colors:border md:p-7"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="club-registration-status-heading" className="text-lg font-bold text-ink-deep">
          {summary.clubName}
        </h2>
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', presentation.badgeClass)}>
          {presentation.label}
        </span>
      </div>
      {presentation.message !== null && <p className="break-keep text-sm text-charcoal-2">{presentation.message}</p>}
      {isUnderReview && <ReviewSteps submittedAt={summary.submittedAt} />}
      <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-y-1.5 text-sm">
        <dt className="text-charcoal-3">구분</dt>
        <dd className="text-charcoal">{summary.centralClub ? '중앙동아리' : '단과대 동아리'}</dd>
        {/* 심사 중에는 신청 일시를 첫 단계가 보여 준다. */}
        {!isUnderReview && (
          <>
            <dt className="text-charcoal-3">신청일</dt>
            <dd className="tabular-nums text-charcoal">{formatDateKst(summary.submittedAt)}</dd>
          </>
        )}
        {summary.reviewedAt !== null && (
          <>
            <dt className="text-charcoal-3">처리일</dt>
            <dd className="tabular-nums text-charcoal">{formatDateKst(summary.reviewedAt)}</dd>
          </>
        )}
      </dl>
      {summary.status === 'REJECTED' && summary.rejectionReason && (
        <div className="rounded-md border border-coral/50 bg-coral/10 px-4 py-3">
          <p className="text-[13px] font-semibold text-coral-deep">총동연 메모</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-charcoal">{summary.rejectionReason}</p>
        </div>
      )}
      {children}
    </section>
  );
}
