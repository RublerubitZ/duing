'use client';

import Link from 'next/link';

import { formatDateTimeKst } from '@duing/hooks/datetime';
import type { AdminRecruitmentListItem } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import {
  adminAutoCloseBadge,
  recruitmentPeriodLabel,
  recruitmentStatusChip,
} from '@/app/_lib/recruitmentDisplay';
import { toRoute } from '@/app/_lib/route';

import { applicationModeLabel } from '../_lib/recruitmentLabels';
import { OperatorsLastActiveCell, PendingApplicationsCell } from './AdminRecruitmentsTable';

type Props = { items: readonly AdminRecruitmentListItem[] };

/** 모바일(768px 미만) 모집 목록 — 표의 아홉 값을 카드 한 장에 모은다. 카드 전체가 상세로 가는 링크다. */
export function AdminRecruitmentList({ items }: Props) {
  // 표와 같은 이유로 한 번만 잡는다 — 카드마다 기준일이 갈리지 않게.
  const now = new Date();

  return (
    <ul className="space-y-3">
      {items.map((recruitment) => {
        const { label: statusLabel, badgeClass } = recruitmentStatusChip(recruitment);
        const autoCloseBadge = adminAutoCloseBadge(recruitment);
        return (
          <li key={recruitment.recruitmentId}>
            <Link
              href={toRoute(`/admin/recruitments/${recruitment.recruitmentId}`)}
              className="block rounded-lg bg-paper p-4 text-[13px] leading-5 text-charcoal-2 [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink forced-colors:border"
            >
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-keep text-[15px] font-semibold leading-snug text-ink-deep">
                  {recruitment.title}
                </span>{' '}
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold', badgeClass)}>
                  {statusLabel}
                </span>
              </span>{' '}
              <span className="mt-1 block break-keep">
                {recruitment.clubName} · {applicationModeLabel(recruitment.applicationMode, null)}
              </span>{' '}
              {autoCloseBadge?.tone === 'warm' && (
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded-full bg-warm/10 px-2 py-0.5 text-xs font-semibold text-warm-deep">
                    {autoCloseBadge.label}
                  </span>{' '}
                  {autoCloseBadge.detail && <span>{autoCloseBadge.detail}</span>}
                </span>
              )}
              {autoCloseBadge?.tone === 'neutral' && (
                <span className="mt-1 block">
                  {autoCloseBadge.label} · {autoCloseBadge.detail}
                </span>
              )}{' '}
              <span className="mt-2 flex flex-wrap gap-x-4">
                <span>
                  지원자{' '}
                  <b className="font-semibold text-ink-deep">
                    {/* 외부 폼 모집은 두잉에 지원 데이터가 없다 — 0 으로 적으면 "아무도 안 냈다"로 읽힌다. */}
                    {recruitment.applicantCount === null ? '—' : `${recruitment.applicantCount}명`}
                  </b>
                </span>{' '}
                <span>
                  미처리{' '}
                  <b className="font-semibold text-ink-deep">
                    <PendingApplicationsCell
                      pendingApplicationCount={recruitment.pendingApplicationCount}
                      oldestPendingSubmittedAt={recruitment.oldestPendingSubmittedAt}
                      now={now}
                    />
                  </b>
                </span>
              </span>{' '}
              <span className="block">
                기간 {recruitmentPeriodLabel(recruitment.startDate, recruitment.endDate)}
              </span>{' '}
              <span className="block break-keep">
                운영진 접속 <OperatorsLastActiveCell lastActiveAt={recruitment.operatorsLastActiveAt} now={now} />{' '}
                · 마지막 수정 <span className="whitespace-nowrap">{formatDateTimeKst(recruitment.updatedAt)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
