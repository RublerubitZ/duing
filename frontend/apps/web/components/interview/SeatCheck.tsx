import { cn } from '@/app/_lib/cn';

type Props = {
  seats: number;
  memberCount: number;
  /** 면접 보는 날 수 */
  dayCount?: number;
  onlyWhenShort?: boolean;
};

/** 면접 자리와 부른 사람 수를 견준다 — 모자라도 막지는 않는다. */
export function SeatCheck({ seats, memberCount, dayCount, onlyWhenShort = false }: Props) {
  const isShort = seats < memberCount;
  if (onlyWhenShort && !isShort) return null;

  return (
    <div className={cn('rounded-lg p-4 forced-colors:border', isShort ? 'bg-coral/10' : 'bg-sage-mist')}>
      <div className="flex items-baseline justify-between gap-3">
        <p className={cn('text-[15px] font-semibold', isShort ? 'text-coral-deep' : 'text-ink-deep')}>
          {isShort ? '자리가 모자랍니다' : '자리가 충분합니다'}
        </p>
        {dayCount !== undefined && <span className="shrink-0 text-[13px] text-charcoal-2">{dayCount}일</span>}
      </div>
      <p className="mt-1.5 text-[13.5px] tabular-nums text-charcoal-2">
        <b className={cn('text-[26px] font-bold leading-tight tracking-tight', isShort ? 'text-coral-deep' : 'text-ink-deep')}>
          {seats}
        </b>
        자리 · <b className="text-[26px] font-bold leading-tight tracking-tight text-ink-deep">{memberCount}</b>명 부름
      </p>
      <p className="mt-1 break-keep text-[13.5px] text-charcoal-2">
        {isShort
          ? `이대로 보내면 ${memberCount - seats}명은 시간을 정할 수 없습니다. 날이나 시간을 늘려 주세요.`
          : '사람마다 되는 시간이 달라 여유가 있을수록 잘 맞습니다.'}
      </p>
    </div>
  );
}
