import { ErrorState } from '@/app/admin/_components/ErrorState';
import { Skeleton } from '@/components/loading/Skeleton';

import { reviewHeatmapCaption } from '../_lib/heatmapPresentation';
import {
  PREVIOUS_WEEK_FAILED_TEXT,
  WEEK_LOAD_FAILED_TEXT,
  screenWeekRange,
  weeklySummarySentences,
} from '../_lib/weeklyBriefingPresentation';
import { FacilityHeatmap } from './FacilityHeatmap';
import { WeekPicker } from './WeekPicker';
import { WeeklyActivityCards } from './WeeklyActivityCards';
import { WeeklyFlowTable } from './WeeklyFlowTable';

import type { AdminWeeklyBriefing } from '@duing/types';
import type { BriefingWeekRange } from '../_lib/briefingWeek';

type Props = {
  weekStart: string;
  range: BriefingWeekRange;
  todayIso: string;
  notice: string | null;
  briefing: AdminWeeklyBriefing | undefined;
  isLoading: boolean;
  onRetry: () => void;
  previous: AdminWeeklyBriefing | null;
  /** 전 주 조회가 끝났는가(성공·실패·꺼짐) — 끝나기 전에는 비교 문장이 늦게 붙어 바뀌지 않게 스켈레톤을 둔다. */
  isPreviousSettled: boolean;
  isPreviousFailed: boolean;
  onRetryPrevious: () => void;
  onNavigate: (weekStart: string) => void;
};

/** 첫 구역 '한 주 돌아보기' — 제목은 고정, 그 아래 큰 기간(가장 최근 주면 '지난주' 꼬리표), 머리 오른쪽에 주 넘기기. */
export function WeeklyReviewSection({
  weekStart,
  range,
  todayIso,
  notice,
  briefing,
  isLoading,
  onRetry,
  previous,
  isPreviousSettled,
  isPreviousFailed,
  onRetryPrevious,
  onNavigate,
}: Props) {
  return (
    <section
      id="weekly-review"
      aria-labelledby="weekly-review-heading"
      // 바로가기 대상 — 모바일 상단 고정 바 아래로 제목이 깔리지 않게 scroll-margin 을 둔다(콘솔 관례, paginationScroll.ts).
      className="card scroll-mt-16 p-5 md:scroll-mt-6 max-md:[@media_screen]:p-4 print:border-0 print:p-0 print:shadow-none"
    >
      {/* 모바일은 기간 양옆에 이전·다음 화살표를 둔다 — 두 묶음(제목·기간 / 주 넘기기)을 contents 로 풀어 한 격자에 놓는다. 인쇄 폭도 768px 보다 좁아 화면에만 건다. */}
      <div className="flex flex-wrap items-start justify-between gap-3 max-md:[@media_screen]:grid max-md:[@media_screen]:grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] max-md:[@media_screen]:items-center max-md:[@media_screen]:gap-x-1 max-md:[@media_screen]:gap-y-2">
        <div className="min-w-0 max-md:[@media_screen]:contents">
          {/* tabIndex -1: '지난주로 돌아가기'를 누르면 버튼이 사라져 포커스가 여기로 온다(ProfileCheckPanel 제목 선례). */}
          <h2 id="weekly-review-heading" tabIndex={-1} className="text-base font-semibold text-ink outline-none max-md:[@media_screen]:col-span-3">한 주 돌아보기</h2>
          <p aria-live="polite" className="mt-1 flex flex-wrap items-center gap-2 text-xl font-bold text-ink-deep max-md:[@media_screen]:col-start-2 max-md:[@media_screen]:row-start-2 max-md:[@media_screen]:mt-0 max-md:[@media_screen]:justify-center max-md:[@media_screen]:gap-y-1 max-md:[@media_screen]:break-keep max-md:[@media_screen]:text-center max-md:[@media_screen]:text-base">
            <span className="max-md:[@media_screen]:[text-wrap:balance]">{screenWeekRange(weekStart, todayIso)}</span>
            {weekStart === range.latestWeek ? (
              <span className="rounded-full bg-sage-mist px-2 py-0.5 text-xs font-semibold text-ink-deep">지난주</span>
            ) : null}
          </p>
        </div>
        <WeekPicker weekStart={weekStart} range={range} todayIso={todayIso} onNavigate={onNavigate} />
      </div>
      {notice ? <p className="no-print mt-3 rounded-md bg-graysoft px-3 py-2 text-sm text-charcoal-2">{notice}</p> : null}
      <div className="mt-4">
        {briefing && isPreviousSettled ? (
          <WeeklyReviewBody
            weekStart={weekStart}
            briefing={briefing}
            previous={previous}
            isPreviousFailed={isPreviousFailed}
            onRetryPrevious={onRetryPrevious}
          />
        ) : !isLoading && !briefing ? (
          <ErrorState message={WEEK_LOAD_FAILED_TEXT} onRetry={onRetry} />
        ) : (
          <div role="status" aria-label="이 주 지표 불러오는 중" aria-busy="true" className="animate-pulse motion-reduce:animate-none space-y-3">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        )}
      </div>
      <FacilityHeatmap
        weekStart={weekStart}
        todayIso={todayIso}
        caption={reviewHeatmapCaption(weekStart, todayIso, weekStart === range.latestWeek)}
        isThisWeek={false}
      />
    </section>
  );
}

function WeeklyReviewBody({
  weekStart,
  briefing,
  previous,
  isPreviousFailed,
  onRetryPrevious,
}: {
  weekStart: string;
  briefing: AdminWeeklyBriefing;
  previous: AdminWeeklyBriefing | null;
  isPreviousFailed: boolean;
  onRetryPrevious: () => void;
}) {
  return (
    <>
      <section aria-labelledby="weekly-summary-heading" className="print:break-inside-avoid">
        <h3 id="weekly-summary-heading" className="text-sm font-semibold text-charcoal">한 주 요약</h3>
        {isPreviousFailed ? (
          <div className="mt-2">
            <ErrorState variant="inline" message={PREVIOUS_WEEK_FAILED_TEXT} onRetry={onRetryPrevious} />
          </div>
        ) : null}
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-charcoal-2">
          {weeklySummarySentences(weekStart, briefing, previous).map((sentence) => (
            <li key={sentence} className="break-keep">{sentence}</li>
          ))}
        </ul>
      </section>
      <WeeklyFlowTable weekStart={weekStart} briefing={briefing} previous={previous} />
      <WeeklyActivityCards weekStart={weekStart} briefing={briefing} previous={previous} />
    </>
  );
}
