import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { createApiClient } from '../src/client';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function cookieClient() {
  return createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' });
}

describe('관리자 회원 API 클라이언트', () => {
  it('강제 로그아웃은 대상 userId 로 force-logout 을 POST 한다', async () => {
    let hitPath = '';
    let hitMethod = '';
    server.use(
      http.post(`${BASE_URL}/admin/users/:userId/force-logout`, ({ params, request }) => {
        hitPath = String(params.userId);
        hitMethod = request.method;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );

    await cookieClient().admin.users.forceLogout(42);

    expect(hitMethod).toBe('POST');
    expect(hitPath).toBe('42');
  });

  it('역할 변경은 대상 userId 의 role 로 새 역할을 PATCH 한다', async () => {
    let hitPath = '';
    let hitMethod = '';
    let hitBody: unknown = null;
    server.use(
      http.patch(`${BASE_URL}/admin/users/:userId/role`, async ({ params, request }) => {
        hitPath = String(params.userId);
        hitMethod = request.method;
        hitBody = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await cookieClient().admin.users.changeRole(42, { role: 'ADMIN' });

    expect(hitMethod).toBe('PATCH');
    expect(hitPath).toBe('42');
    expect(hitBody).toEqual({ role: 'ADMIN' });
  });

  it('회원 검색은 role 필터를 질의 문자열로 보낸다', async () => {
    let hitRole: string | null = null;
    server.use(
      http.get(`${BASE_URL}/admin/users`, ({ request }) => {
        hitRole = new URL(request.url).searchParams.get('role');
        return HttpResponse.json({
          ok: true,
          message: null,
          data: { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false },
        });
      }),
    );

    await cookieClient().admin.users.search({ role: 'ADMIN', page: 0, size: 20 });

    expect(hitRole).toBe('ADMIN');
  });
});
