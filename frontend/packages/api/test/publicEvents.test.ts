import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { createApiClient } from '../src/client';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();
const client = createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('공개 행사 API 클라이언트', () => {
  it('목록은 from·to 를 쿼리로 싣고, 상세는 경로의 id 로 받는다', async () => {
    const hitUrls: string[] = [];
    server.use(
      http.get(`${BASE_URL}/public-events`, ({ request }) => {
        hitUrls.push(request.url);
        return HttpResponse.json({ ok: true, message: null, data: [] });
      }),
      http.get(`${BASE_URL}/public-events/5`, () =>
        HttpResponse.json({ ok: true, message: null, data: { id: 5, title: '정기공연' } }),
      ),
    );

    await client.publicEvents.list({ from: '2027-01-01', to: '2027-01-31' });
    const detail = await client.publicEvents.get(5);

    expect(new URL(hitUrls[0] ?? '').search).toBe('?from=2027-01-01&to=2027-01-31');
    expect(detail.title).toBe('정기공연');
  });

  it('총동연 삭제는 사유를 본문에 담아 POST 하고, 내리기·수정은 PATCH 다', async () => {
    const requests: { method: string; path: string; body: unknown }[] = [];
    const capture = async ({ request }: { request: Request }) => {
      requests.push({ method: request.method, path: new URL(request.url).pathname, body: await request.json() });
      return new HttpResponse(null, { status: 204 });
    };
    server.use(
      http.post(`${BASE_URL}/admin/public-events/5/delete`, capture),
      http.patch(`${BASE_URL}/admin/public-events/5/hidden`, capture),
      http.patch(`${BASE_URL}/admin/public-events/5`, capture),
    );

    await client.admin.publicEvents.remove(5, '중복 등록');
    await client.admin.publicEvents.changeHidden(5, { hidden: true, reason: '날짜 확인 필요' });
    await client.admin.publicEvents.edit(5, { title: '봄 정기공연', reason: '오타' });

    expect(requests).toEqual([
      { method: 'POST', path: '/api/v1/admin/public-events/5/delete', body: { reason: '중복 등록' } },
      { method: 'PATCH', path: '/api/v1/admin/public-events/5/hidden', body: { hidden: true, reason: '날짜 확인 필요' } },
      { method: 'PATCH', path: '/api/v1/admin/public-events/5', body: { title: '봄 정기공연', reason: '오타' } },
    ]);
  });
});
