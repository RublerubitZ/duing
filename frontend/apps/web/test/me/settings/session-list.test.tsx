import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { MySession } from '@duing/types';
import { createApiClient, registerConnectivityAdapter } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { setStorage } from '@duing/storage';
import { useAuthStore } from '@duing/stores';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SessionListCard } from '@/app/me/settings/_components/SessionListCard';

// login-remember-me.test.tsx 관례: 실제 ApiClient(cookie transport) 주입 + MSW 스텁,
// TanStack Query 자체는 모킹하지 않는다. next/navigation 만 mock 해 라우팅을 관찰한다.
const replaceSpy = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceSpy, push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

// clearSession(전체 로그아웃) 이 토큰을 정리할 수 있도록 인메모리 storage 주입.
const memoryStore = new Map<string, string>();
setStorage({
  getItem: (key) => Promise.resolve(memoryStore.get(key) ?? null),
  setItem: (key, value) => {
    memoryStore.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key) => {
    memoryStore.delete(key);
    return Promise.resolve();
  },
});

// 막힌 세션 폐기 문구 — 리터럴로 적는다(상수를 import 하면 문구가 바뀌어도 통과한다).
const SWITCHED_TEXT = '다른 탭에서 로그인 상태가 바뀌었어요. 이 화면에서는 저장되지 않아요.';
const ENDED_TEXT = '로그아웃되었어요. 이 화면에서는 저장되지 않아요.';
const LOGOUT_BLOCKED_TEXT =
  '로그아웃하지 못했어요. 다른 탭에서 로그인 상태가 바뀌었어요 — 새로고침한 뒤 다시 로그아웃해주세요.';

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

const SESSIONS: MySession[] = [
  {
    sessionId: 1,
    platform: 'WEB',
    deviceLabel: 'Chrome · macOS',
    lastUsedAt: '2026-07-18T14:30:00',
    current: true,
  },
  {
    sessionId: 2,
    platform: 'IOS',
    deviceLabel: 'iPhone 15',
    lastUsedAt: '2026-07-17T20:00:00',
    current: false,
  },
];

// 로그아웃 후 이동은 window.location.replace(하드 이동)다 — jsdom 은 Location 을 재정의할 수 없어 전역을 스텁한다.
const hardReplaceSpy = vi.fn();
beforeAll(() => vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy }));
afterAll(() => vi.unstubAllGlobals());

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  useAuthStore.setState({ status: 'authenticated', user: null });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
  registerConnectivityAdapter(null);
  replaceSpy.mockReset();
    hardReplaceSpy.mockClear();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});
afterAll(() => server.close());

function stubSessions(sessions: MySession[]) {
  server.use(
    http.get(`${BASE}/users/me/sessions`, () =>
      HttpResponse.json({ ok: true, data: sessions, message: null }),
    ),
  );
}

