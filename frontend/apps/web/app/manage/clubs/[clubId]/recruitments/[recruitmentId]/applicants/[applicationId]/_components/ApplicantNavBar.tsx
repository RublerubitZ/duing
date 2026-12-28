'use client';

import Link from 'next/link';
import { cn } from '@/app/_lib/cn';
import type { ApplicationStatus } from '@duing/types';
import {
  APPLICATION_STATUS_BADGE_CLASS,
  APPLICATION_STATUS_LABEL,
} from '../../../../../../../../_constants/application-status';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ArrowLeft } from '@/components/duing/Icon';
import { useApplicantNavigation, type ApplicantNavigationTarget } from './useApplicantNavigation';

type Props = ApplicantNavigationTarget & {
  currentStatus: ApplicationStatus;
};

export function ApplicantNavBar({ currentStatus, ...target }: Props) {
  const { listRoute, hasPrevious, hasNext, goToPrevious, goToNext } = useApplicantNavigation(target);

  return (
    // flex-wrap: 320px 에서 상태 pill 이 다음 줄로 내려가 찌그러지지 않게 한다.
    <nav aria-label="지원자 탐색" className="card flex flex-wrap items-center gap-2 p-3">
      <Link
        href={listRoute}
        className="inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-sm text-charcoal-2 hover:underline max-md:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {/* 화살표는 장식 — 접근 이름에 섞이지 않게 aria-hidden 아이콘으로 둔다. */}
        <ArrowLeft size={14} aria-hidden="true" />
        목록
      </Link>
      <button
        type="button"
        disabled={!hasPrevious}
        onClick={goToPrevious}
        className={cn(NAV_BUTTON_CLASS, 'ml-3 max-md:ml-0')}
      >
        <ChevronLeft size={14} aria-hidden="true" />
        이전
      </button>
      <button
        type="button"
        disabled={!hasNext}
        onClick={goToNext}
        className={NAV_BUTTON_CLASS}
      >
        다음
        <ChevronRight size={14} aria-hidden="true" />
      </button>
      <span
        className={cn(
          APPLICATION_STATUS_BADGE_CLASS[currentStatus],
          'ml-auto shrink-0 px-2 py-0.5 text-[11px]',
        )}
      >
        {APPLICATION_STATUS_LABEL[currentStatus]}
      </span>
    </nav>
  );
}

/**
 * 이전/다음 공통 외형 — 첫/마지막 지원자에서는 네이티브 disabled 로 남긴다.
 * 비활성 컨트롤은 1.4.3 대비 예외지만 opacity-40 은 너무 흐려 50 으로 완화했다.
 */
const NAV_BUTTON_CLASS =
  'inline-flex min-h-11 items-center gap-1 rounded-sm border border-line px-3 text-sm text-charcoal-2 hover:border-sage disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';
