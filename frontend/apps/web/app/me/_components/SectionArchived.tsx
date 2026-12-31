import { useRef } from 'react';
import Link from 'next/link';

import { formatDateKst } from '@duing/hooks/datetime';
import type { ApplicationSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import {
  APPLICATION_CLOSED_WITHOUT_RESULT_LABEL,
  APPLICATION_ENDED_BY_CLUB_DEACTIVATION_LABEL,
  APPLICATION_STATUS_APPLICANT_LABEL,
  isEndedByClubDeactivation,
  isTerminalApplicationStatus,
} from '@/app/_constants/application-status';
import type { TerminalApplicationStatus } from '@/app/_constants/application-status';
import { ArrowRight } from '@/components/duing/Icon';
import { ClubLogo } from '@/app/_components/ClubLogo';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

import { SectionHeader } from './SectionHeader';

type PillMeta = { label: string; className: string };

const PILL: Record<TerminalApplicationStatus, PillMeta> = {
  ACCEPTED: {
    label: APPLICATION_STATUS_APPLICANT_LABEL.ACCEPTED,
    className: 'bg-sage-mist text-ink-deep border-sage-mist',
  },
  REJECTED: {
    label: APPLICATION_STATUS_APPLICANT_LABEL.REJECTED,
    className: 'bg-paper text-charcoal-3 border-line',
  },
};

// 결과 없이 종료된 지원 — 합격/불합격 어느 쪽도 아니라 별도 표기를 쓴다. 여기서 걸러내면
// 진행 중에서도 빠진 항목이 어디에도 안 보이므로(카운트만 남는 유령 항목) 반드시 렌더한다.
const CLOSED_WITHOUT_RESULT_PILL: PillMeta = {
  label: APPLICATION_CLOSED_WITHOUT_RESULT_LABEL,
  className: 'bg-graysoft text-charcoal-2 border-line',
};

// 운영 중단 정리로 끝난 불합격 — 합불이 아니라 결과 없이 끝났으므로 결과 미발표 알약과 같은 색.
const ENDED_BY_CLUB_DEACTIVATION_PILL: PillMeta = {
  label: APPLICATION_ENDED_BY_CLUB_DEACTIVATION_LABEL,
  className: CLOSED_WITHOUT_RESULT_PILL.className,
};

const pillOf = (application: ApplicationSummary): PillMeta =>
  isEndedByClubDeactivation(application.status, application.endedByClubDeactivation)
    ? ENDED_BY_CLUB_DEACTIVATION_PILL
    : isTerminalApplicationStatus(application.status)
      ? PILL[application.status]
      : CLOSED_WITHOUT_RESULT_PILL;

type Props = {
  applications: ApplicationSummary[];
  /** 조회 중 — 빈 상태 대신 스켈레톤(정적 HTML·조회 전에 거짓 "없어요"를 그리지 않는다, #1500). */
  isPending?: boolean;
  /** 첫 조회가 실패해 받은 목록이 없을 때만 넘긴다(실패 뒤 다시 받는 중에도) — 있으면 빈 안내 대신 실패 안내와 다시 시도(#1579). */
  onRetry?: () => void;
  /** 실패 뒤 다시 받는 중 — 실패 안내를 그대로 두고 다시 시도 버튼만 잠근다(누른 버튼의 포커스가 남게, #1756). onRetry 와 함께 넘긴다. */
  isRetrying?: boolean;
};

export function SectionArchived({ applications, isPending = false, onRetry, isRetrying = false }: Props) {
  // 다시 시도가 성공하면 누른 버튼이 실패 안내와 함께 사라진다 — 포커스를 이 섹션 제목으로 옮긴다(#1776).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRetry = useRetrySuccessFocus(headingRef, !isPending && onRetry !== undefined, isRetrying);

  return (
    <section
      data-section="archived"
      id="sec-archived"
      className="pt-6 pb-6 md:pt-8 scroll-mt-[60px]"
    >
      <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10">
        <SectionHeader
          headingRef={headingRef}
          title={isPending || onRetry ? '지난 지원' : `지난 지원 · ${applications.length}`}
          hint="결과가 나왔거나 모집이 종료된 지원 내역입니다."
        />

        {isPending ? (
          <ListRowsSkeleton rows={2} rowClassName="h-[88px] rounded-lg" label="지난 지원 불러오는 중" />
        ) : onRetry ? (
          <ListLoadError
            message="지난 지원을 불러오지 못했어요."
            onRetry={() => {
              markRetry();
              onRetry();
            }}
            isRetrying={isRetrying}
          />
        ) : applications.length === 0 ? (
          <div className="bg-paper forced-colors:border rounded-lg px-8 py-12 text-center text-charcoal-3 text-sm">
            지난 지원 내역이 없어요.{' '}
            <Link href="/clubs" className="text-ink font-semibold hover:underline">
              동아리 탐색하러 가기
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {applications.map((app) => {
              const pill = pillOf(app);

              return (
                <Link
                  key={app.id}
                  href={`/me/applications/${app.id}`}
                  aria-label={`${app.clubName} 지원 상세`}
                  className={cn(
                    'bg-paper forced-colors:border rounded-[18px] px-5 py-5',
                    'flex items-center gap-4',
                    'transition-[transform,box-shadow] duration-150',
                    'hover:-translate-y-0.5 hover:shadow-2',
                  )}
                >
                  <div
                    className="w-14 h-14 rounded-[14px] grid place-items-center text-[26px] shrink-0 bg-sage-mist text-ink-deep relative overflow-hidden"
                  >
                    <ClubLogo logoUrl={app.logoUrl} alt={app.clubName}>
                      <span aria-hidden className="font-bold">{(app.clubName || '?').trim().charAt(0)}</span>
                    </ClubLogo>
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* 줄바꿈은 제목·이름에만 건다 — 정보 열 전체에 걸면 좁은 폭에서 날짜가 숫자 중간에서 끊긴다. */}
                    <div className="text-[11.5px] font-semibold text-charcoal-3 mb-0.5 break-words">
                      {app.recruitmentTitle}
                    </div>
                    <h3 className="text-[16px] font-bold text-ink-deep break-words">{app.clubName}</h3>
                    <div className="text-[12px] text-charcoal-3 tabular-nums mt-1">
                      {formatDateKst(app.submittedAt)}
                    </div>
                  </div>

                  <span className={cn('pill text-[11px] border', pill.className)}>
                    {pill.label}
                  </span>

                  <ArrowRight size={14} />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
