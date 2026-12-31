import { StrictMode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { User } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import { KakaoCallbackPanel } from '@/app/(auth)/login/kakao/callback/_components/KakaoCallbackPanel';
import { metadata } from '@/app/(auth)/login/kakao/callback/page';
import { readKakaoLinkTicket } from '@/app/_lib/kakaoLogin';

const identifySpy = vi.hoisted(() => vi.fn());
const captureSpy = vi.hoisted(() => vi.fn());
vi.mock('posthog-js', () => ({ default: { identify: identifySpy, capture: captureSpy } }));

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });
const hardReplaceSpy = vi.fn();
const STATE = 'state-from-kakao';

const MEMBER: User = {
  id: 7,
  studentId: '20261234',
  name: '테스터',
  phone: '010-0000-0000',
  grade: 'FRESHMAN',
  role: 'STUDENT',
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
});

afterEach(() => {
  // 스텁·스토어를 되돌리기 전에 언마운트한다 — 남은 패널이 재렌더되며 진짜 location.replace 를 부르지 않게.
  cleanup();
  server.resetHandlers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  hardReplaceSpy.mockClear();
  identifySpy.mockClear();
  captureSpy.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});

function storeAttempt(attempt: { intent: 'login' | 'link'; next: string | null; rememberMe: boolean }) {
  window.localStorage.setItem(
    `duing.kakao.state.${STATE}`,
    JSON.stringify({ ...attempt, createdAt: Date.now() }),
  );
}

// 콜백 주소로 들어온 문서를 흉내 낸다. 하드 이동(location.replace)은 jsdom 이 지원하지 않아 스텁으로 받는다 —
// 주소를 먼저 옮긴 뒤 스텁해야 스텁이 그 주소의 search 를 물려받는다.
function arriveAt(callbackUrl: string) {
  window.history.replaceState(null, '', callbackUrl);
  vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy });
}

function confirmSignedOut() {
  useAuthStore.setState({ user: null, status: 'unauthenticated', isVerified: true });
}

function renderCallback() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <KakaoCallbackPanel />
        </ApiClientProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

function captureKakaoLogin(responseData: unknown) {
  const requests: unknown[] = [];
  server.use(
    http.post(`${BASE}/auth/web/kakao/login`, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ ok: true, data: responseData, message: null });
    }),
  );
  return requests;
}

