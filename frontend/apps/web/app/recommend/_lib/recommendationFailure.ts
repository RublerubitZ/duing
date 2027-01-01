import { ApiError } from '@duing/api';

import { sessionChangeMessageOf } from '@/app/_lib/authBoot';

import { WISH_MAX_LENGTH } from './wish';

export type RecommendationFailure = {
  title: string;
  description: string;
  /** retry = 같은 답으로 다시, rewrite = 글을 고쳐서 다시, browseReligion = 탐색의 종교 분류로, null = 다시 눌러도 같다. */
  action: 'retry' | 'rewrite' | 'browseReligion' | null;
};

const RELIGIOUS_WISH = 'AI_RECOMMENDATION_RELIGIOUS_WISH';

const FAILURES: Record<string, RecommendationFailure> = {
  AI_RECOMMENDATION_WISH_TOO_SHORT: {
    title: '조금 더 적어 주세요',
    description: '하고 싶은 것을 2자 이상 적어 주세요.',
    action: 'rewrite',
  },
  [RELIGIOUS_WISH]: {
    title: '종교에 관한 글은 AI로 보내지 않아요',
    description: '종교 동아리는 탐색에서 볼 수 있어요. 종교 이야기를 빼면 AI가 찾아 드려요.',
    action: 'browseReligion',
  },
  AI_RECOMMENDATION_DISABLED: {
    title: '지금은 AI 추천을 쓸 수 없어요',
    description: '탐색에서 동아리를 찾아볼 수 있어요.',
    action: null,
  },
  AI_RECOMMENDATION_USER_LIMIT: {
    title: '오늘은 모두 썼어요',
    description: '다음 오전 9시에 다시 채워져요.',
    action: null,
  },
  // Cloudflare 는 오전 9시가 지나도 한동안 계속 막을 때가 있어, 시각을 약속하지 않고 다시 눌러 볼 수 있게 한다.
  AI_RECOMMENDATION_QUOTA_EXHAUSTED: {
    title: '준비된 AI 추천이 모두 쓰였어요',
    description: '매일 오전 9시에 다시 채워지는데, 늦어질 때도 있어요.',
    action: 'retry',
  },
  NETWORK: {
    title: '추천을 가져오지 못했어요',
    description: '인터넷 연결을 확인해 주세요.',
    action: 'retry',
  },
};

const WISH_TOO_LONG: RecommendationFailure = {
  title: '조금 줄여 주세요',
  description: `하고 싶은 것을 ${WISH_MAX_LENGTH}자 이하로 적어 주세요.`,
  action: 'rewrite',
};

const UNKNOWN_FAILURE: RecommendationFailure = {
  title: '추천을 가져오지 못했어요',
  description: '잠시 뒤 다시 시도해 주세요.',
  action: 'retry',
};

/** 측정에 보낼 실패 종류. */
export function failureCodeOf(error: unknown): string {
  return error instanceof ApiError ? (error.code ?? String(error.status)) : 'UNKNOWN';
}

/** 종교 때문에 막힌 요청 — 그 사실도 종교를 드러내므로 이용 통계에 보내지 않는다. */
export const isReligiousWish = (error: unknown) => failureCodeOf(error) === RELIGIOUS_WISH;

export function describeFailure(error: unknown): RecommendationFailure {
  // 다른 탭에서 로그인 상태가 바뀌어 막힌 요청도 코드는 NETWORK 다.
  const sessionChangeMessage = sessionChangeMessageOf(error);
  if (sessionChangeMessage !== null) {
    return {
      title: UNKNOWN_FAILURE.title,
      description: `${sessionChangeMessage} 새로고침한 뒤 다시 찾아 주세요.`,
      action: null,
    };
  }
  // 서버의 입력 검증 실패는 전용 코드 없이 "필드: 문구"로 온다. 글(wish)에 걸린 검증은 길이뿐이다.
  if (error instanceof ApiError && error.status === 400 && error.message.startsWith('wish:')) return WISH_TOO_LONG;
  return FAILURES[failureCodeOf(error)] ?? UNKNOWN_FAILURE;
}
