import type { AssemblyDonation } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { DONATION_SOURCE, isFinishedDonation } from '../_lib/donationView';
import { DonationBadges } from './DonationBadges';
import { DonationFacts } from './DonationFacts';

type Props = { donation: AssemblyDonation; onOpen: () => void };

export function DonationCard({ donation, onOpen }: Props) {
  const finished = isFinishedDonation(donation);
  return (
    <li
      className={cn(
        'relative rounded-lg p-5 transition',
        // 끝난 후원은 흰 면을 걷어 받을 수 있는 후원과 구분한다 — 글자는 흐리게 하지 않는다.
        finished ? 'border border-line' : 'bg-paper shadow-1 hover:shadow-2 forced-colors:border',
      )}
    >
      <DonationBadges donation={donation} />
      <h3 className={cn('mt-2 text-[18px]', PLAIN_TEXT_CLASS)}>{donation.title}</h3>
      {donation.donor && (
        <p className={cn('mt-1.5 text-[13.5px] text-charcoal-2', PLAIN_TEXT_CLASS)}>{donation.donor}</p>
      )}
      <p className={cn('mt-3 text-[15px] leading-[1.65] text-charcoal', PLAIN_TEXT_CLASS)}>{donation.content}</p>
      <div className="mt-3.5">
        <DonationFacts donation={donation} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-charcoal-3">출처: {DONATION_SOURCE}</p>
        {/* 버튼 하나를 카드 전체로 넓힌다 — 카드 어디를 눌러도 상세가 열린다. */}
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${donation.title} 상세 내용 보기`}
          className="-mr-2 min-h-11 rounded-md px-2 text-[14px] font-semibold text-ink underline-offset-4 after:absolute after:inset-0 after:rounded-lg after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-ink"
        >
          상세 내용 보기
        </button>
      </div>
    </li>
  );
}
