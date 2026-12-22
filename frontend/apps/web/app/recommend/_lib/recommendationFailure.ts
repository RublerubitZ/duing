import { ApiError } from '@duing/api';

import { sessionChangeMessageOf } from '@/app/_lib/authBoot';

export type RecommendationFailure = {
  title: string;
  description: string;
  /** retry = 같은 답으로 다시, rewrite = 글을 고쳐서 다시, null = 다시 눌러도 같다. */
  action: 'retry' | 'rewrite' | null;
};

const FAILURES: Record<string, RecommendationFailure> = {
  AI_RECOMMENDATION_WISH_TOO_SHORT: {
    title: '조금 더 적어 주세요',
    description: '하고 싶은 것을 2자 이상 적어 주세요.',
    action: 'rewrite',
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
  AI_RECOMMENDATION_QUOTA_EXHAUSTED: {
    title: '오늘은 여기까지예요',
    description: '오늘 준비된 AI 추천이 모두 쓰였어요. 다음 오전 9시에 다시 열려요.',
    action: null,
  },
  NETWORK: {
    title: '추천을 가져오지 못했어요',
    description: '인터넷 연결을 확인해 주세요.',
    action: 'retry',
  },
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
  return FAILURES[failureCodeOf(error)] ?? UNKNOWN_FAILURE;
}
