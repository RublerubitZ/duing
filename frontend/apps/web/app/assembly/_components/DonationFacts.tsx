import type { AssemblyDonation } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { isFundraising } from '../_lib/donationView';

/** 장소·시간·방법 — 학생이 가장 먼저 찾는 값이라 카드와 상세에서 같은 모양으로 도드라지게 둔다. */
export function DonationFacts({ donation }: { donation: AssemblyDonation }) {
  const facts = [
    { label: isFundraising(donation) ? '모금 기간' : '일시', value: donation.period },
    { label: '장소', value: donation.pickupPlace },
    { label: '시간', value: donation.pickupTime },
    { label: '받는 방법', value: donation.pickupMethod },
  ].filter(({ value }) => value !== null);
  if (facts.length === 0) return null;
  return (
    <dl className="grid gap-2 rounded-md bg-sage-tint px-4 py-3.5 text-[15px]">
      {facts.map(({ label, value }) => (
        <div key={label} className="grid grid-cols-[64px_1fr] gap-3">
          <dt className="text-[13.5px] leading-[1.65] text-charcoal-2">{label}</dt>
          <dd className={cn('min-w-0 font-semibold text-ink-deep', PLAIN_TEXT_CLASS)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