// 실제 화면처럼 세션이 정리되면 카드가 먼저 내려간다(/me 가드).
function GuardedSessionListCard() {
  const status = useAuthStore((state) => state.status);
  return status === 'unauthenticated' ? null : <SessionListCard userId={1} />;
}

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <GuardedSessionListCard />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('SessionListCard', () => {
  it('현재 기기엔 배지만, 다른 기기엔 로그아웃 버튼을 보여준다', async () => {
    stubSessions(SESSIONS);
    renderCard();

    expect(await screen.findByText('iPhone 15')).toBeInTheDocument();
    expect(screen.getByText('Chrome · macOS')).toBeInTheDocument();
    expect(screen.getByText('현재 기기')).toBeInTheDocument();
    // 다른 기기(1개)만 개별 로그아웃 버튼을 가진다 — 현재 기기 행에는 없다.
    expect(screen.getAllByRole('button', { name: '로그아웃' })).toHaveLength(1);
  });

  it('다른 기기 로그아웃 시 DELETE 를 호출하고 목록에서 사라진다', async () => {
    let currentSessions = [...SESSIONS];
    let deletedId: string | null = null;
    server.use(
      http.get(`${BASE}/users/me/sessions`, () =>
        HttpResponse.json({ ok: true, data: currentSessions, message: null }),
      ),
      http.delete(`${BASE}/users/me/sessions/:id`, ({ params }) => {
        deletedId = String(params.id);
        currentSessions = currentSessions.filter((s) => String(s.sessionId) !== params.id);
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderCard();

    await screen.findByText('iPhone 15');
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '로그아웃' }),
    );

    await waitFor(() => expect(deletedId).toBe('2'));
    await waitFor(() => expect(screen.queryByText('iPhone 15')).not.toBeInTheDocument());
    expect(await screen.findByText('해당 기기에서 로그아웃했어요.')).toBeInTheDocument();
  });

  it('전체 로그아웃 시 DELETE 세션 전체 호출 + 세션을 비우고 홈으로 이동한다', async () => {
    let logoutAllCalled = false;
    stubSessions(SESSIONS);
    server.use(
      http.delete(`${BASE}/users/me/sessions`, () => {
        logoutAllCalled = true;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
    window.localStorage.setItem('duing.kakao.used', '1');
    const user = userEvent.setup();
    renderCard();

    await screen.findByText('iPhone 15');
    await user.click(screen.getByRole('button', { name: '모든 기기에서 로그아웃' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '모두 로그아웃' }),
    );

    await waitFor(() => expect(logoutAllCalled).toBe(true));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('unauthenticated'));
    expect(useAuthStore.getState().isLoggingOut).toBe(false);
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/'));
    // 문서를 새로 열므로 카카오 안내는 다음 문서로 넘긴다.
    expect(window.sessionStorage.getItem('duing.kakao.logout-notice')).toBe('1');
    window.sessionStorage.clear();
    vi.unstubAllEnvs();
  });

  it('deviceLabel 이 없으면 플랫폼 한글 라벨로 표시한다', async () => {
    stubSessions([
      {
        sessionId: 9,
        platform: 'UNKNOWN',
        deviceLabel: null,
        lastUsedAt: '2026-07-18T14:30:00',
        current: true,
      },
    ]);
    renderCard();

    expect(await screen.findByText('기타')).toBeInTheDocument();
  });

  // 세션 폐기 실패는 사유마다 사용자가 해야 할 일이 다르다 — 이미 만료된 세션이면 목록을 새로고침하면
  // 되고, 권한 문제면 재시도해도 계속 실패한다. 일반 문구로 덮으면 그 구분이 사라진다.
  it('기기 로그아웃이 실패하면 서버가 준 사유를 그대로 보여준다', async () => {
    stubSessions(SESSIONS);
    server.use(
      http.delete(`${BASE}/users/me/sessions/2`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '이미 만료된 세션입니다.' },
          { status: 404 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: '로그아웃' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '로그아웃' }),
    );

    expect(await screen.findByText('이미 만료된 세션입니다.')).toBeInTheDocument();
    expect(
      screen.queryByText('기기를 로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.'),
    ).not.toBeInTheDocument();
  });

  it('전체 로그아웃이 실패하면 서버가 준 사유를 그대로 보여준다', async () => {
    stubSessions(SESSIONS);
    server.use(
      http.delete(`${BASE}/users/me/sessions`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
          { status: 429 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: /모든 기기에서 로그아웃/ }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '모두 로그아웃' }),
    );

    expect(
      await screen.findByText('요청이 너무 많습니다. 잠시 후 다시 시도해주세요.'),
    ).toBeInTheDocument();
    expect(useAuthStore.getState().isLoggingOut).toBe(false);
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  // 서버 응답이 아닌 실패(네트워크 끊김 등)에는 보여줄 서버 문구가 없다 — 그때만 기본 안내로 떨어진다.
  it('서버 응답이 아닌 실패에는 기본 안내로 떨어진다', async () => {
    stubSessions(SESSIONS);
    server.use(http.delete(`${BASE}/users/me/sessions/2`, () => HttpResponse.error()));
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: '로그아웃' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '로그아웃' }),
    );

    expect(await screen.findByText(/로그아웃하지 못했어요|인터넷 연결을 확인해주세요/)).toBeInTheDocument();
  });

  // 다른 탭 때문에 막힌 폐기는 서버에 닿지 않았다 — 막힌 문서에 고정된 첫 문구('로그아웃되었어요' 포함) 대신 못 했다고 알린다.
  it.each<[string, string, string, false | string, string]>([
    ['기기 로그아웃 — 계정 전환으로 막힘', '로그아웃', '로그아웃', SWITCHED_TEXT, LOGOUT_BLOCKED_TEXT],
    ['기기 로그아웃 — 로그아웃·만료로 막힘', '로그아웃', '로그아웃', ENDED_TEXT, LOGOUT_BLOCKED_TEXT],
    ['기기 로그아웃 — 진짜 오프라인', '로그아웃', '로그아웃', false, '인터넷 연결을 확인해주세요.'],
    ['전체 로그아웃 — 계정 전환으로 막힘', '모든 기기에서 로그아웃', '모두 로그아웃', SWITCHED_TEXT, LOGOUT_BLOCKED_TEXT],
    ['전체 로그아웃 — 로그아웃·만료로 막힘', '모든 기기에서 로그아웃', '모두 로그아웃', ENDED_TEXT, LOGOUT_BLOCKED_TEXT],
    ['전체 로그아웃 — 진짜 오프라인', '모든 기기에서 로그아웃', '모두 로그아웃', false, '인터넷 연결을 확인해주세요.'],
  ])('%s', async (_label, triggerName, confirmName, adapterVerdict, expectedToast) => {
    stubSessions(SESSIONS);
    // 기본 시간(5초)을 흘려 토스트가 남는지 본다 — 실제 시간도 흐르게 둬 userEvent·findBy 대기는 그대로 돈다.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderCard();
    const trigger = await screen.findByRole('button', { name: triggerName });

    // 목록을 받은 뒤 막는다 — 폐기 요청만 막힘 문구(또는 오프라인)로 실패한다.
    registerConnectivityAdapter(() => adapterVerdict);
    await user.click(trigger);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: confirmName }));

    expect(await screen.findByText(expectedToast)).toBeInTheDocument();
    expect(screen.queryByText(ENDED_TEXT)).toBeNull();
    expect(hardReplaceSpy).not.toHaveBeenCalled();
    // 막혔으면 닫을 때까지 남고(공용 기기에서 '못 했다' 가 사라지지 않게), 막히지 않은 실패는 기본 시간 뒤 닫힌다.
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.queryAllByText(expectedToast)).toHaveLength(expectedToast === LOGOUT_BLOCKED_TEXT ? 1 : 0);
  });

  // 로그아웃은 되돌릴 수 없다 — 누른 즉시 요청이 나가지 않고 확인 모달을 한 단계 거친다.
  it('모든 기기에서 로그아웃은 확인 후에만 요청한다', async () => {
    let logoutAllCalled = false;
    stubSessions(SESSIONS);
    server.use(
      http.delete(`${BASE}/users/me/sessions`, () => {
        logoutAllCalled = true;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: '모든 기기에서 로그아웃' }));
    const dialog = screen.getByRole('dialog', { name: '모든 기기에서 로그아웃할까요?' });
    // 전체 로그아웃은 현재 기기까지 끊는다 — 설명이 그 사실을 감추면 안 된다.
    expect(
      within(dialog).getByText('이 기기를 포함한 모든 기기에서 로그아웃돼요. 다시 로그인해야 해요.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(logoutAllCalled).toBe(false);

    await user.click(screen.getByRole('button', { name: '모든 기기에서 로그아웃' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '모두 로그아웃' }));
    await waitFor(() => expect(logoutAllCalled).toBe(true));
  });

  it('임시저장한 모집 글이 있으면 모든 기기 로그아웃 확인 창이 함께 지워진다고 알린다', async () => {
    window.localStorage.setItem('duing:recruitment-draft:1:7', '1');
    stubSessions(SESSIONS);
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: '모든 기기에서 로그아웃' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('임시저장한 모집 글도 지워져요.');
    window.localStorage.removeItem('duing:recruitment-draft:1:7');
  });

  it('개별 기기 로그아웃도 확인을 거친다', async () => {
    let revokedId: string | null = null;
    stubSessions(SESSIONS);
    server.use(
      http.delete(`${BASE}/users/me/sessions/:id`, ({ params }) => {
        revokedId = String(params.id);
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole('button', { name: '로그아웃' })); // 현재 기기가 아닌 행(iPhone 15) 하나뿐
    await user.click(
      within(screen.getByRole('dialog', { name: '이 기기에서 로그아웃할까요?' })).getByRole('button', {
        name: '로그아웃',
      }),
    );
    await waitFor(() => expect(revokedId).toBe('2'));
  });
});
