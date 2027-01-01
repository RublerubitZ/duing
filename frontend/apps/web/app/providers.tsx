'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { MotionConfig } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { createApiClient, registerConnectivityAdapter, registerRefreshLockAdapter } from '@duing/api';
import { ApiClientProvider, shouldRetryQuery } from '@duing/hooks';
import { setStorage } from '@duing/storage';
import { webStorage } from '@duing/storage/web';
import { resolveApiBaseUrl } from './_lib/apiBaseUrl';
import {
  seedAuthFromLocalHistory,
  startBootSessionRestore,
  webConnectivityAdapter,
} from './_lib/authBoot';
import { installBackDismiss } from './_lib/backDismiss';
import {
  BackNavigationMarkerReset,
  installBackNavigationViewTransitionGuard,
} from './_lib/backNavigationViewTransition';
import { clearLegacyWebAuthArtifacts } from './_lib/legacy-auth-cleanup';
import { ToastProvider } from './_components/toast/ToastProvider';
import { OfflineBanner } from './_components/OfflineBanner';
import { OfflineNavigationGuard } from './_components/OfflineNavigationGuard';
import { SessionExpiryHandler } from './_components/SessionExpiryHandler';
import { KakaoLogoutNotice } from './_components/KakaoLogoutNotice';
import { AuthSessionBootstrap } from './_components/AuthSessionBootstrap';

setStorage(webStorage);
clearLegacyWebAuthArtifacts();
// 연결 판정은 webConnectivityAdapter — 오프라인이거나 다른 탭이 사용자를 바꿨으면 요청을 보내지 않는다.
registerConnectivityAdapter(webConnectivityAdapter);
// 크로스탭 refresh 직렬화 — navigator.locks 지원 브라우저만 주입, 미지원은 미등록(탭 내 in-flight 폴백).
if (typeof navigator !== 'undefined' && 'locks' in navigator) {
  registerRefreshLockAdapter(
    async <T,>(task: () => Promise<T>): Promise<T> =>
      await navigator.locks.request('duing-auth:refresh', task),
  );
}
// 뒤로가기 마커 — 돌아온 화면에 등장 연출을 붙이지 않게 popstate 를 표시한다(backDismiss 를 먼저 설치한다). SSR 안전.
installBackNavigationViewTransitionGuard();
// 오버레이 뒤로가기 닫기 — 리스너 설치와 이전 문서 잔존 마커 제거를 로드 시점에 끝낸다(위 가드가 먼저 설치해 여기선 멱등).
// 오버레이를 여는 순간까지 미루면, 새 문서에서 잔존 엔트리를 만났을 때 스킵하지 못한다. SSR 안전.
installBackDismiss();

const apiClient = createApiClient({
  baseUrl: resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL, process.env.NODE_ENV),
  authTransport: 'cookie',
});

// 부팅 시드(§9.2)를 먼저 세우고 복원 요청(§4 레버 1)을 하이드레이션 전에 출발시킨다.
// 시드가 먼저여야 게이트 달린 쿼리들이 첫 마운트부터 열린다.
seedAuthFromLocalHistory();
startBootSessionRestore(apiClient);

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // 오프라인 처리는 RQ 의 pause(networkMode 기본 'online')가 아니라 ky connectivity
            // 어댑터의 즉시 실패(ApiError NETWORK)로 일원화한다 — pause 는 사용자에게 무한 로딩으로
            // 보이고 fail-fast 에 도달조차 못 한다 (2026-07-12 리뷰 실험으로 확인).
            networkMode: 'always',
            // 재시도 정책은 @duing/hooks 의 shouldRetryQuery 로 일원화 —
            // 401/403(반복 무의미)·429(창이 대개 그대로라 다시 거절)·TIMEOUT(대기 배가)은 재시도하지 않고, 빠른 실패만 1회 재시도.
            retry: shouldRetryQuery,
            refetchOnWindowFocus: false,
            // networkMode 'always' 의 기본값과 같지만 일부러 정한 것 — 재연결 순간 일제 재조회 실패가 화면 게이트를 치고 요청만 늘어, 필요한 화면만 쿼리 단위로 켠다.
            refetchOnReconnect: false,
          },
          mutations: {
            // 재시도는 기본값 0 유지(비멱등 이중 실행 차단) — networkMode 만 fail-fast 를 위해 변경.
            networkMode: 'always',
          },
        },
      }),
  );

  return (
    // reducedMotion="user" — OS 의 '동작 줄이기' 설정 시 transform 모션을 자동 비활성화한다.
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <ToastProvider>
            {/* children 보다 먼저 마운트돼야 한다 — 부팅 세션 복원이 먼저 등록돼 하위 화면의
                /users/me 중복 요청을 흡수한다(#972). 순서를 바꾸면 GET 이 1회 늘어난다. */}
            <AuthSessionBootstrap />
            <SessionExpiryHandler />
            <KakaoLogoutNotice />
            <OfflineBanner />
            <OfflineNavigationGuard />
            {children}
            {/* 경로가 바뀐 커밋 뒤 뒤로가기 마커를 내린다 — children 뒤 형제라 새 화면의 렌더·effect 가 모두 끝난 다음에 돈다. */}
            <BackNavigationMarkerReset />
          </ToastProvider>
        </ApiClientProvider>
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    </MotionConfig>
  );
}
