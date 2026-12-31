import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import type { AdminClubRegistration } from '@duing/types';

import { createApiClient } from '../src/client';
import { ApiError } from '../src/http';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const client = () => createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' });

const REGISTRATION: AdminClubRegistration = {
  registrationId: 31,
  clubId: 7,
  requester: { id: 10, name: '이신청', studentId: '20240001' },
  centralClub: false,
  memberCount: 6,
  minMembersRequired: 1,
  members: null,
  advisor: null,
  detailsUnavailable: false,
  purged: false,
  advisorConsentConfirmed: false,
  bylawsText: null,
  bylawsCoversMembership: false,
  bylawsCoversOfficers: false,
  bylawsCoversFinance: false,
  sensitiveConsent: false,
  requirementChecks: [
    { key: 'MEMBERS', result: 'MET' },
    // 단과대(centralClub false) — 서버는 임원·지도교수·회칙을 늘 선택(NOT_REQUIRED)으로 낸다.
    { key: 'OFFICERS', result: 'NOT_REQUIRED' },
    { key: 'ADVISOR', result: 'NOT_REQUIRED' },
    { key: 'BYLAWS', result: 'NOT_REQUIRED' },
  ],
  consentedAt: '2026-12-28T01:00:00Z',
  reviewedAt: null,
  purgedAt: null,
  purgeScheduledAt: null,
};

describe('총동연 동아리 등록 신청 자료 API 클라이언트', () => {
  it('동아리 경로의 registration 을 GET 하고 신청 자료를 그대로 돌려준다', async () => {
    let requestMethod = '';
    server.use(
      http.get(`${BASE_URL}/admin/clubs/7/registration`, ({ request }) => {
        requestMethod = request.method;
        return HttpResponse.json({ ok: true, message: null, data: REGISTRATION });
      }),
    );

    const registration = await client().admin.clubs.getRegistration(7);

    expect(requestMethod).toBe('GET');
    expect(registration).toEqual(REGISTRATION);
  });

  it('학생 신청이 아닌 동아리는 200 + data null 을 null 로 돌려준다(오류가 아니다)', async () => {
    server.use(
      http.get(`${BASE_URL}/admin/clubs/7/registration`, () =>
        HttpResponse.json({ ok: true, message: null, data: null }),
      ),
    );

    await expect(client().admin.clubs.getRegistration(7)).resolves.toBeNull();
  });

  it('동아리가 없거나 삭제됐으면 404 ApiError 로 끝난다', async () => {
    server.use(
      http.get(`${BASE_URL}/admin/clubs/7/registration`, () =>
        HttpResponse.json({ ok: false, message: '동아리를 찾을 수 없습니다.', data: null }, { status: 404 }),
      ),
    );

    await expect(client().admin.clubs.getRegistration(7)).rejects.toMatchObject({ status: 404 });
    await expect(client().admin.clubs.getRegistration(7)).rejects.toBeInstanceOf(ApiError);
  });
});
