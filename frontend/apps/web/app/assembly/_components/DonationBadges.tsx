import type { AssemblyDonation, AssemblyDonationStatus } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { DONATION_CATEGORY_LABELS, DONATION_STATUS_LABELS } from '../_lib/donationView';

const STATUS_CLASS: Record<AssemblyDonationStatus, string> = {
  ONGOING: 'pill-solid',
  PLANNED: '',
  NEEDS_CHECK: 'pill-warm',
  SOLD_OUT: 'pill-outline',
  ENDED: 'pill-outline',
};

export function DonationBadges({ donation }: { donation: Pick<AssemblyDonation, 'categories' | 'status'> }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className="text-[13px] font-semibold text-sage-deep">
        {donation.categories.map((category) => DONATION_CATEGORY_LABELS[category]).join(' · ')}
      </p>
      <span className={cn('pill shrink-0', STATUS_CLASS[donation.status])}>
        <span className="sr-only">상태 </span>
        {DONATION_STATUS_LABELS[donation.status]}
      </span>
    </div>
  );
}
