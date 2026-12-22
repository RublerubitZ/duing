import posthog from 'posthog-js';

import type { User } from '@duing/types';

import { captureEvent } from '@/app/_lib/analytics';
import { recordLoggedInSessionUser } from '@/app/_lib/authBoot';
import { recordKakaoUse } from '@/app/_lib/kakaoLogoutNotice';
import { clearProfileCheckSnooze } from '@/app/_lib/profileCheckSnooze';

/**
 * 로그인 성공 직후의 공통 처리 — 학번 로그인과 카카오 로그인이 함께 쓴다. 화면 이동은 호출하는 쪽이 한다
 * (로그인 화면의 카카오 연결은 이 처리 뒤, 이동 전에 연결 요청을 하나 더 보낸다).
 */
export function recordLoginSuccess(
  loggedInUser: User,
  loginEvent: { remember_me: boolean; method?: 'kakao' },
): void {
  posthog.identify(String(loggedInUser.id));
  captureEvent('user_logged_in', loginEvent);
  // 새로 로그인하면 정보 확인 팝업의 "나중에" 숨김을 푼다(스펙 D5) — 뒤따르는 하드 이동이 문서 한정 숨김도 함께 지운다.
  clearProfileCheckSnooze();
  // 학번 로그인이면 지운다 — 앞사람이 카카오로 들어왔던 표시로 이 회원에게 안내하지 않게.
  recordKakaoUse(loginEvent.method === 'kakao');
  // 이동 전에 공유 표지를 새 계정으로 쓴다 — 다른 탭의 바뀜으로 이 문서가 막혀 부트스트랩이 쓰지 않아도 다른 탭이 곧바로 알아채게.
  recordLoggedInSessionUser(loggedInUser.id);
}
