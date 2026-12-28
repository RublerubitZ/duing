import type { TaxiPot } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { formatAssemblyDateTime, formatCount, RIDE_DIRECTION_LABELS, TRANSPORT_LABELS } from '../_lib/assemblyView';

/** 택시팟의 경로·방향·교통수단·탄 시각·메모 — 목록과 내 택시팟 카드가 같이 쓴다. */
export function TaxiPotRoute({ taxiPot }: { taxiPot: TaxiPot }) {
  return (
    <>
      <h3 className="type-card-title text-[17px] font-bold text-ink-deep [overflow-wrap:anywhere]">
        {taxiPot.origin} <span aria-hidden>→</span>
        <span className="sr-only">에서</span> {taxiPot.destination}
      </h3>
      <p className="mt-1.5 text-[14px] tabular-nums text-charcoal-2">
        {RIDE_DIRECTION_LABELS[taxiPot.direction]} · {TRANSPORT_LABELS[taxiPot.transport]}
        <br />
        {formatAssemblyDateTime(taxiPot.departAt)} 탑승
      </p>
      {taxiPot.fare ? (
        <p className="mt-1.5 text-[16px] font-bold tabular-nums text-ink-deep">교통비 {formatCount(taxiPot.fare)}원</p>
      ) : (
        <p className="mt-1.5 text-[14px] text-charcoal-2">교통비는 채팅에서 확인해 주세요.</p>
      )}
      {taxiPot.note && (
        <p className={cn('mt-2 text-[14px] text-charcoal-2', PLAIN_TEXT_CLASS)}>{taxiPot.note}</p>
      )}
    </>
  );
}
