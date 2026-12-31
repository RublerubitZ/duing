import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

import { ApiError } from '../src/http';
import { createApiClient, isWebLoginRequest } from '../src/client';

import type { User } from '@duing/types';

const BASE_URL = 'http://localhost:8080/api/v1';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const MEMBER: User = {
  id: 7,
  studentId: '20261234',
  name: '테스터',
  phone: '010-0000-0000',
  grade: 'FRESHMAN',
  role: 'STUDENT',
};

function cookieClient() {
  return createApiClient({ baseUrl: BASE_URL, authTransport: 'cookie' });
}

describe('카카오 로그인 API 클라이언트', () => {
  it('인가 코드와 로그인 유지 여부를 보내고 연결된 회원을 받는다', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post(`${BASE_URL}/auth/web/kakao/login`, async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({
          ok: true,
          data: { linked: true, user: MEMBER, linkTicket: null, kakaoNickname: null },
          message: null,
        });
      }),
    );

    const result = await cookieClient().auth.kakaoLogin({ code: 'kakao-code', rememberMe: true });

    expect(sentBody).toEqual({ code: 'kakao-code', rememberMe: true });
    expect(result.linked).toBe(true);
    expect(result.user?.studentId).toBe('20261234');
  });

  it('연결되지 않은 카카오 계정이면 연결 증표와 닉네임을 받는다', async () => {
    server.use(
      http.post(`${BASE_URL}/auth/web/kakao/login`, () =>
        HttpResponse.json({
          ok: true,
          data: { linked: false, user: null, linkTicket: 'ticket-1', kakaoNickname: '홍길동' },
          message: null,
        }),
      ),
    );

    const result = await cookieClient().auth.kakaoLogin({ code: 'kakao-code' });

    expect(result).toEqual({ linked: false, user: null, linkTicket: 'ticket-1', kakaoNickname: '홍길동' });
  });

  it('카카오 로그인의 401 은 세션 갱신을 부르지 않고 그대로 실패한다', async () => {
    // 갱신 호출 수를 직접 센다 — 핸들러가 없으면 MSW 는 그 요청만 실패시키고, 클라이언트가 그 실패를 삼켜 테스트가 통과해 버린다.
    let refreshCalls = 0;
    server.use(
      http.post(`${BASE_URL}/auth/web/kakao/login`, () =>
        HttpResponse.json({ ok: false, data: null, message: '인증이 필요합니다.' }, { status: 401 }),
      ),
      http.post(`${BASE_URL}/auth/web/refresh`, () => {
        refreshCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(cookieClient().auth.kakaoLogin({ code: 'kakao-code' })).rejects.toBeInstanceOf(ApiError);
    expect(refreshCalls).toBe(0);
  });

  it('서버가 준 오류 코드를 그대로 싣는다', async () => {
    server.use(
      http.post(`${BASE_URL}/auth/web/kakao/login`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '카카오와 연결하지 못했습니다.', code: 'KAKAO_PROVIDER_UNAVAILABLE' },
          { status: 502 },
        ),
      ),
    );

    await expect(cookieClient().auth.kakaoLogin({ code: 'kakao-code' })).rejects.toMatchObject({
      status: 502,
      code: 'KAKAO_PROVIDER_UNAVAILABLE',
    });
  });

  it('증표 발급은 인가 코드만 보낸다', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post(`${BASE_URL}/auth/kakao/link-ticket`, async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({
          ok: true,
          data: { linkTicket: 'ticket-2', kakaoNickname: null },
          message: null,
        });
      }),
    );

    const linkTicket = await cookieClient().auth.issueKakaoLinkTicket('kakao-code');

    expect(sentBody).toEqual({ code: 'kakao-code' });
    expect(linkTicket).toEqual({ linkTicket: 'ticket-2', kakaoNickname: null });
  });

  it('연결은 증표와 현재 비밀번호를 보낸다', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post(`${BASE_URL}/users/me/kakao-link`, async ({ request }) => {
        sentBody = await request.json();
        return new HttpResponse(null, { status: 201 });
      }),
    );

    await cookieClient().users.linkKakao({ linkTicket: 'ticket-1', currentPassword: 'Abcd1234!' });

    expect(sentBody).toEqual({ linkTicket: 'ticket-1', currentPassword: 'Abcd1234!' });
  });

  it('연결 상태를 조회한다', async () => {
    server.use(
      http.get(`${BASE_URL}/users/me/kakao-link`, () =>
        HttpResponse.json({
          ok: true,
          data: { linked: true, linkedAt: '2026-12-18T01:00:00Z' },
          message: null,
        }),
      ),
    );

    expect(await cookieClient().users.kakaoLink()).toEqual({ linked: true, linkedAt: '2026-12-18T01:00:00Z' });
  });

  it('연결을 해제한다', async () => {
    let unlinkRequested = false;
    server.use(
      http.delete(`${BASE_URL}/users/me/kakao-link`, () => {
        unlinkRequested = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await cookieClient().users.unlinkKakao();

    expect(unlinkRequested).toBe(true);
  });
});

describe('로그인 요청 판정', () => {
  it('학번 로그인·카카오 로그인·증표 발급을 로그인 요청으로 본다', () => {
    for (const path of ['/auth/web/login', '/auth/web/kakao/login', '/auth/kakao/link-ticket']) {
      expect(isWebLoginRequest(new Request(`${BASE_URL}${path}`, { method: 'POST' }))).toBe(true);
    }
  });

  it('다른 요청은 로그인 요청이 아니다', () => {
    expect(isWebLoginRequest(new Request(`${BASE_URL}/users/me/kakao-link`, { method: 'POST' }))).toBe(false);
    expect(isWebLoginRequest(new Request(`${BASE_URL}/auth/web/kakao/login`, { method: 'GET' }))).toBe(false);
  });
});
