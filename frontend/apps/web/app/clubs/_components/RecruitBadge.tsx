import { CLOSING_SOON_DAYS, daysUntilKst } from '@duing/hooks';
import type { ClubSummaryRecruitment } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ddayLabel } from '@/app/_lib/dday';

type Badge = { text: string; tone: 'recruiting' | 'urgent' | 'muted' };

// 모집 마감까지 D-day. OPEN+endDate 만 카운트다운, 그 외엔 상태 라벨. 일 단위라 SSR/CSR 같은 날짜 → 안전.
// 모바일 좁은 배지 자리라 상태 라벨은 표시 상태 테이블(RECRUITMENT_DISPLAY_STATUS_LABEL) 대신 축약형을 쓴다 — 의도된 예외.
function recruitBadge(recruitment: ClubSummaryRecruitment | null): Badge | null {
  if (recruitment === null) return null;
  switch (recruitment.displayStatus) {
    case 'ALWAYS_OPEN':
      return { text: '상시', tone: 'recruiting' };
    case 'UPCOMING':
      return { text: '예정', tone: 'recruiting' };
    case 'CLOSED':
      return { text: '마감', tone: 'muted' };
    case 'OPEN': {
      if (recruitment.endDate === null) return { text: '모집중', tone: 'recruiting' };
      const remainingDays = daysUntilKst(recruitment.endDate, new Date());
      // 표기 판정은 displayStatus 가 유일 소스다(#896 '세 번째 술어 금지'). 서버가 OPEN 이라는데
      // 클라이언트 시계로 '마감'을 단정하지 않는다 — stale 캐시·시계 편차 구간에는 카운트다운만
      // 접고 상태 라벨로 폴백한다.
      if (remainingDays < 0) return { text: '모집중', tone: 'recruiting' };
      return {
        text: ddayLabel(remainingDays),
        tone: remainingDays <= CLOSING_SOON_DAYS ? 'urgent' : 'recruiting',
      };
    }
  }
}

const BADGE_TONE: Record<Badge['tone'], string> = {
  recruiting: 'bg-ink text-white',
  urgent: 'bg-danger text-white',
  muted: 'bg-graysoft text-charcoal-3',
};

/** 모집 상태 배지 — 모바일 목록 카드와 AI 추천 결과가 함께 쓴다. 모집이 없으면 그리지 않는다. */
export function RecruitBadge({ recruitment }: { recruitment: ClubSummaryRecruitment | null }) {
  const badge = recruitBadge(recruitment);
  if (badge === null) return null;
  return (
    <span className={cn('rounded-full px-2.5 py-1 tabular-nums text-[11px] font-extrabold', BADGE_TONE[badge.tone])}>
      {badge.text}
    </span>
  );
}
