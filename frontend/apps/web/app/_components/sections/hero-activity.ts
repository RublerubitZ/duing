// Hero 우측 활동 토스트의 순수 도메인 로직. Server Component 와 분리해 단위 테스트 가능하게 둔다.
// React/DOM 에 의존하지 않는다. Phase C 가 API 응답을 HeroActivity[] 로 매핑해 resolveHeroToasts 에 넘긴다.

import { formatRelativeTime } from '@duing/hooks/datetime';

export type HeroActivityType =
  | 'RECRUIT_OPEN'
  | 'RECRUIT_CLOSE'
  | 'NOTICE_CREATED'
  | 'INTERVIEW_CREATED'
  | 'INTERVIEW_RESULT'
  | 'EVENT_CREATED'
  | 'FEE_OPEN';

// occurredAt: "이벤트 발생 시각"(ISO 8601). 생성 시각이 아니라 발생 시각 의미.
export type HeroActivity = {
  type: HeroActivityType;
  clubName: string;
  occurredAt: string;
};

export type HeroToastVariant = 'light' | 'dark';

// 프레젠테이션 모델 — HeroActivityToast 가 그대로 받는다.
export type HeroToast = {
  variant: HeroToastVariant;
  clubName: string;
  message: string;
  timeAgo: string;
};

const ACTIVITY_PRESETS: Record<HeroActivityType, { message: string; variant: HeroToastVariant }> = {
  RECRUIT_OPEN: { message: '신규 모집 오픈', variant: 'light' },
  RECRUIT_CLOSE: { message: '모집 마감', variant: 'light' },
  NOTICE_CREATED: { message: '새 공지 등록', variant: 'light' },
  INTERVIEW_CREATED: { message: '면접 일정 등록', variant: 'dark' },
  INTERVIEW_RESULT: { message: '합격자 발표', variant: 'dark' },
  EVENT_CREATED: { message: '행사 등록', variant: 'light' },
  FEE_OPEN: { message: '회비 납부 시작', variant: 'dark' },
};

/** 토스트 캐러셀 슬라이드 상한 — 이보다 많이 오면 앞에서부터 자른다. */
export const MAX_HERO_TOASTS = 5;

function toHeroToast(activity: HeroActivity, now: Date): HeroToast | null {
  // 백엔드가 먼저 배포한 새 활동 타입은 문구를 모르므로 건너뛴다 — 서버 렌더(ISR)를 깨지 않게, 그리고
  // 무슨 일인지 모르는 활동을 그럴듯한 문구로 꾸미지 않게.
  const preset = ACTIVITY_PRESETS[activity.type];
  if (!preset) return null;
  return {
    variant: preset.variant,
    clubName: activity.clubName,
    message: preset.message,
    timeAgo: formatRelativeTime(activity.occurredAt, now),
  };
}

/**
 * 실활동을 최대 {@link MAX_HERO_TOASTS} 개까지 토스트로 매핑한다. 문구를 모르는 활동은 건너뛴다.
 * 남는 활동이 없으면 빈 배열이다 — 호출부는 토스트 자리를 통째로 그리지 않는다. 가짜 토스트로 채우지 않는 이유는
 * 백엔드 피드가 최근 며칠(기본 30일) 창이라, 조용한 기간에 "방금 전 신규 모집 오픈" 같은 없는 일을 보여주게 되기 때문이다.
 */
export function resolveHeroToasts(activities: HeroActivity[], now: Date): HeroToast[] {
  return activities.flatMap((activity) => toHeroToast(activity, now) ?? []).slice(0, MAX_HERO_TOASTS);
}
