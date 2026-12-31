import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@duing/api';

import {
  KAKAO_FAILED_MESSAGE,
  clearKakaoLinkTicket,
  consumeKakaoAttempt,
  isKakaoLoginEnabled,
  kakaoErrorMessage,
  kakaoLinkNotice,
  readKakaoLinkTicket,
  saveKakaoLinkTicket,
  startKakaoAuthorization,
  takeKakaoCallbackParams,
} from '@/app/_lib/kakaoLogin';

const STATE_KEY_PREFIX = 'duing.kakao.state.';
const assignSpy = vi.fn();

function storedStateKeys(): string[] {
  return Object.keys(window.localStorage).filter((key) => key.startsWith(STATE_KEY_PREFIX));
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
  vi.stubGlobal('location', { ...window.location, assign: assignSpy });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  assignSpy.mockClear();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('카카오 로그인 켜짐 판정', () => {
  it('REST API 키가 있으면 켜져 있다', () => {
    expect(isKakaoLoginEnabled()).toBe(true);
  });

  it('키가 없거나 공백이면 꺼져 있다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');
    expect(isKakaoLoginEnabled()).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '   ');
    expect(isKakaoLoginEnabled()).toBe(false);
  });
});

describe('카카오 인가 시작', () => {
  it('시도 정보를 state 별로 저장하고 카카오 인가 주소로 이동한다', () => {
    const started = startKakaoAuthorization({ intent: 'login', next: '/apply/3', rememberMe: true });

    expect(started).toBe(true);
    const authorizeUrl = new URL(String(assignSpy.mock.calls[0]?.[0]));
    expect(`${authorizeUrl.origin}${authorizeUrl.pathname}`).toBe('https://kauth.kakao.com/oauth/authorize');
    expect(authorizeUrl.searchParams.get('client_id')).toBe('test-rest-api-key');
    expect(authorizeUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizeUrl.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/login/kakao/callback`);
    const state = authorizeUrl.searchParams.get('state');
    expect(state).toBeTruthy();
    expect(consumeKakaoAttempt(state)).toMatchObject({ intent: 'login', next: '/apply/3', rememberMe: true });
  });

  it('여러 번 시작해도 서로의 시도 정보를 덮지 않는다', () => {
    startKakaoAuthorization({ intent: 'login', next: null, rememberMe: false });
    startKakaoAuthorization({ intent: 'link', next: null, rememberMe: false });

    expect(storedStateKeys()).toHaveLength(2);
  });

  it('시작할 때 10분이 지난 옛 시도 정보를 치운다', () => {
    window.localStorage.setItem(
      `${STATE_KEY_PREFIX}old`,
      JSON.stringify({ intent: 'login', next: null, rememberMe: false, createdAt: Date.now() - 11 * 60 * 1000 }),
    );
    window.localStorage.setItem(`${STATE_KEY_PREFIX}broken`, 'not-json');

    startKakaoAuthorization({ intent: 'login', next: null, rememberMe: false });

    expect(storedStateKeys()).toHaveLength(1);
    expect(window.localStorage.getItem(`${STATE_KEY_PREFIX}old`)).toBeNull();
  });

  it('꺼져 있으면 아무것도 하지 않는다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');

    expect(startKakaoAuthorization({ intent: 'login', next: null, rememberMe: false })).toBe(false);
    expect(assignSpy).not.toHaveBeenCalled();
    expect(storedStateKeys()).toHaveLength(0);
  });
});

describe('돌아온 시도 대조', () => {
  function storeAttempt(state: string, createdAt: number) {
    window.localStorage.setItem(
      `${STATE_KEY_PREFIX}${state}`,
      JSON.stringify({ intent: 'link', next: null, rememberMe: false, createdAt }),
    );
  }

  it('저장한 state 와 같으면 시도 정보를 돌려주고 지운다 — 한 번만 쓸 수 있다', () => {
    storeAttempt('state-1', Date.now());

    expect(consumeKakaoAttempt('state-1')).toMatchObject({ intent: 'link' });
    expect(consumeKakaoAttempt('state-1')).toBeNull();
  });

  it('모르는 state·빈 state 는 없는 것으로 본다', () => {
    storeAttempt('state-1', Date.now());

    expect(consumeKakaoAttempt('state-other')).toBeNull();
    expect(consumeKakaoAttempt(null)).toBeNull();
    expect(consumeKakaoAttempt('')).toBeNull();
  });

  it('10분이 지난 시도는 없는 것으로 보고 지운다', () => {
    const startedAt = Date.now();
    storeAttempt('state-1', startedAt);

    expect(consumeKakaoAttempt('state-1', startedAt + 10 * 60 * 1000 + 1)).toBeNull();
    expect(storedStateKeys()).toHaveLength(0);
  });

  it('모양이 깨진 저장값은 없는 것으로 본다', () => {
    window.localStorage.setItem(`${STATE_KEY_PREFIX}state-1`, JSON.stringify({ intent: 'steal' }));

    expect(consumeKakaoAttempt('state-1')).toBeNull();
  });
});

describe('콜백 주소 읽기', () => {
  it('code·state·error 를 읽고 주소에서 지운다', () => {
    window.history.replaceState(null, '', '/login/kakao/callback?code=abc&state=xyz');
    vi.unstubAllGlobals();

    expect(takeKakaoCallbackParams()).toEqual({ code: 'abc', state: 'xyz', error: null });
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe('/login/kakao/callback');
  });
});

describe('연결 증표 보관', () => {
  it('저장한 증표와 닉네임을 다시 읽고, 지우면 없다', () => {
    saveKakaoLinkTicket({ linkTicket: 'ticket-1', kakaoNickname: '홍길동' });

    expect(readKakaoLinkTicket()).toEqual({ linkTicket: 'ticket-1', kakaoNickname: '홍길동' });

    clearKakaoLinkTicket();
    expect(readKakaoLinkTicket()).toBeNull();
  });

  it('모양이 깨진 저장값은 없는 것으로 본다', () => {
    window.sessionStorage.setItem('duing.kakao.link-ticket', '{"linkTicket":""}');

    expect(readKakaoLinkTicket()).toBeNull();
  });
});

describe('연결 안내 문구', () => {
  it('닉네임이 있으면 어떤 카카오 계정인지 보여 준다', () => {
    expect(kakaoLinkNotice('홍길동')).toBe(
      "카카오 계정 '홍길동'을(를) 연결합니다. 본인 계정이 맞는지 확인해 주세요.",
    );
  });

  it('닉네임이 없으면 지금 브라우저의 카카오 계정이 연결된다고 알린다', () => {
    expect(kakaoLinkNotice(null)).toBe('지금 이 브라우저에 로그인된 카카오 계정이 연결됩니다.');
  });
});

describe('오류 문구', () => {
  it.each([
    ['KAKAO_AUTH_FAILED', 400, '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.'],
    ['KAKAO_PROVIDER_UNAVAILABLE', 502, '카카오와 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'],
    ['KAKAO_LOGIN_DISABLED', 503, '지금은 카카오 로그인을 쓸 수 없습니다.'],
    ['KAKAO_RATE_LIMITED', 429, '요청이 많습니다. 잠시 뒤 다시 시도해 주세요.'],
    ['KAKAO_LINK_TICKET_INVALID', 400, '시간이 지났습니다. 카카오 로그인을 다시 시도해 주세요.'],
    ['INVALID_CURRENT_PASSWORD', 400, '현재 비밀번호가 맞지 않습니다.'],
    ['KAKAO_ACCOUNT_ALREADY_LINKED', 409, '이미 다른 계정에 연결된 카카오 계정입니다.'],
    [
      'KAKAO_LINK_EXISTS',
      409,
      '이미 다른 카카오 계정이 연결돼 있습니다. 설정에서 해제한 뒤 다시 연결해 주세요.',
    ],
  ])('%s 는 정해진 문구로 안내한다', (code, status, expectedMessage) => {
    expect(kakaoErrorMessage(new ApiError(status, '서버 문구', undefined, code))).toBe(expectedMessage);
  });

  it('이용 정지(403)와 비밀번호 시도 과다(429)는 서버가 준 안내를 그대로 보인다', () => {
    expect(kakaoErrorMessage(new ApiError(403, '이용이 정지된 계정입니다. 사유: 규정 위반', undefined, 'ACCOUNT_SUSPENDED')))
      .toBe('이용이 정지된 계정입니다. 사유: 규정 위반');
    expect(kakaoErrorMessage(new ApiError(429, '비밀번호 확인 시도가 너무 많습니다.'))).toBe(
      '비밀번호 확인 시도가 너무 많습니다.',
    );
  });

  it('비밀번호 오입력으로 잠긴 계정(429, code 없음)은 서버가 준 계정 잠금 안내를 그대로 보인다', () => {
    // 계정 잠금은 서버가 code 없는 429 로 거절한다 — 비밀번호 시도 과다와 같은 분기를 탄다.
    const lockedMessage = '로그인 시도가 너무 많아 계정이 일시적으로 잠겼습니다. 잠시 후 다시 시도해주세요.';
    expect(kakaoErrorMessage(new ApiError(429, lockedMessage))).toBe(lockedMessage);
  });

  it('타임아웃·오프라인은 이미 정리된 문구를 그대로 보인다', () => {
    expect(kakaoErrorMessage(new ApiError(0, '인터넷 연결을 확인해주세요.', undefined, 'NETWORK'))).toBe(
      '인터넷 연결을 확인해주세요.',
    );
  });

  it('그 밖의 오류는 다시 시도해 달라고 안내한다', () => {
    expect(kakaoErrorMessage(new ApiError(500, 'Internal Server Error'))).toBe(KAKAO_FAILED_MESSAGE);
    expect(kakaoErrorMessage(new Error('boom'))).toBe(KAKAO_FAILED_MESSAGE);
  });
});
