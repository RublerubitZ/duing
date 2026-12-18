// 저장소에서 읽은 값의 모양 확인에만 쓴다(as 단언 대신) — 폼·API 스키마가 아니라 packages/schemas 에 두지 않는다.
import { z } from 'zod';

import { ApiError } from '@duing/api';

/**
 * 카카오 로그인의 브라우저 쪽 공통부 — 켜짐 판정, 인가 주소, 시도(state)·연결 증표 보관, 문구.
 *
 * 카카오 SDK 는 쓰지 않는다. 브라우저는 카카오 인가 주소로 이동만 하고, 돌아온 인가 코드는 서버가 카카오에 확인한다.
 */

export const KAKAO_CALLBACK_PATH = '/login/kakao/callback';

const KAKAO_AUTHORIZE_URL = 'https://kauth.kakao.com/oauth/authorize';
// state 를 localStorage 에 두는 이유: 모바일에서 카카오톡 앱을 다녀오며 같은 브라우저의 다른 탭으로 돌아와도 읽히게 한다.
// state 별 키라 여러 탭에서 동시에 시작해도 서로 덮지 않는다.
const STATE_KEY_PREFIX = 'duing.kakao.state.';
const LINK_TICKET_KEY = 'duing.kakao.link-ticket';
const ATTEMPT_LIFETIME_MS = 10 * 60 * 1000;

export const KAKAO_FAILED_MESSAGE = '카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.';
export const KAKAO_CANCELLED_MESSAGE = '카카오 로그인을 취소했습니다.';

const MESSAGE_BY_ERROR_CODE: Record<string, string> = {
  KAKAO_AUTH_FAILED: KAKAO_FAILED_MESSAGE,
  KAKAO_PROVIDER_UNAVAILABLE: '카카오와 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  KAKAO_LOGIN_DISABLED: '지금은 카카오 로그인을 쓸 수 없습니다.',
  KAKAO_RATE_LIMITED: '요청이 많습니다. 잠시 뒤 다시 시도해 주세요.',
  KAKAO_LINK_TICKET_INVALID: '시간이 지났습니다. 카카오 로그인을 다시 시도해 주세요.',
  INVALID_CURRENT_PASSWORD: '현재 비밀번호가 맞지 않습니다.',
  KAKAO_ACCOUNT_ALREADY_LINKED: '이미 다른 계정에 연결된 카카오 계정입니다.',
  KAKAO_LINK_EXISTS: '이미 다른 카카오 계정이 연결돼 있습니다. 설정에서 해제한 뒤 다시 연결해 주세요.',
};

const kakaoAttemptSchema = z.object({
  intent: z.enum(['login', 'link']),
  next: z.string().nullable(),
  rememberMe: z.boolean(),
  createdAt: z.number(),
});

const kakaoLinkTicketSchema = z.object({
  linkTicket: z.string().min(1),
  kakaoNickname: z.string().nullable(),
});

/** 카카오로 떠나기 전에 적어 두는 시도 정보. intent=login 은 로그인 화면, link 는 설정 화면에서 시작했다. */
export type KakaoAttempt = z.infer<typeof kakaoAttemptSchema>;
/** 연결 증표와, 어떤 카카오 계정인지 보여 줄 닉네임(없을 수 있다). 탭을 닫으면 사라진다. */
export type StoredKakaoLinkTicket = z.infer<typeof kakaoLinkTicketSchema>;
export type KakaoCallbackParams = { code: string | null; state: string | null; error: string | null };

function kakaoRestApiKey(): string | null {
  const restApiKey = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY?.trim();
  return restApiKey ? restApiKey : null;
}

/** 빌드에 REST API 키가 실렸는가. 꺼져 있으면 카카오 관련 화면 요소를 하나도 그리지 않는다. */
export function isKakaoLoginEnabled(): boolean {
  return kakaoRestApiKey() !== null;
}

function parseAttempt(storedValue: string | null): KakaoAttempt | null {
  if (storedValue === null) return null;
  try {
    const parsedAttempt = kakaoAttemptSchema.safeParse(JSON.parse(storedValue));
    return parsedAttempt.success ? parsedAttempt.data : null;
  } catch {
    return null;
  }
}

function isExpired(attempt: KakaoAttempt, now: number): boolean {
  return now - attempt.createdAt > ATTEMPT_LIFETIME_MS;
}

// 돌아오지 않은 시도(취소·창 닫기)의 키가 쌓이지 않게, 새로 시작할 때 지난 것과 깨진 것을 치운다.
function sweepStaleAttempts(now: number): void {
  const staleKeys = Object.keys(window.localStorage).filter((storageKey) => {
    if (!storageKey.startsWith(STATE_KEY_PREFIX)) return false;
    const attempt = parseAttempt(window.localStorage.getItem(storageKey));
    return attempt === null || isExpired(attempt, now);
  });
  for (const staleKey of staleKeys) window.localStorage.removeItem(staleKey);
}

/**
 * 시도 정보를 저장하고 카카오 인가 주소로 이동한다. 꺼져 있거나 저장소를 쓸 수 없으면(돌아와서 대조할 수 없다) false.
 * redirect_uri 는 지금 출처로 만든다 — 서버 설정값·카카오 콘솔 등록값과 같아야 한다.
 */
