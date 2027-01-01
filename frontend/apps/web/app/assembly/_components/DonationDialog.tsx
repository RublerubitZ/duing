import type { ReactNode } from 'react';

import type { AssemblyDonation } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { formatAssemblyDateTime } from '../_lib/assemblyView';
import { DONATION_SOURCE, isFundraising, safeHttpsUrl } from '../_lib/donationView';
import { DonationBadges } from './DonationBadges';
import { DonationFacts } from './DonationFacts';

type Props = { donation: AssemblyDonation; open: boolean; onClose: () => void };

export function DonationDialog({ donation, open, onClose }: Props) {
  const sourceUrl = safeHttpsUrl(donation.sourceUrl);
  const inquiryUrl = safeHttpsUrl(donation.inquiryUrl);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain p-5 md:p-6">
        <div>
          <DonationBadges donation={donation} />
          <DialogTitle className={cn('mt-2 text-[22px] leading-snug', PLAIN_TEXT_CLASS)}>{donation.title}</DialogTitle>
          <DialogDescription className={cn('mt-1.5 text-[14px] text-charcoal-2', PLAIN_TEXT_CLASS)}>
            {donation.donor ?? '후원자 미공개'}
          </DialogDescription>
        </div>
        <DonationFacts donation={donation} />
        <Block title="후원 내용">{donation.content}</Block>
        {donation.story && <Block title="원문 소개">{donation.story}</Block>}
        {donation.caution && <Block title="유의사항">{donation.caution}</Block>}
        {isFundraising(donation) && (
          <p className="break-keep text-[13px] text-charcoal-2">
            게시글에 적힌 모금 안내를 옮긴 것이에요. 두잉은 이 모금을 운영하거나 보증하지 않아요.
          </p>
        )}
        <p className="text-[13px] tabular-nums text-charcoal-3">
          출처: {DONATION_SOURCE} · {formatAssemblyDateTime(donation.updatedAt)} 업데이트
        </p>
        <div className="grid gap-2">
          {inquiryUrl && (
            <a href={inquiryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-11 w-full">
              문의하기 (새 창)
            </a>
          )}
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-11 w-full">
              원문 게시글 보기 (새 창)
            </a>
          )}
          <button type="button" onClick={onClose} className="btn btn-ghost min-h-11">
            닫기
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-[14px] font-bold text-ink-deep">{title}</h3>
      <p className={cn('mt-1.5 text-[15px] leading-[1.65] text-charcoal', PLAIN_TEXT_CLASS)}>{children}</p>
    </section>
  );
}
