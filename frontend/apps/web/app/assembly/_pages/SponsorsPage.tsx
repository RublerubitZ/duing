'use client';

import { useState } from 'react';

import { useAssemblyQuery } from '@duing/hooks';
import type { AssemblyDonation } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { AssemblyBackLink } from '../_components/AssemblyBackLink';
import { DonationCard } from '../_components/DonationCard';
import { DonationDialog } from '../_components/DonationDialog';
import { QueryErrorNotice, StaleNotice } from '../_components/QueryErrorNotice';
import {
  DONATION_CATEGORY_LABELS,
  DONATION_SOURCE,
  filterDonations,
  isFundraising,
  type DonationFilter,
} from '../_lib/donationView';

const FILTERS: ReadonlyArray<{ value: DonationFilter; label: string }> = [
  { value: 'ALL', label: '전체' },
  ...(['DRINK', 'SNACK', 'WARM', 'GOODS', 'MONEY', 'ETC'] as const).map((value) => ({
    value,
    label: DONATION_CATEGORY_LABELS[value],
  })),
];

export function SponsorsPage() {
  const assemblyQuery = useAssemblyQuery();
  const [filter, setFilter] = useState<DonationFilter>('ALL');
  // 닫히는 동안에도, 30초마다 새로 받는 사이 목록에서 빠져도 읽던 내용이 남도록 대상과 열림을 나눠 둔다.
  const [target, setTarget] = useState<AssemblyDonation | null>(null);
  const [open, setOpen] = useState(false);

  const donations = assemblyQuery.data?.donations;
  const filtered = filterDonations(donations ?? [], filter);
  const goods = filtered.filter((donation) => !isFundraising(donation));
  const fundraisings = filtered.filter(isFundraising);
  const openDetail = (donation: AssemblyDonation) => {
    setTarget(donation);
    setOpen(true);
  };

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-2 sm:px-6 md:pb-24 md:pt-6">
      <AssemblyBackLink href="/assembly" label="학생총회" />
      <h1 className="mt-1 text-[28px] md:text-[40px]">학생총회 후원 안내</h1>
      <p className="mt-2.5 break-keep text-[15px] text-charcoal-2 md:text-[17px]">
        학생총회를 위해 마음을 모아주신 졸업생 및 동문 여러분의 후원 내역입니다.
      </p>
      <p className="mt-1.5 break-keep text-[15px] font-semibold text-ink-deep md:text-[17px]">
        후원에 참여해 주신 모든 분께 진심으로 감사드립니다.
      </p>
      <p className="mt-2 break-keep text-[13px] text-charcoal-3">
        두잉 운영팀이 {DONATION_SOURCE}을 보고 직접 옮겨 적었어요. 상태가 &lsquo;확인 필요&rsquo;면 지금 받을 수 있는지
        아직 확인하지 못한 후원이에요.
      </p>

      <div role="group" aria-label="후원 분류" className="mt-5 flex flex-wrap gap-1.5">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={cn(
              'min-h-11 rounded-full px-4 text-[14px] font-semibold transition-colors',
              'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
              filter === value ? 'bg-ink text-paper' : 'bg-paper text-charcoal-2 hover:bg-graysoft',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {donations ? (
          <>
            {assemblyQuery.isError && <StaleNotice />}
            {filtered.length === 0 && (
              <p className="card p-6 text-center text-[14px] text-charcoal-2">
                {donations.length === 0 ? '아직 등록된 후원이 없어요.' : '이 분류의 후원이 아직 없어요.'}
              </p>
            )}
            {goods.length > 0 && <DonationList label="후원 목록" donations={goods} onOpen={openDetail} />}
            {fundraisings.length > 0 && (
              <section aria-labelledby="fundraising-title" className={cn(goods.length > 0 && 'pt-11')}>
                <h2 id="fundraising-title" className="text-[20px]">
                  교통비·금전 모금
                </h2>
                <p className="mb-4 mt-1.5 break-keep text-[14px] text-charcoal-2">
                  졸업생이 참여하는 모금이에요. 현장에서 받아 가는 후원과 달라요. 두잉은 모금을 운영하거나
                  보증하지 않아요.
                </p>
                <DonationList label="교통비·금전 모금 목록" donations={fundraisings} onOpen={openDetail} />
              </section>
            )}
          </>
        ) : assemblyQuery.isError ? (
          <QueryErrorNotice message="후원 목록을 불러오지 못했어요." onRetry={() => void assemblyQuery.refetch()} />
        ) : (
          <ListRowsSkeleton rows={3} rowClassName="h-[220px]" label="후원 목록 불러오는 중" />
        )}
      </div>

      {target && (
        <DonationDialog
          donation={donations?.find(({ id }) => id === target.id) ?? target}
          open={open}
          onClose={() => setOpen(false)}
        />
      )}
    </main>
  );
}

function DonationList({
  label,
  donations,
  onOpen,
}: {
  label: string;
  donations: AssemblyDonation[];
  onOpen: (donation: AssemblyDonation) => void;
}) {
  return (
    <ul aria-label={label} className="space-y-3">
      {donations.map((donation) => (
        <DonationCard key={donation.id} donation={donation} onOpen={() => onOpen(donation)} />
      ))}
    </ul>
  );
}
