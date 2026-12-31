'use client';

import { useEffect, useRef, useState } from 'react';

import { useKakaoLinkTicketMutation, useKakaoLoginMutation } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import {
  KAKAO_CANCELLED_MESSAGE,
  KAKAO_FAILED_MESSAGE,
  consumeKakaoAttempt,
  isKakaoLoginEnabled,
  kakaoErrorMessage,
  saveKakaoLinkTicket,
  takeKakaoCallbackParams,
  type KakaoAttempt,
  type KakaoCallbackParams,
} from '@/app/_lib/kakaoLogin';
import { recordLoginSuccess } from '@/app/_lib/loginSuccess';
import { toReturnRoute, toRoute } from '@/app/_lib/route';
import { ButtonSpinner } from '@/components/loading/Spinner';

// 부팅 세션 확인(/users/me → 필요하면 갱신 → 재시도)을 기다리는 한도. 요청 하나의 한도(10초)보다 넉넉히 둔다 —
// 느린 회선의 정상 흐름을 실패로 굳히지 않게. 넘으면 서버를 부르지 않고 다시 시도를 안내한다.
const SESSION_CHECK_WAIT_MS = 20_000;
const SETTINGS_PATH = '/me/settings';

type CallbackFailure = { message: string; backHref: string };

function loginHref(next: string | null, withLinkNotice: boolean): string {
  const loginParams = new URLSearchParams();
  if (withLinkNotice) loginParams.set('kakao', 'link');
  if (next !== null) loginParams.set('next', next);
  const query = loginParams.toString();
  return query ? `/login?${query}` : '/login';
}

// 실패했을 때 돌아갈 곳 — 시작한 화면이다. 시도 정보를 찾지 못했으면 로그인 화면.
function backHrefOf(attempt: KakaoAttempt | null): string {
  if (attempt === null) return '/login';
  return attempt.intent === 'link' ? SETTINGS_PATH : loginHref(toReturnRoute(attempt.next), false);
}

/**
 * 카카오가 돌려보낸 문서. 인가 코드를 서버에 넘겨 로그인하거나 연결 증표를 받는다.
 *
 * 순서가 중요하다(스펙 7.3):
 * 1. 주소의 code·state 를 읽고 바로 지운 뒤, state 로 시도 정보를 찾아 지운다 — 문서당 한 번(코드와 state 가 일회용이다).
 * 2. 부팅 세션 확인이 끝나 인증 상태가 확정될 때까지 기다린다. 기다리지 않으면 갱신 응답의 쿠키가
 *    카카오 로그인 응답의 쿠키를 덮는다 — 방금 받은 쿠키가 지워지거나, 옛 계정 쿠키가 다시 심긴다.
 * 3. 시작한 화면(intent)에 따라 카카오 로그인 또는 증표 발급을 부른다.
 */
