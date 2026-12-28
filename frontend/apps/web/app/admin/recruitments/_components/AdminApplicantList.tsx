'use client';

import { formatDateTimeKst } from '@duing/hooks/datetime';
import type { AdminApplicant } from '@duing/types';

import { APPLICATION_STATUS_LABEL } from '@/app/_constants/application-status';
import { cn } from '@/app/_lib/cn';

import { APPLICATION_STATUS_BADGE_CLASS, collegeMajorLabel } from '../_lib/recruitmentLabels';

type Props = {
  items: readonly AdminApplicant[];
  onOpenApplication: (applicationId: number) => void;
};

/** 모바일(768px 미만) 지원자 목록 — 줄 전체가 지원서를 여는 버튼이다. 표처럼 조회만 한다. */
export function AdminApplicantList({ items, onOpenApplication }: Props) {
  return (
    <ul className="divide-y divide-line">
      {items.map((applicant) => (
        <li key={applicant.applicationId}>
          <button
            type="button"
            onClick={() => onOpenApplication(applicant.applicationId)}
            className="block w-full px-4 py-3 text-left text-[13px] leading-5 text-charcoal-2 [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-[15px] font-semibold leading-snug text-ink-deep">
                {applicant.userName}
              </span>{' '}
              <span
                className={cn(
                  'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
                  APPLICATION_STATUS_BADGE_CLASS[applicant.status],
                )}
              >
                {APPLICATION_STATUS_LABEL[applicant.status]}
              </span>
            </span>{' '}
            <span className="mt-1 block break-keep">
              {applicant.studentId} · {collegeMajorLabel(applicant.college, applicant.major)}
            </span>{' '}
            <span className="block">지원일 {formatDateTimeKst(applicant.submittedAt)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
