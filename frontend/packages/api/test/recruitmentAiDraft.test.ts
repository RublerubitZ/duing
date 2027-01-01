import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { createApiClient } from '../src/client';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const client = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

describe('recruitments.createAiDraft', () => {
  it('모집 설정과 메모를 보내고 초안을 받는다', async () => {
    let sentBody: unknown = null;
    const draft = {
      content: '안내문이에요.',
      questionItems: [{ text: '동기', type: 'TEXT', required: true, choices: [] }],
    };
    server.use(
      http.post('*/leader/clubs/3/recruitments/ai-draft', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({ ok: true, data: draft, message: null });
      }),
    );

    const received = await client.recruitments.createAiDraft(3, {
      targetRole: 'OFFICER',
      useInterview: true,
      memo: '회계 담당',
    });

    expect(sentBody).toEqual({ targetRole: 'OFFICER', useInterview: true, memo: '회계 담당' });
    expect(received).toEqual(draft);
  });
});
