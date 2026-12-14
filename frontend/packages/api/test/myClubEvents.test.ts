import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { createApiClient } from '../src/client';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('내 동아리 일정 묶음 API 클라이언트', () => {
  it('from·to 를 쿼리로 실어 me/club-events 를 GET 하고 출처 동아리가 담긴 카드를 돌려준다', async () => {
    let hitRawUrl = '';
    const card = {
      id: 1,
      clubId: 7,
      clubName: '내 동아리',
      title: '정기모임',
      startAt: '2026-12-15T18:00:00',
      endAt: '2026-12-15T20:00:00',
      location: null,
    };
    server.use(
      http.get(`${BASE_URL}/me/club-events`, ({ request }) => {
        hitRawUrl = request.url;
        return HttpResponse.json({ ok: true, message: null, data: [card] });
      }),
    );

    const cards = await createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' }).clubEvents.listMine({
      from: '2026-12-01',
      to: '2026-12-31',
    });

    expect(cards).toEqual([card]);
    const hitUrl = new URL(hitRawUrl);
    expect(hitUrl.pathname).toBe('/api/v1/me/club-events');
    expect(hitUrl.searchParams.get('from')).toBe('2026-12-01');
    expect(hitUrl.searchParams.get('to')).toBe('2026-12-31');
  });
});
