import { skipToken, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@duing/api';
import type { ClubRecommendation, CreateClubRecommendationPayload } from '@duing/types';
import { useApiClient } from './api-context';

/**
 * 추천 화면이 화면 이동 뒤에도 기억하는 것. React Query 캐시에만 둔다 — 로그아웃·세션 만료가 캐시를 비우므로
 * 같은 컴퓨터의 다음 사용자에게 남지 않는다. 주소나 브라우저 저장소에는 넣지 않는다.
 */
export type ClubRecommendationSession = {
  wish: string;
  isWishOpen: boolean;
  /** 마지막으로 받은 추천. 한 곳도 없던 결과로는 덮지 않는다. 받은 시각(epoch ms)이 있어 같은 추천을 또 받아도 새것으로 알아본다. */
  received: { recommendation: ClubRecommendation; receivedAt: number } | null;
  /** 마지막 요청이 한 곳도 찾지 못했는지. */
  isNothingFound: boolean;
  /** 마지막 요청으로 안 오늘 남은 횟수와 그 시각(epoch ms). 실패하면 그 요청도 세었는지 알 수 없어 비운다(세기 전에 거절한 400 은 빼고). */
  remaining: { count: number; knownAt: number } | null;
  /** 마지막 요청이 실패했으면 보낸 답과 까닭, 실패한 시각(epoch ms). */
  failed: { payload: CreateClubRecommendationPayload; error: Error; failedAt: number } | null;
};

const SESSION_KEY = ['club-recommendation'] as const;
const EMPTY_SESSION: ClubRecommendationSession = {
  wish: '',
  isWishOpen: false,
  received: null,
  isNothingFound: false,
  remaining: null,
  failed: null,
};

export function useClubRecommendationSession() {
  const queryClient = useQueryClient();
  const { data: session = EMPTY_SESSION } = useQuery<ClubRecommendationSession>({
    queryKey: SESSION_KEY,
    queryFn: skipToken,
    initialData: EMPTY_SESSION,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return {
    session,
    updateSession: (change: Partial<ClubRecommendationSession>) =>
      queryClient.setQueryData<ClubRecommendationSession>(SESSION_KEY, (current) => ({
        ...(current ?? EMPTY_SESSION),
        ...change,
      })),
  };
}

/** 추천 화면을 열기 전에 직접 적기 칸을 채워 둔다(탐색의 검색 결과 없음). 보내지는 않는다. */
export function useWriteRecommendationWish() {
  const queryClient = useQueryClient();
  return (wish: string) =>
    queryClient.setQueryData<ClubRecommendationSession>(SESSION_KEY, (current) => ({
      ...(current ?? EMPTY_SESSION),
      wish,
      isWishOpen: true,
    }));
}

/** onSettled 는 기다리다 다른 화면으로 가도 불린다. */
export function useCreateClubRecommendationMutation(
  onSettled?: (
    recommendation: ClubRecommendation | undefined,
    error: Error | null,
    payload: CreateClubRecommendationPayload,
  ) => void,
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: SESSION_KEY,
    mutationFn: (payload: CreateClubRecommendationPayload) => client.clubs.recommend(payload),
    // 기다리다 다른 화면으로 가도 돌아오면 결과나 실패가 있게 여기서 남긴다. 그사이 로그아웃해 캐시가 비었으면 남기지 않는다.
    onSuccess: (recommendation) => {
      const receivedAt = Date.now();
      const isNothingFound = recommendation.recommendations.length === 0;
      queryClient.setQueryData<ClubRecommendationSession>(
        SESSION_KEY,
        (current) =>
          current && {
            ...current,
            received: isNothingFound ? current.received : { recommendation, receivedAt },
            isNothingFound,
            remaining: { count: recommendation.remainingToday, knownAt: receivedAt },
          },
      );
    },
    onError: (error, payload) => {
      const failedAt = Date.now();
      const isUsedUp = error instanceof ApiError && error.code === 'AI_RECOMMENDATION_USER_LIMIT';
      // 400 은 횟수를 세기 전에 거절한 것이라 알던 횟수가 그대로 맞다.
      const isUncounted = error instanceof ApiError && error.status === 400;
      queryClient.setQueryData<ClubRecommendationSession>(
        SESSION_KEY,
        (current) =>
          current && {
            ...current,
            isNothingFound: false,
            remaining: isUsedUp ? { count: 0, knownAt: failedAt } : isUncounted ? current.remaining : null,
            failed: { payload, error, failedAt },
          },
      );
    },
    onSettled,
  });
}

/** 추천을 기다리는 중인지 — 기다리다 다른 화면에 갔다 돌아와도 맞다. */
export function useIsFindingClubs(): boolean {
  return useIsMutating({ mutationKey: SESSION_KEY }) > 0;
}
