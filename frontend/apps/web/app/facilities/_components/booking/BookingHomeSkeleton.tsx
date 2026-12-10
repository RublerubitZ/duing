import { cn } from '@/app/_lib/cn';

type CalendarGridSkeletonProps = {
  /** 흰 카드 안에 놓일 때만 외곽선을 둔다 — 크림 위에서는 흰 면으로 구분한다. */
  onPaper?: boolean;
};

export function CalendarGridSkeleton({ onPaper = false }: CalendarGridSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="캘린더 불러오는 중"
      className={cn('animate-pulse motion-reduce:animate-none rounded-lg bg-paper p-5', onPaper ? 'border border-line' : 'forced-colors:border')}
    >
      <div className="mx-auto mb-4 h-6 w-32 rounded-full bg-graysoft" />
      <div className="grid grid-cols-7 gap-1">
        {/* 모바일 셀 높이만 BookingCalendar 와 맞춘다(어긋나면 로딩→본문 교체에서 세로 점프).
            sm 이상 높이·간격 불일치는 이 변경 이전부터 있던 것이라 건드리지 않는다. */}
        {Array.from({ length: 42 }).map((_, index) => (
          <div key={index} className="h-[58px] rounded-md bg-graysoft/60 sm:h-14" />
        ))}
      </div>
    </div>
  );
}

export function BookingHomeSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="예약 캘린더 불러오는 중" className="animate-pulse motion-reduce:animate-none space-y-4">
      <div className="flex gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-9 w-28 rounded-full bg-graysoft" />
        ))}
      </div>
      <CalendarGridSkeleton />
    </div>
  );
}
