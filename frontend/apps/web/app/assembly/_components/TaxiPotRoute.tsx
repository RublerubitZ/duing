import type { TaxiPot } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { formatAssemblyDateTime } from '../_lib/assemblyView';

/** 택시팟의 경로·출발 시각·메모 — 목록과 내 택시팟 카드가 같이 쓴다. */
export function TaxiPotRoute({ taxiPot }: { taxiPot: TaxiPot }) {
  return (
    <>
      <h3 className="type-card-title text-[17px] font-bold text-ink-deep [overflow-wrap:anywhere]">
        {taxiPot.origin} <span aria-hidden>→</span>
        <span className="sr-only">에서</span> {taxiPot.destination}
      </h3>
      <p className="mt-1.5 text-[14px] tabular-nums text-charcoal-2">
        {formatAssemblyDateTime(taxiPot.departAt)} 출발
      </p>
      {taxiPot.note && (
        <p className={cn('mt-2 text-[14px] text-charcoal-2', PLAIN_TEXT_CLASS)}>{taxiPot.note}</p>
      )}
    </>
  );
}
