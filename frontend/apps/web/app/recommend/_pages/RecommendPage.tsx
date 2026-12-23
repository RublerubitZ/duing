'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  useClubRecommendationSession,
  useCreateClubRecommendationMutation,
  useIsFindingClubs,
} from '@duing/hooks';
import type { ClubRecommendation, CreateClubRecommendationPayload } from '@duing/types';

import { captureEvent } from '@/app/_lib/analytics';
import { loginReturnHref } from '@/app/_lib/loginReturnHref';
import { toRoute } from '@/app/_lib/route';
import { useHydrated } from '@/app/_lib/useHydrated';
import { useSeededAuthStatus } from '@/app/_lib/useSeededAuthStatus';

import { CardDeck } from '../_components/CardDeck';
import { FindingView } from '../_components/FindingView';
import { MessageView } from '../_components/MessageView';
import { RecommendationResult } from '../_components/RecommendationResult';
import { WishDialog } from '../_components/WishDialog';
import { describeFailure, failureCodeOf, isReligiousWish } from '../_lib/recommendationFailure';

const DAY_MS = 86_400_000;

/** 하루 횟수는 오전 9시(UTC 자정)에 다시 찬다. */
const hasQuotaRefilled = (since: number, now: number) => Math.floor(now / DAY_MS) > Math.floor(since / DAY_MS);

function captureRequest(
  received: ClubRecommendation | undefined,
  error: Error | null,
  payload: CreateClubRecommendationPayload,
) {
  if (isReligiousWish(error)) return;
  captureEvent('ai_recommendation_requested', {
    method: 'wish' in payload ? 'wish' : 'cards',
    result_count: received?.recommendations.length ?? null,
    failure: error && failureCodeOf(error),
  });
}

export function RecommendPage() {
  const isHydrated = useHydrated();
  const authStatus = useSeededAuthStatus();
  // 로그인 여부는 브라우저에서 안다 — 그 전에는 로그인 안내가 번쩍이지 않게 자리를 비워 둔다.
  if (!isHydrated) return <main className="min-h-[70dvh]" />;
  return (
    <main className="overflow-x-clip">
      {authStatus === 'authenticated' ? (
        <ClubFinder />
      ) : (
        <MessageView
          title="AI 동아리 찾기"
          description="끌리는 활동을 고르면 AI가 어울리는 동아리를 찾아 드려요. 로그인하면 쓸 수 있어요."
          takesFocus={false}
        >
          <Link href={toRoute(loginReturnHref())} className="btn btn-primary min-h-[48px] text-base">
            로그인
          </Link>
        </MessageView>
      )}
    </main>
  );
}

