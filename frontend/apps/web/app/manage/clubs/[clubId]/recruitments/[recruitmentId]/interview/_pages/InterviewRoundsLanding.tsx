'use client';

import { useId, useRef } from 'react';
import Link from 'next/link';
import { ApiError } from '@duing/api';
import type { InterviewRoundSummary } from '@duing/types';
import {
  formatDateTimeKst,
  useInterviewRoundsQuery,
  useInterviewRoundCandidatesQuery,
} from '@duing/hooks';
import { toRoute } from '../../../../../../../_lib/route';
import { RetryButton } from '@/app/_components/RetryButton';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import { ROUND_STATUS_BADGE_CLASS, ROUND_STATUS_LABEL } from '@/components/interview/interviewRoundStatusLabels';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Spinner } from '@/components/loading/Spinner';
import { ArrowLeft } from '@/components/duing/Icon';

type Props = {
  clubId: number;
  recruitmentId: number;
};

type RoundCardProps = {
  round: InterviewRoundSummary;
  clubId: number;
  recruitmentId: number;
};

function RoundCard({ round, clubId, recruitmentId }: RoundCardProps) {
  const isDraft = round.status === 'DRAFT';

  return (
    <div className="rounded-xl bg-white px-5 py-4 forced-colors:border">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                ROUND_STATUS_BADGE_CLASS[round.status],
              )}
            >
              {ROUND_STATUS_LABEL[round.status]}
            </span>
          </div>
          <p className="text-sm font-semibold text-ink-deep">{round.title}</p>
          <p className="text-xs text-charcoal-3">
            응답 {round.respondedMemberCount} / {round.totalMemberCount}명
          </p>
          {round.availabilityDeadline && (
            <p className="text-xs text-charcoal-3">
              마감: {formatDateTimeKst(round.availabilityDeadline)}
            </p>
          )}
        </div>

        {isDraft ? (
          <Link
            href={toRoute(
              `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`,
            )}
            className="btn btn-primary btn-sm min-h-11 shrink-0"
          >
            {/* 인원 0 초안은 이어 쓸 수 없다 — 같은 마법사가 폐기를 안내한다 */}
            {round.totalMemberCount === 0 ? '정리하기' : '이어서 작성'}
          </Link>
        ) : (
          <Link
            href={toRoute(
              `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/${round.roundId}`,
            )}
            className="btn btn-secondary btn-sm min-h-11 shrink-0"
          >
            현황 보기
          </Link>
        )}
      </div>
    </div>
  );
}

/** 모바일(768px 미만) 라운드 카드 — 카드 전체가 현황으로 가는 링크다. 작성 중인 라운드만 할 일을 버튼으로 둔다. */
function MobileRoundCard({ round, clubId, recruitmentId }: RoundCardProps) {
  const roundsPath = `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds` as const;
  const { respondedMemberCount, totalMemberCount } = round;
  const respondedPercent = totalMemberCount === 0 ? 0 : (respondedMemberCount / totalMemberCount) * 100;

  const content = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-keep text-[15px] font-semibold text-ink-deep [overflow-wrap:anywhere]">
          {round.title}
        </span>{' '}
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium',
            ROUND_STATUS_BADGE_CLASS[round.status],
          )}
        >
          {ROUND_STATUS_LABEL[round.status]}
        </span>
      </span>{' '}
      <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[13px] text-charcoal-2">
        <span>
          응답 {respondedMemberCount} / {totalMemberCount}명
        </span>{' '}
        <span className="text-charcoal-3">
          {round.availabilityDeadline ? `마감 ${formatDateTimeKst(round.availabilityDeadline)}` : '마감 미정'}
        </span>
      </span>
      <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-graysoft">
        <span className="block h-full rounded-full bg-sage" style={{ width: `${respondedPercent}%` }} />
      </span>
    </>
  );

  if (round.status === 'DRAFT') {
    return (
      <div className="card p-4">
        {content}
        <Link href={toRoute(`${roundsPath}/new`)} className="btn btn-primary btn-sm mt-3 min-h-11 w-full">
          {totalMemberCount === 0 ? '정리하기' : '이어서 작성'}
        </Link>
      </div>
    );
  }
  return (
    <Link
      href={toRoute(`${roundsPath}/${round.roundId}`)}
      className="card tap-card block p-4 outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      {content}
    </Link>
  );
}

// ── 대기열 섹션 ─────────────────────────────────────────────────────────────

type CandidateQueueSectionProps = {
  clubId: number;
  recruitmentId: number;
};

