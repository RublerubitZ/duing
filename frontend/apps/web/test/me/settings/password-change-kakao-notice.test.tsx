import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { User } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { PasswordChangeDialog } from '@/app/me/settings/_components/PasswordChangeDialog';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });
const CHANGE_NOTICE =
  '비밀번호를 바꾸면 카카오 연결이 해제됩니다. 다시 로그인할 때 카카오 버튼을 누르면 다시 연결할 수 있습니다.';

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
  useAuthStore.getState().setSession(MEMBER);
});

afterEach(() => {
  server.resetHandlers();
  vi.unstubAllEnvs();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});

// 조회 호출 수를 돌려준다 — "묻지 않는다"는 호출 수로 단언한다(핸들러가 없으면 MSW 는 그 요청만 실패시키고 테스트는 통과한다).
function serveKakaoLink(linked: boolean) {
  const statusRequests = { count: 0 };
  server.use(
    http.get(`${BASE}/users/me`, () => HttpResponse.json({ ok: true, data: MEMBER, message: null })),
    http.get(`${BASE}/users/me/kakao-link`, () => {
      statusRequests.count += 1;
      return HttpResponse.json({
        ok: true,
        data: { linked, linkedAt: linked ? '2026-12-18T01:00:00Z' : null },
        message: null,
      });
    }),
  );
  return statusRequests;
}

function renderDialog() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <PasswordChangeDialog open onClose={() => {}} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('비밀번호 변경 창의 카카오 안내', () => {
  it('카카오를 연결한 회원에게는 비밀번호를 바꾸면 연결이 해제된다고 알린다', async () => {
    serveKakaoLink(true);

    renderDialog();

    expect(await screen.findByText(CHANGE_NOTICE)).toBeInTheDocument();
  });

  it('카카오를 연결하지 않은 회원에게는 알리지 않는다', async () => {
    serveKakaoLink(false);

    renderDialog();

    expect(await screen.findByRole('button', { name: '변경하기' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(CHANGE_NOTICE)).not.toBeInTheDocument();
  });

  it('카카오 로그인이 꺼져 있으면 연결 상태를 묻지도 않는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');
    const statusRequests = serveKakaoLink(true);

    renderDialog();

    expect(await screen.findByRole('button', { name: '변경하기' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(statusRequests.count).toBe(0);
    expect(screen.queryByText(CHANGE_NOTICE)).not.toBeInTheDocument();
  });
});
