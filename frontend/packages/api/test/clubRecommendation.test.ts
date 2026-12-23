import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { createApiClient } from '../src/client';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const client = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

describe('clubs.recommend', () => {
  it('적은 문장을 보내고 추천과 남은 횟수를 받는다', async () => {
    let sentBody: unknown = null;
    const recommendation = { recommendations: [], remainingToday: 2 };
    server.use(
      http.post('*/clubs/ai-recommendations', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({ ok: true, data: recommendation, message: null });
      }),
    );

    const received = await client.clubs.recommend({ wish: '밤에 별 보러 가고 싶어요' });

    expect(sentBody).toEqual({ wish: '밤에 별 보러 가고 싶어요' });
    expect(received).toEqual(recommendation);
  });
});