/** 대기열 섹션 — includeUndecided=false (§10.3 기본값). 상시 노출. */
function CandidateQueueSection({ clubId, recruitmentId }: CandidateQueueSectionProps) {
  const isBelowMd = useIsBelowMd();
  // §10.3: 대기열 진입 기본값 false — 미결정 지원자 제외
  const candidatesQuery = useInterviewRoundCandidatesQuery(recruitmentId, false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const loadFailure = useLoadFailure(withoutStaleData(candidatesQuery), headingRef);

  if (!loadFailure.isShown && candidatesQuery.isPending) {
    return (
      <div className="rounded-xl bg-white px-5 py-4 forced-colors:border max-md:rounded-lg max-md:p-4">
        <div role="status" aria-label="대기열 불러오는 중" className="delayed-show">
          <Spinner size={16} className="text-charcoal-3" />
        </div>
      </div>
    );
  }

  if (loadFailure.isShown) {
    return (
      <div className="rounded-xl bg-white px-5 py-4 forced-colors:border max-md:rounded-lg max-md:p-4">
        <p id={loadFailureId} className="text-sm text-coral-deep">대기열을 불러오지 못했습니다.</p>
        <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
      </div>
    );
  }

  const candidates = candidatesQuery.data ?? [];
  const previewCandidates = candidates.slice(0, 5);
  // 모바일은 이름만 잇는다 — 이름이 같은 지원자가 있을 때만 학번으로 가른다.
  const isNameShared = (userName: string) =>
    candidates.filter((candidate) => candidate.userName === userName).length > 1;

  return (
    <div className="rounded-xl bg-white px-5 py-4 forced-colors:border max-md:rounded-lg max-md:p-4">
      <div className="mb-3 flex items-center justify-between gap-2 max-md:mb-1.5">
        <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-charcoal outline-none max-md:text-[15px]">
          면접 대기열
          {candidates.length > 0 && (
            <span className="ml-2 rounded-full bg-sage-mist px-2 py-0.5 text-xs font-semibold text-ink">
              {candidates.length}명
            </span>
          )}
        </h2>
        {/* 모바일에서 새 라운드를 만드는 버튼은 콘솔 헤더에 하나만 둔다. */}
        {!isBelowMd && (
          <Link
            href={toRoute(
              `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`,
            )}
            className="rounded-md border border-line px-2 py-1 text-xs font-medium text-charcoal hover:bg-cream"
          >
            라운드 생성
          </Link>
        )}
      </div>

      {candidates.length === 0 ? (
        <p className="text-sm text-charcoal-3">대기 중인 지원자가 없습니다</p>
      ) : isBelowMd ? (
        <p className="break-keep text-[13px] leading-relaxed text-charcoal-2 [overflow-wrap:anywhere]">
          {previewCandidates
            .map(({ userName, studentId }) => (isNameShared(userName) ? `${userName}(${studentId})` : userName))
            .join(', ')}
          {candidates.length > 5 && ` 외 ${candidates.length - 5}명`}
        </p>
      ) : (
        <div className="space-y-1">
          {previewCandidates.map((candidate) => (
            <div
              key={candidate.applicationId}
              className="flex items-center gap-2 rounded-md bg-cream px-3 py-1.5 text-sm"
            >
              <span className="font-medium text-charcoal">{candidate.userName}</span>
              <span className="text-xs text-charcoal-3">{candidate.studentId}</span>
            </div>
          ))}
          {candidates.length > 5 && (
            <p className="pt-1 text-xs text-charcoal-3">외 {candidates.length - 5}명…</p>
          )}
        </div>
      )}
    </div>
  );
}

/** 면접 관리 랜딩 — 라운드 목록 기반. */
export function InterviewRoundsLanding({ clubId, recruitmentId }: Props) {
  const roundsQuery = useInterviewRoundsQuery(recruitmentId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const loadFailure = useLoadFailure(withoutStaleData(roundsQuery), headingRef);
  const isBelowMd = useIsBelowMd();

  if (!loadFailure.isShown && roundsQuery.isPending) {
    return <LoadingGate label="면접 라운드 불러오는 중" />;
  }

  if (loadFailure.isShown) {
    return (
      <div className="p-6">
        <p id={loadFailureId} className="text-sm text-coral-deep">
          {loadFailure.error instanceof ApiError ? loadFailure.error.message : '면접 라운드 목록을 불러오지 못했습니다.'}
        </p>
        <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
      </div>
    );
  }

  const rounds = roundsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-3xl px-6 py-10 max-md:px-4 max-md:py-4">
      {/* 헤더 — 모바일에서는 콘솔 헤더가 제목과 새 라운드 버튼을 맡는다 */}
      <div className="mb-6 flex flex-col gap-1 max-md:mb-0">
        <Link
          href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}`)}
          className="inline-flex items-center gap-1 text-sm text-charcoal-3 hover:text-charcoal max-md:hidden"
        >
          <ArrowLeft size={14} aria-hidden />
          모집 상세로 돌아가기
        </Link>
        <div className="flex items-center justify-between gap-2">
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-ink-deep outline-none max-md:sr-only">면접 관리</h1>
          {!isBelowMd && (
            <Link
              href={toRoute(
                `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`,
              )}
              className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-ink-deep"
            >
              새 면접 라운드 만들기
            </Link>
          )}
        </div>
      </div>

      {/* 대기열 섹션 — 상시 노출 */}
      <div className="mb-6 max-md:mb-3">
        <CandidateQueueSection clubId={clubId} recruitmentId={recruitmentId} />
      </div>

      {/* 목록 / 빈 상태 */}
      {rounds.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-xl bg-paper px-6 py-12 text-center forced-colors:border max-md:rounded-lg">
          <p className="text-sm text-charcoal-3">아직 면접 라운드가 없습니다</p>
          {!isBelowMd && (
            <Link
              href={toRoute(
                `/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/new`,
              )}
              className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep"
            >
              새 면접 라운드 만들기
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {rounds.map((round) => {
            const Card = isBelowMd ? MobileRoundCard : RoundCard;
            return (
              <Card
                key={round.roundId}
                round={round}
                clubId={clubId}
                recruitmentId={recruitmentId}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
