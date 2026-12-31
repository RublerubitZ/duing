import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import type { MyClubRegistrationSummary, SubmitClubRegistrationPayload } from '@duing/types';

import { createApiClient } from '../src/client';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const collegePayload: SubmitClubRegistrationPayload = {
  name: '두잉 코딩',
  category: 'ACADEMIC',
  centralClub: false,
  division: null,
  college: 'IT_ENGINEERING',
  department: null,
  tagline: '코드로 함께 자라요',
  description: '매주 모여 코드를 써요',
  logoUrl: null,
  memberCount: 12,
  members: [],
  advisor: null,
  advisorConsentConfirmed: false,
  bylawsText: null,
  bylawsCoversMembership: false,
  bylawsCoversOfficers: false,
  bylawsCoversFinance: false,
  privacyConsent: true,
  provisionConsent: true,
  noticeConsent: true,
  sensitiveConsent: false,
};

const pendingSummary: MyClubRegistrationSummary = {
  registrationId: 5,
  clubId: 77,
  clubName: '두잉 코딩',
  centralClub: false,
  status: 'PENDING_APPROVAL',
  rejectionReason: null,
  submittedAt: '2026-12-20T01:00:00Z',
  reviewedAt: null,
};

describe('동아리 등록 신청 API 클라이언트', () => {
  it('이름 확인은 name 쿼리로 묻고 available 을 돌려준다', async () => {
    let requestedName: string | null = null;
    server.use(
      http.get(`${BASE_URL}/club-registrations/name-availability`, ({ request }) => {
        requestedName = new URL(request.url).searchParams.get('name');
        return HttpResponse.json({ ok: true, message: null, data: { available: false } });
      }),
    );

    await expect(apiClient.clubRegistrations.checkName('두잉 코딩')).resolves.toEqual({ available: false });
    expect(requestedName).toBe('두잉 코딩');
  });

  it('제출은 본문을 그대로 POST 하고 만들어진 clubId 를 돌려준다', async () => {
    const receivedBodies: unknown[] = [];
    server.use(
      http.post(`${BASE_URL}/club-registrations`, async ({ request }) => {
        receivedBodies.push(await request.json());
        return HttpResponse.json({ ok: true, message: null, data: { clubId: 77 } }, { status: 201 });
      }),
    );

    await expect(apiClient.clubRegistrations.submit(collegePayload)).resolves.toEqual({ clubId: 77 });
    expect(receivedBodies).toEqual([collegePayload]);
  });

  it('내 신청 요약이 없으면(200 + data:null) null 을, 있으면 요약을 돌려준다', async () => {
    server.use(http.get(`${BASE_URL}/me/club-registration`, () => HttpResponse.json({ ok: true, message: null, data: null })));
    await expect(apiClient.clubRegistrations.getMine()).resolves.toBeNull();

    server.use(
      http.get(`${BASE_URL}/me/club-registration`, () => HttpResponse.json({ ok: true, message: null, data: pendingSummary })),
    );
    await expect(apiClient.clubRegistrations.getMine()).resolves.toEqual(pendingSummary);
  });

  it('상세 조회는 me/club-registration/details 를 GET 하고 없으면 null 이다', async () => {
    server.use(
      http.get(`${BASE_URL}/me/club-registration/details`, () => HttpResponse.json({ ok: true, message: null, data: null })),
    );
    await expect(apiClient.clubRegistrations.getMineDetails()).resolves.toBeNull();
  });

  it('취소는 me/club-registration 을 DELETE 한다(204)', async () => {
    let deleteCount = 0;
    server.use(
      http.delete(`${BASE_URL}/me/club-registration`, () => {
        deleteCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(apiClient.clubRegistrations.cancel()).resolves.toBeUndefined();
    expect(deleteCount).toBe(1);
  });
});
