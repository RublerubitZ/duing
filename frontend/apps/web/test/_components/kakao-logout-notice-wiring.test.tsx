import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

const API_BASE_URL = 'http://localhost:8080/api/v1';
// providers 를 불러오면 부팅 선점 요청이 나간다 — 로그아웃한 뒤의 문서라 401 로 답한다.
const server = setupServer(
  http.all(`${API_BASE_URL}/*`, () =>
    HttpResponse.json({ ok: false, data: null, message: '로그인이 필요합니다.' }, { status: 401 }),
  ),
);

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
  window.sessionStorage.clear();
});

it('로그아웃하고 새로 열린 문서에서 전역 providers 가 카카오 안내를 띄운다', async () => {
  vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', API_BASE_URL);
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
  window.sessionStorage.setItem('duing.kakao.logout-notice', '1');
  const { Providers } = await import('@/app/providers');

  render(<Providers>본문</Providers>);

  expect(await screen.findByText(/공용 PC라면 카카오 계정에서도 로그아웃해 주세요/)).toBeInTheDocument();
});