describe('카카오 콜백 페이지', () => {
  it('연결된 회원이면 로그인 처리를 하고 원래 가려던 곳으로 이동한다', async () => {
    storeAttempt({ intent: 'login', next: '/apply/3', rememberMe: true });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    const requests = captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3'));
    expect(requests).toEqual([{ code: 'kakao-code', rememberMe: true }]);
    expect(useAuthStore.getState().user?.id).toBe(7);
    expect(identifySpy).toHaveBeenCalledWith('7');
    expect(captureSpy).toHaveBeenCalledWith('user_logged_in', { remember_me: true, method: 'kakao' });
    // 로그아웃할 때 카카오에서도 로그아웃하라고 알리기 위한 표시.
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
  });

  it('갈 곳이 없으면 마이페이지로 이동한다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
  });

  it('저장해 둔 갈 곳이 외부 주소면 버리고 마이페이지로 이동한다', async () => {
    storeAttempt({ intent: 'login', next: 'https://evil.example/steal', rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
  });

  it('부팅 세션 확인이 끝나기 전에는 서버를 부르지 않고, 끝나면 부른다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    const requests = captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });

    renderCallback();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(requests).toHaveLength(0);

    act(() => confirmSignedOut());

    await waitFor(() => expect(requests).toHaveLength(1));
    // 응답 처리(세션 열기 → 이동)까지 기다린다 — 여기서 끝내면 남은 처리가 다음 테스트로 샌다.
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
  });

  it('인가 코드를 주소에서 바로 지우고, 같은 문서에서 한 번만 보낸다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    const requests = captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    // StrictMode 는 effect 를 두 번 돌린다 — 일회용 코드를 두 번 보내면 두 번째가 오류로 끝난다.
    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalled());
    expect(requests).toHaveLength(1);
    // 두 번째 실행이 실패 화면을 띄우지도 않는다(이미 쓴 state 로 다시 판정하면 뜬다).
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/login/kakao/callback');
    replaceStateSpy.mockRestore();
  });

  it('연결되지 않은 카카오 계정이면 증표를 보관하고 로그인 화면의 연결 안내로 보낸다', async () => {
    storeAttempt({ intent: 'login', next: '/apply/3', rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: false, user: null, linkTicket: 'ticket-1', kakaoNickname: '홍길동' });

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/login?kakao=link&next=%2Fapply%2F3'));
    expect(readKakaoLinkTicket()).toEqual({ linkTicket: 'ticket-1', kakaoNickname: '홍길동' });
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(identifySpy).not.toHaveBeenCalled();
  });

  it('응답에 닉네임 칸이 빠져 있어도 증표를 닉네임 없이 보관해 연결 안내로 보낸다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: false, user: null, linkTicket: 'ticket-1' });

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/login?kakao=link'));
    expect(readKakaoLinkTicket()).toEqual({ linkTicket: 'ticket-1', kakaoNickname: null });
  });

  it('연결됐다면서 회원 정보가 없는 응답이면 증표를 보관하지 않고 실패를 알린다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: true, user: null, linkTicket: 'ticket', kakaoNickname: null });

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/login');
    expect(readKakaoLinkTicket()).toBeNull();
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  it('연결되지 않았다면서 증표가 없는 응답이면 실패를 알린다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    captureKakaoLogin({ linked: false, user: null, linkTicket: null, kakaoNickname: null });

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/login');
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  it('설정에서 시작한 연결이면 로그인시키지 않고 증표만 받아 설정으로 돌아간다', async () => {
    storeAttempt({ intent: 'link', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    useAuthStore.getState().setSession(MEMBER);
    const ticketRequests: unknown[] = [];
    server.use(
      http.post(`${BASE}/auth/kakao/link-ticket`, async ({ request }) => {
        ticketRequests.push(await request.json());
        return HttpResponse.json({
          ok: true,
          data: { linkTicket: 'ticket-2', kakaoNickname: null },
          message: null,
        });
      }),
    );

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me/settings?kakao=link'));
    expect(ticketRequests).toEqual([{ code: 'kakao-code' }]);
    expect(readKakaoLinkTicket()).toEqual({ linkTicket: 'ticket-2', kakaoNickname: null });
  });

  it('설정에서 시작했는데 돌아와 보니 로그인이 풀렸으면 증표를 받고 로그인 화면으로 보낸다', async () => {
    storeAttempt({ intent: 'link', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    server.use(
      http.post(`${BASE}/auth/kakao/link-ticket`, () =>
        HttpResponse.json({ ok: true, data: { linkTicket: 'ticket-2', kakaoNickname: null }, message: null }),
      ),
    );

    renderCallback();

    await waitFor(() =>
      expect(hardReplaceSpy).toHaveBeenCalledWith('/login?kakao=link&next=%2Fme%2Fsettings'),
    );
  });

  it('카카오에서 취소하고 돌아오면 서버를 부르지 않고 취소를 알린다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?error=access_denied&error_description=User%20denied%20access&state=${STATE}`);
    confirmSignedOut();

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent('카카오 로그인을 취소했습니다.');
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/login');
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  it('state 가 내가 시작한 것과 다르면 서버를 부르지 않고 다시 시도를 안내한다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt('/login/kakao/callback?code=kakao-code&state=state-from-attacker');
    confirmSignedOut();
    const requests = captureKakaoLogin({ linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null });

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(requests).toHaveLength(0);
  });

  it('뒤로 가기로 빈 콜백 주소에 다시 들어온 로그인 회원은 오류 없이 마이페이지로 보낸다', async () => {
    arriveAt('/login/kakao/callback');
    useAuthStore.getState().setSession(MEMBER);

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('뒤로 가기로 카카오를 다시 거쳐 새 코드와 이미 쓴 state 로 돌아온 로그인 회원도 오류 없이 보낸다', async () => {
    arriveAt('/login/kakao/callback?code=another-kakao-code&state=state-already-used');
    useAuthStore.getState().setSession(MEMBER);

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('로그인하지 않은 채 빈 콜백 주소를 새로고침하면 다시 시도를 안내하고 로그인 화면으로 돌아가게 한다', async () => {
    arriveAt('/login/kakao/callback');
    confirmSignedOut();

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/login');
  });

  it('카카오 장애면 사유를 알리고 설정에서 시작했으면 설정으로 돌아가게 한다', async () => {
    storeAttempt({ intent: 'link', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    useAuthStore.getState().setSession(MEMBER);
    server.use(
      http.post(`${BASE}/auth/kakao/link-ticket`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '서버 문구', code: 'KAKAO_PROVIDER_UNAVAILABLE' },
          { status: 502 },
        ),
      ),
    );

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카카오와 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
    );
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/me/settings');
  });

  it('정지된 회원에게는 서버가 준 정지 안내를 그대로 보인다', async () => {
    storeAttempt({ intent: 'login', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();
    server.use(
      http.post(`${BASE}/auth/web/kakao/login`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '이용이 정지된 계정입니다. 사유: 규정 위반', code: 'ACCOUNT_SUSPENDED' },
          { status: 403 },
        ),
      ),
    );

    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent('이용이 정지된 계정입니다. 사유: 규정 위반');
  });

  it('세션 확인이 20초 안에 끝나지 않으면 기다리기를 그만두고, 시작한 화면으로 돌아가게 한다', async () => {
    vi.useFakeTimers();
    storeAttempt({ intent: 'link', next: null, rememberMe: false });
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);

    renderCallback();
    act(() => {
      vi.advanceTimersByTime(20_000);
    });

    expect(screen.getByRole('alert')).toHaveTextContent('카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.');
    expect(screen.getByRole('link', { name: '돌아가기' })).toHaveAttribute('href', '/me/settings');
  });

  it('카카오 로그인이 꺼져 있으면 로그인 화면으로 보낸다', async () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');
    arriveAt(`/login/kakao/callback?code=kakao-code&state=${STATE}`);
    confirmSignedOut();

    renderCallback();

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('카카오 로그인을 확인하고 있어요')).not.toBeInTheDocument();
  });

  it('Referer 로 출처만 보낸다', () => {
    // 인가 코드가 든 주소가 같은 출처 분석 프록시 요청의 Referer 로 나가지 않게 한다.
    expect(metadata.referrer).toBe('origin');
  });
});