function ClubFinder() {
  const { session, updateSession } = useClubRecommendationSession();
  const recommendation = useCreateClubRecommendationMutation(captureRequest);
  const isFinding = useIsFindingClubs();
  // 이 화면에서 무언가 눌렀는지(기다리는 중에 돌아온 때도) — 동아리 화면에서 돌아온 때와 갈라, 그때만 초점을 옮기고 움직임을 보인다.
  const [hasActed, setHasActed] = useState(isFinding);
  // 기다리는 중인지는 다음 렌더에야 바뀐다 — 빠르게 두 번 눌러 하루 3회 중 2회가 나가지 않게 바로 막는다.
  const isRequestingRef = useRef(false);
  // "다시 해 보기"로 치워 둔 추천. 지우지 않는다 — 다시 찾다 실패하면 돌아갈 수 있어야 한다.
  const [shelvedResult, setShelvedResult] = useState<typeof session.received>(null);
  // 밤새 열어 둔 탭에 "오늘은 모두 썼어요"가 남지 않게, 돌아올 때마다 시각을 다시 본다.
  const [viewedAt, setViewedAt] = useState(() => Date.now());
  useEffect(() => {
    const updateViewedAt = () => setViewedAt(Date.now());
    document.addEventListener('visibilitychange', updateViewedAt);
    window.addEventListener('focus', updateViewedAt);
    return () => {
      document.removeEventListener('visibilitychange', updateViewedAt);
      window.removeEventListener('focus', updateViewedAt);
    };
  }, []);

  function find(payload: CreateClubRecommendationPayload) {
    if (isRequestingRef.current) return;
    isRequestingRef.current = true;
    setHasActed(true);
    updateSession({ isWishOpen: false, failed: null });
    recommendation.mutate(payload, {
      onSettled: () => {
        isRequestingRef.current = false;
      },
    });
  }

  function startOver() {
    setHasActed(true);
    setShelvedResult(session.received);
    updateSession({ failed: null, isNothingFound: false });
  }

  function showReceived() {
    setHasActed(true);
    setShelvedResult(null);
    updateSession({ failed: null, isNothingFound: false });
  }

  const openWish = () => updateSession({ isWishOpen: true });

  return (
    <>
      {renderScreen()}
      <WishDialog
        isOpen={session.isWishOpen && !isFinding}
        initialWish={session.wish}
        onWishChange={(wish) => updateSession({ wish })}
        onClose={() => updateSession({ isWishOpen: false })}
        onSubmit={(wish) => find({ wish })}
      />
    </>
  );

  function renderScreen() {
    if (isFinding) return <FindingView takesFocus={hasActed} />;

    const startOverButton = (
      <button type="button" onClick={startOver} className="btn btn-secondary min-h-[48px] text-base">
        카드로 찾기
      </button>
    );
    const rewriteButton = (
      <button type="button" onClick={openWish} className="btn btn-primary min-h-[48px] text-base">
        다시 적기
      </button>
    );

    const showReceivedButton = session.received !== null && (
      <button type="button" onClick={showReceived} className="btn btn-secondary min-h-[48px] text-base">
        받은 추천 보기
      </button>
    );
    const { remaining } = session;
    const remainingToday = remaining === null || hasQuotaRefilled(remaining.knownAt, viewedAt) ? null : remaining.count;

    if (session.failed !== null) {
      const { payload, error, failedAt } = session.failed;
      const { title, description, action } = describeFailure(error);
      // 다시 눌러도 같던 실패(한도 등)는 횟수가 다시 찬 뒤에는 보이지 않는다.
      if (action !== null || !hasQuotaRefilled(failedAt, viewedAt)) {
        return (
          <MessageView title={title} description={description} takesFocus={hasActed}>
            {action !== null && startOverButton}
            {action === 'rewrite' && rewriteButton}
            {action === 'browseReligion' && (
              <>
                <button type="button" onClick={openWish} className="btn btn-secondary min-h-[48px] text-base">
                  다시 적기
                </button>
                {/* 누르지 않았는데 주소를 미리 부르면 막힌 이유가 접속 기록에 남는다. */}
                <Link href="/clubs?category=RELIGION" prefetch={false} className="btn btn-primary min-h-[48px] text-base">
                  종교 동아리 보기
                </Link>
              </>
            )}
            {action === 'retry' && (
              <button type="button" onClick={() => find(payload)} className="btn btn-primary min-h-[48px] text-base">
                다시 시도
              </button>
            )}
            {showReceivedButton}
          </MessageView>
        );
      }
    }

    if (session.isNothingFound) {
      const isUsedUp = remainingToday === 0;
      return (
        <MessageView
          title="맞는 동아리를 찾지 못했어요"
          description={
            isUsedUp
              ? '오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.'
              : '하고 싶은 활동을 넣어 다시 적어 보세요.'
          }
          takesFocus={hasActed}
        >
          {!isUsedUp && startOverButton}
          {!isUsedUp && rewriteButton}
          {showReceivedButton}
        </MessageView>
      );
    }

    if (session.received === null || session.received === shelvedResult) {
      return (
        <CardDeck
          takesFocus={hasActed}
          isWishOpen={session.isWishOpen}
          onWriteWish={openWish}
          onComplete={(choices) => find({ choices })}
        />
      );
    }
    return (
      <RecommendationResult
        recommendations={session.received.recommendation.recommendations}
        remainingToday={remainingToday}
        isFresh={hasActed}
        onStartOver={startOver}
      />
    );
  }
}
