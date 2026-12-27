import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import type { UpsertDraftPayload } from '@duing/types';

import { createApiClient } from '../src/client';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const payloadOf = (text: string): UpsertDraftPayload => ({ answers: [{ questionId: 'q1', values: [text] }] });

describe('임시저장 keepalive', () => {
  it.each([
    ['요청하지 않으면 싣지 않는다', payloadOf('열정'), undefined, false],
    ['요청하면 싣는다', payloadOf('열정'), { keepalive: true }, true],
    // 글자 수(3만)는 64KB 안이지만 한글은 글자당 3바이트라 넘는다 — 브라우저가 거부하므로 빼고 보낸다.
    ['본문이 64KB 를 넘으면 요청해도 뺀다', payloadOf('가'.repeat(30_000)), { keepalive: true }, false],
  ])('%s', async (_case, payload, options, expectedKeepalive) => {
    const receivedRequests: { keepalive: boolean; body: unknown }[] = [];
    server.use(
      http.put(`${BASE_URL}/recruitments/42/draft`, async ({ request }) => {
        receivedRequests.push({ keepalive: request.keepalive, body: await request.json() });
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await createApiClient({ baseUrl: BASE_URL }).drafts.upsert(42, payload, options);

    expect(receivedRequests).toEqual([{ keepalive: expectedKeepalive, body: payload }]);
  });
});