export function startKakaoAuthorization(attempt: Omit<KakaoAttempt, 'createdAt'>): boolean {
  const restApiKey = kakaoRestApiKey();
  if (restApiKey === null) return false;
  const now = Date.now();
  let state: string;
  try {
    // crypto.randomUUID 는 보안 컨텍스트(HTTPS·localhost)에만 있다 — 평문 HTTP 로 연 화면에서는 시작하지 못한다.
    state = crypto.randomUUID();
    sweepStaleAttempts(now);
    window.localStorage.setItem(`${STATE_KEY_PREFIX}${state}`, JSON.stringify({ ...attempt, createdAt: now }));
  } catch {
    return false;
  }
  const authorizeParams = new URLSearchParams({
    client_id: restApiKey,
    redirect_uri: `${window.location.origin}${KAKAO_CALLBACK_PATH}`,
    response_type: 'code',
    state,
  });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 카카오 인가 서버(KAKAO_AUTHORIZE_URL 상수, https 절대 주소)로만 떠나는 외부 이동이라 라우터를 쓸 수 없다.
  window.location.assign(`${KAKAO_AUTHORIZE_URL}?${authorizeParams.toString()}`);
  return true;
}

/** 콜백 주소의 값을 읽고 바로 지운다 — 인가 코드가 주소창·방문 기록에 남지 않게. */
export function takeKakaoCallbackParams(): KakaoCallbackParams {
  const callbackParams = new URLSearchParams(window.location.search);
  // state 자리에 null 을 넘긴다 — Next 가 자기 내부 state 를 채우고 라우터의 현재 주소도 함께 바꾼다.
  // window.history.state 를 그대로 넘기면 라우터는 옛 주소(code 포함)를 기억해 나중에 되살릴 수 있다.
  window.history.replaceState(null, '', window.location.pathname);
  return {
    code: callbackParams.get('code'),
    state: callbackParams.get('state'),
    error: callbackParams.get('error'),
  };
}

/** 돌아온 state 로 시도 정보를 찾아 지운다(일회용). 모르는 state·10분 경과·깨진 값은 null. */
export function consumeKakaoAttempt(state: string | null, now: number = Date.now()): KakaoAttempt | null {
  if (!state) return null;
  try {
    const stateKey = `${STATE_KEY_PREFIX}${state}`;
    const attempt = parseAttempt(window.localStorage.getItem(stateKey));
    window.localStorage.removeItem(stateKey);
    return attempt !== null && !isExpired(attempt, now) ? attempt : null;
  } catch {
    return null;
  }
}

export function saveKakaoLinkTicket(ticket: StoredKakaoLinkTicket): void {
  try {
    // 응답에 닉네임 칸이 빠져 undefined 면 JSON 에서 키가 사라져 읽을 때 거절된다 — null 로 맞춘다.
    window.sessionStorage.setItem(
      LINK_TICKET_KEY,
      JSON.stringify({ ...ticket, kakaoNickname: ticket.kakaoNickname ?? null }),
    );
  } catch {
    // 저장하지 못하면 연결 안내가 뜨지 않을 뿐이다 — 로그인은 그대로 된다.
  }
}

export function readKakaoLinkTicket(): StoredKakaoLinkTicket | null {
  try {
    const storedValue = window.sessionStorage.getItem(LINK_TICKET_KEY);
    if (storedValue === null) return null;
    const parsedTicket = kakaoLinkTicketSchema.safeParse(JSON.parse(storedValue));
    return parsedTicket.success ? parsedTicket.data : null;
  } catch {
    return null;
  }
}

export function clearKakaoLinkTicket(): void {
  try {
    window.sessionStorage.removeItem(LINK_TICKET_KEY);
  } catch {
    // 지우지 못해도 서버가 10분 뒤 증표를 거절한다.
  }
}

/**
 * 어떤 카카오 계정을 붙이는지 알리는 문구. 공용 PC 에 남은 남의 카카오 로그인이 내 계정에 붙는 것을 사용자가 알아채게 한다.
 * 닉네임 동의를 받지 못했으면 계정을 특정할 수 없어 일반 문구로 알린다.
 */
export function kakaoLinkNotice(kakaoNickname: string | null): string {
  return kakaoNickname
    ? `카카오 계정 '${kakaoNickname}'을(를) 연결합니다. 본인 계정이 맞는지 확인해 주세요.`
    : '지금 이 브라우저에 로그인된 카카오 계정이 연결됩니다.';
}

/** 카카오 로그인·연결 실패를 사용자 문구로 옮긴다. 상태 코드가 아니라 서버의 오류 코드로 고른다. */
export function kakaoErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return KAKAO_FAILED_MESSAGE;
  // 타임아웃·오프라인은 이미 사용자 문구로 정리돼 있다.
  if (error.code === 'TIMEOUT' || error.code === 'NETWORK') return error.message;
  const knownMessage = error.code === undefined ? undefined : MESSAGE_BY_ERROR_CODE[error.code];
  if (knownMessage !== undefined) return knownMessage;
  // 이용 정지(403)·비밀번호 시도 과다·계정 잠금(429, code 없음)은 서버가 사유별 안내를 준다(기존 로그인과 같다).
  if (error.status === 403 || error.status === 429) return error.message || KAKAO_FAILED_MESSAGE;
  return KAKAO_FAILED_MESSAGE;
}