export function KakaoCallbackPanel() {
  const isVerified = useAuthStore((state) => state.isVerified);
  const { mutateAsync: requestKakaoLogin } = useKakaoLoginMutation();
  const { mutateAsync: requestKakaoLinkTicket } = useKakaoLinkTicketMutation();
  const [failure, setFailure] = useState<CallbackFailure | null>(null);
  // ref 는 StrictMode 의 effect 재실행에도 남는다 — 주소·시도 정보를 한 번만 읽고, 서버를 한 번만 부른다.
  const arrivalRef = useRef<{ callbackParams: KakaoCallbackParams; attempt: KakaoAttempt | null } | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!isKakaoLoginEnabled()) {
      window.location.replace('/login');
      return;
    }
    // 인증 상태를 기다리는 동안에도 인가 코드와 state 가 남지 않게 먼저 읽고 지운다.
    if (arrivalRef.current === null) {
      const arrivedParams = takeKakaoCallbackParams();
      arrivalRef.current = { callbackParams: arrivedParams, attempt: consumeKakaoAttempt(arrivedParams.state) };
    }
    if (!isVerified || startedRef.current) return;
    startedRef.current = true;
    const { callbackParams, attempt } = arrivalRef.current;

    async function completeCallback(): Promise<void> {
      // 확정된 뒤의 값이다(isVerified). 화면 렌더가 아니라 한 번 읽는 판정이라 스토어에서 직접 읽는다.
      const isAuthenticated = useAuthStore.getState().status === 'authenticated';
      if (callbackParams.error !== null) {
        setFailure({
          message: callbackParams.error === 'access_denied' ? KAKAO_CANCELLED_MESSAGE : KAKAO_FAILED_MESSAGE,
          backHref: backHrefOf(attempt),
        });
        return;
      }
      if (attempt === null || callbackParams.code === null) {
        // 뒤로 가기로 다시 들어온 문서 — 이미 로그인돼 있으면 오류 화면을 보일 이유가 없다.
        if (isAuthenticated) {
          window.location.replace(toRoute('/me'));
          return;
        }
        setFailure({ message: KAKAO_FAILED_MESSAGE, backHref: backHrefOf(attempt) });
        return;
      }
      // next 는 저장소를 거쳐 온 값이다 — 내부 경로인지 다시 검증한다.
      const next = toReturnRoute(attempt.next);
      try {
        if (attempt.intent === 'link') {
          // 설정에서 시작한 연결은 세션을 만들지 않는 API 를 쓴다 — 그 카카오 계정이 다른 회원 것이어도 계정이 바뀌지 않는다.
          const linkTicket = await requestKakaoLinkTicket(callbackParams.code);
          saveKakaoLinkTicket(linkTicket);
          window.location.replace(
            isAuthenticated ? `${SETTINGS_PATH}?kakao=link` : loginHref(SETTINGS_PATH, true),
          );
          return;
        }
        const kakaoLoginResult = await requestKakaoLogin({
          code: callbackParams.code,
          rememberMe: attempt.rememberMe,
        });
        if (kakaoLoginResult.linked && kakaoLoginResult.user !== null) {
          recordLoginSuccess(kakaoLoginResult.user, { remember_me: attempt.rememberMe, method: 'kakao' });
          // 학번 로그인과 같은 이유로 문서 하드 이동이다 — 미들웨어를 새 쿠키로 다시 태우고 라우터 캐시를 버린다.
          window.location.replace(next ?? toRoute('/me'));
          return;
        }
        // 앞뒤가 안 맞는 응답(연결됐는데 회원 정보 없음 · 연결 안 됐는데 증표 없음)은 실패다 — 연결 안내로 보내지 않는다.
        if (kakaoLoginResult.linked || kakaoLoginResult.linkTicket === null) {
          setFailure({ message: KAKAO_FAILED_MESSAGE, backHref: backHrefOf(attempt) });
          return;
        }
        saveKakaoLinkTicket({
          linkTicket: kakaoLoginResult.linkTicket,
          kakaoNickname: kakaoLoginResult.kakaoNickname,
        });
        window.location.replace(loginHref(next, true));
      } catch (callbackError) {
        setFailure({ message: kakaoErrorMessage(callbackError), backHref: backHrefOf(attempt) });
      }
    }

    void completeCallback();
  }, [isVerified, requestKakaoLogin, requestKakaoLinkTicket]);

  useEffect(() => {
    if (isVerified) return undefined;
    const waitTimer = window.setTimeout(() => {
      if (startedRef.current) return;
      startedRef.current = true;
      setFailure({ message: KAKAO_FAILED_MESSAGE, backHref: backHrefOf(arrivalRef.current?.attempt ?? null) });
    }, SESSION_CHECK_WAIT_MS);
    return () => window.clearTimeout(waitTimer);
  }, [isVerified]);

  // 꺼진 빌드는 로그인 화면으로 옮기는 중이다 — 확인 중 문구를 잠깐이라도 보이지 않는다.
  if (!isKakaoLoginEnabled()) return null;

  if (failure !== null) {
    return (
      <div className="w-full max-w-[400px] text-center">
        <p
          role="alert"
          className="rounded-md border border-coral/30 bg-coral/10 px-4 py-3 text-sm text-coral-deep"
        >
          {failure.message}
        </p>
        <a href={failure.backHref} className="btn btn-secondary btn-big mt-5 w-full">
          돌아가기
        </a>
      </div>
    );
  }

  return (
    <p role="status" className="flex items-center gap-2 text-sm text-charcoal-2">
      <ButtonSpinner />
      카카오 로그인을 확인하고 있어요
    </p>
  );
}
