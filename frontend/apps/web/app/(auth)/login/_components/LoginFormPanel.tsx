'use client';

import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ApiError } from '@duing/api';
import { useLinkKakaoMutation, useLoginMutation } from '@duing/hooks';
import { loginSchema } from '@duing/schemas';
import { cn } from '@/app/_lib/cn';
import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { toReturnRoute, toRoute } from '@/app/_lib/route';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { captureEvent } from '@/app/_lib/analytics';
import {
  KAKAO_FAILED_MESSAGE,
  clearKakaoLinkTicket,
  isKakaoLoginEnabled,
  kakaoErrorMessage,
  readKakaoLinkTicket,
  startKakaoAuthorization,
  type StoredKakaoLinkTicket,
} from '@/app/_lib/kakaoLogin';
import { recordKakaoUse } from '@/app/_lib/kakaoLogoutNotice';
import { recordLoginSuccess } from '@/app/_lib/loginSuccess';

const CREDENTIAL_ERROR_MESSAGE = '학번 또는 비밀번호가 올바르지 않습니다.';
const SERVER_ERROR_MESSAGE = '일시적인 오류가 발생했어요. 잠시 후 다시 시도해주세요.';

/**
 * 로그인 실패를 사용자 문구로 옮긴다.
 *
 * 서버 문구를 쓸 수 없는 경우만 좁게 나열하고, 나머지는 서버가 준 사유를 그대로 보여준다.
 * 반대로(알려진 몇 가지만 서버 문구를 쓰고 나머지는 자격증명 실패로 단정) 짜면 백엔드가 로그인
 * 실패 사유를 늘릴 때마다 조용히 오안내가 된다 — 타임아웃과 계정 정지에서 이미 두 번 그렇게 샜다.
 */
function loginErrorMessage(loginError: unknown): string {
  // ApiError 가 아니면 서버가 준 문구 자체가 없다.
  if (!(loginError instanceof ApiError)) return CREDENTIAL_ERROR_MESSAGE;
  // 타임아웃·오프라인은 이미 사용자 문구로 정규화돼 있다 — 비밀번호를 의심하게 두지 않는다.
  if (loginError.code === 'TIMEOUT' || loginError.code === 'NETWORK') return loginError.message;
  // 5xx 본문은 사용자 대면 문구가 아니다. 전역 폴백(global-error.tsx)과 같은 결로 안내한다.
  if (loginError.status >= 500) return SERVER_ERROR_MESSAGE;
  // 400 은 필드명이 섞인 검증 문구라 그대로 노출하지 않는다. 자격증명 문구는 프론트가 소유해
  // 서버 표현이 바뀌어도 로그인 화면의 가장 흔한 안내가 흔들리지 않게 한다.
  if (loginError.status === 400 || loginError.status === 401) return CREDENTIAL_ERROR_MESSAGE;
  // 나머지 4xx(403 이용 정지, 429 계정 잠금·과요청)는 서버가 사유별 한국어 안내를 준다.
  return loginError.message || CREDENTIAL_ERROR_MESSAGE;
}

/**
 * 로그인 화면의 연결 안내 첫 줄. 설정 화면(kakaoLinkNotice)과 달리 두잉 계정이 없는 방문자도 보므로,
 * 카카오로 가입되는 줄 알고 들어온 사람이 왜 학번을 묻는지 알게 "아직 연결되지 않았다"를 먼저 알린다.
 */
function kakaoLinkPendingNotice(kakaoNickname: string | null): string {
  return kakaoNickname
    ? `카카오 계정 '${kakaoNickname}'은(는) 아직 두잉 계정에 연결되지 않았습니다.`
    : '지금 이 브라우저에 로그인된 카카오 계정은 아직 두잉 계정에 연결되지 않았습니다.';
}

function IconStudentId() {
  // 학번 입력 — 학생증(사진 + 텍스트 줄) 아이콘으로 신분/학번 맥락을 드러낸다.
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="5.5" cy="7" r="1.3" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.2 10.6c0-1.1 1-1.7 2.3-1.7s2.3.6 2.3 1.7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M9.5 6.6h3.2M9.5 9.4h3.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.5" y="7" width="11" height="7.5" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 7V5a3 3 0 016 0v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function IconEye({ crossed }: { crossed: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 8s2.5-5 6-5 6 5 6 5-2.5 5-6 5-6-5-6-5z" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.2" />
      {crossed && (
        <path d="M2 2l12 12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M5 8.5l2 2 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevronLeft() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconKakao() {
  // 카카오 디자인 가이드의 말풍선 심볼 — 버튼 배경 #FEE500 위에 검정으로 쓴다.
  // 브랜드 로고는 BrandIcon 을 쓰는 것이 규칙이지만 SNS_BRANDS(동아리 SNS 링크용)에 카카오가 없고, 로그인 버튼 한 곳뿐이라 인라인으로 둔다.
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M9 1.5C4.58 1.5 1 4.3 1 7.76c0 2.2 1.46 4.13 3.66 5.23l-.75 2.76c-.07.25.21.45.43.3l3.3-2.18c.44.05.9.08 1.36.08 4.42 0 8-2.8 8-6.19S13.42 1.5 9 1.5z"
        fill="currentColor"
      />
    </svg>
  );
}

function LoginForm() {
  const searchParams = useSearchParams();
  // next 는 공격자가 조작할 수 있는 값이므로 내부 절대경로만 허용한다 — toLinkRoute 가 프로토콜
  // 상대경로(//host)·역슬래시(/\host)처럼 브라우저가 오프-오리진으로 해석하는 값을 걸러내 open redirect 를 막는다.
  // 전송 경로 접미도 떼어 실제 페이지로 복귀한다.
  const validatedNext = toReturnRoute(searchParams.get('next'));
  const next = validatedNext ?? toRoute('/me');
  // 초대 링크로 들어온 신입생은 계정이 없어 이 화면에서 회원가입으로 빠진다 — 복귀 경로를 이어
  // 넘기지 않으면 가입을 마쳐도 원래 가려던 곳(/join/{code})으로 돌아올 방법이 없다.
  const signupHref = validatedNext
    ? toRoute(`/signup?next=${encodeURIComponent(validatedNext)}`)
    : toRoute('/signup');
  // 로그인 뒤 돌아갈 곳이 지원서 작성 화면일 때 — 왜 로그인 화면이 나왔는지 알려 준다.
  const applyIdParam = validatedNext?.match(/^\/apply\/([^/?#]+)(?:[?#]|$)/)?.[1];
  const returnsToApply = applyIdParam !== undefined && parsePositiveIdParam(applyIdParam) !== null;

  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const studentIdInputRef = useRef<HTMLInputElement>(null);

  const login = useLoginMutation();
  const linkKakao = useLinkKakaoMutation();
  const kakaoEnabled = isKakaoLoginEnabled();
  // 카카오 콜백이 "연결되지 않은 카카오 계정"으로 돌려보낸 방문인가. 표시만 있고 증표가 없으면 평소 화면이다.
  const linkRequested = kakaoEnabled && searchParams.get('kakao') === 'link';
  // 증표(sessionStorage)는 마운트 뒤에 읽는다 — 운영 빌드에서는 이 폼이 클라이언트에서만 그려지지만, next dev 와
  // 요청 시점 렌더에서는 서버에서도 그려져 초기값으로 읽으면 서버 HTML 과 첫 렌더가 어긋난다.
  const [pendingKakaoLink, setPendingKakaoLink] = useState<StoredKakaoLinkTicket | null>(null);
  // 증표를 읽기 전에는 카카오 버튼을 그리지 않는다 — 버튼이 잠깐 보였다가 연결 안내로 바뀌지 않게.
  const [kakaoLinkTicketRead, setKakaoLinkTicketRead] = useState(!linkRequested);

  useEffect(() => {
    if (!linkRequested) return;
    setPendingKakaoLink(readKakaoLinkTicket());
    setKakaoLinkTicketRead(true);
  }, [linkRequested]);

  // 연결 요청 방문은 autoFocus 대신 증표를 읽은 커밋 뒤에 포커스한다 — 포커스 순간 학번 칸이 이미 안내 설명을 갖게.
  // 스크린리더는 포커스를 받을 때 설명을 읽고, 이미 포커스된 칸에 나중에 붙은 설명은 다시 읽지 않는다.
  useEffect(() => {
    if (linkRequested && kakaoLinkTicketRead) studentIdInputRef.current?.focus();
  }, [linkRequested, kakaoLinkTicketRead]);

  // 로그인은 됐는데 연결을 마치지 못한 상태의 안내 — 자동으로 넘어가지 않고 읽게 한다.
  const [kakaoLinkFailure, setKakaoLinkFailure] = useState<string | null>(null);
  // 안내는 내용이 다 찬 채로 삽입돼 스크린리더가 읽지 않을 수 있다 — 포커스를 받는 칸·버튼의 설명으로도 잇는다.
  const kakaoLinkNoticeId = useId();
  const kakaoLinkFailureId = useId();
  const showKakaoLinkNotice = pendingKakaoLink !== null && kakaoLinkFailure === null;
  const applyNoticeId = useId();
  // 연결만 실패한 화면은 이미 로그인된 상태라 "로그인하면 …" 안내가 맞지 않는다.
  const showApplyNotice = returnsToApply && kakaoLinkFailure === null;
  // 학번 칸은 자동 포커스라 스크린리더가 위의 안내를 지나친다 — 보이는 안내를 화면 순서대로 설명에 잇는다.
  const studentIdDescribedBy =
    [showApplyNotice && applyNoticeId, showKakaoLinkNotice && kakaoLinkNoticeId].filter(Boolean).join(' ') || undefined;

  const isStudentIdValid = /^\d{8}$/.test(studentId);
  const isSubmitting = login.isPending || linkKakao.isPending;

  function cancelKakaoLink() {
    clearKakaoLinkTicket();
    setPendingKakaoLink(null);
    // 누른 버튼이 든 안내가 사라져 포커스가 body 로 떨어진다 — 이어서 입력할 칸으로 옮긴다.
    studentIdInputRef.current?.focus();
  }

  function handleKakaoLogin() {
    setError(null);
    const started = startKakaoAuthorization({ intent: 'login', next: validatedNext, rememberMe });
    if (!started) setError(KAKAO_FAILED_MESSAGE);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ studentId, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '입력값을 확인해주세요.');
      return;
    }
    try {
      const loggedInUser = await login.mutateAsync({ ...parsed.data, rememberMe });
      // 연결 요청보다 먼저 한다 — 공유 표지가 새 계정이어야 이 문서의 다음 요청이 "다른 탭이 계정을 바꿨다"로 막히지 않는다.
      recordLoginSuccess(loggedInUser, { remember_me: rememberMe });
    } catch (loginError) {
      // 로그인이 실패하면 연결 증표는 그대로 둔다 — 비밀번호를 고쳐 다시 시도하면 이어진다.
      setError(loginErrorMessage(loginError));
      return;
    }
    if (pendingKakaoLink !== null) {
      // 증표는 카카오 계정의 소유를, 방금 통과한 비밀번호는 두잉 계정의 소유를 증명한다.
      // 연결이 실패하면 이 화면에 머문다 — 숨겨진 입력칸에 평문 비밀번호를 남기지 않는다(요청은 parsed 값을 쓴다).
      setPassword('');
      try {
        await linkKakao.mutateAsync({
          linkTicket: pendingKakaoLink.linkTicket,
          currentPassword: parsed.data.password,
        });
        captureEvent('kakao_linked', { source: 'login' });
        recordKakaoUse(true);
        clearKakaoLinkTicket();
      } catch (linkError) {
        // 증표는 버린다 — 이 화면에서 다시 보낼 길이 없다. 다시 연결하려면 카카오 버튼이나 설정에서 시작한다.
        clearKakaoLinkTicket();
        // 타임아웃·오프라인·5xx(저장 뒤 프록시 오류 등)는 서버에서 연결됐을 수도 있다 — "연결하지 못했다"고 단정하지 않는다.
        const linkOutcomeUnknown =
          linkError instanceof ApiError &&
          (linkError.code === 'TIMEOUT' || linkError.code === 'NETWORK' || linkError.status >= 500);
        if (linkOutcomeUnknown) recordKakaoUse(true);
        setKakaoLinkFailure(
          linkOutcomeUnknown
            ? '로그인했지만 카카오 연결 결과를 확인하지 못했습니다. 내 정보 설정에서 연결 상태를 확인해 주세요.'
            : `로그인했지만 카카오 계정은 연결하지 못했습니다. ${kakaoErrorMessage(linkError)}`,
        );
        return;
      }
    }
    // 복귀는 라우터가 아니라 문서 하드 이동이다. 게스트가 MY 탭 등으로 /me·/manage 를 클라이언트
    // 내비게이션(프리페치·클릭)하면 미들웨어의 307(→/login) 결과가 라우터 캐시에 그 경로 키로 남고
    // (staleTimes.dynamic 180초), 로그인 뒤 router.replace(next) 는 서버(미들웨어)에 다시 묻지 않고
    // 그 캐시로 /login 에 되돌아온다 — 로그인이 "안 되는" 것처럼 보이던 원인. 하드 이동은 미들웨어를
    // 새 쿠키로 다시 태우고 라우터 캐시를 버린다. next 는 위에서 내부 경로로 검증됐다.
    window.location.replace(next);
  }

  return (
    <div className="flex flex-1 flex-col bg-cream">
      {/* Top nav bar */}
      <nav className="flex items-center justify-between px-8 pt-6">
        <Link
          href="/"
          className="tap-44 flex items-center gap-1 text-sm text-charcoal-2 transition-colors hover:text-charcoal"
        >
          <IconChevronLeft />
          홈으로
        </Link>
        <span aria-hidden className="w-[52px]" />
      </nav>

      {/* Form content */}
      <main className="flex flex-1 items-center justify-center px-8 py-10">
        <div className="w-full max-w-[400px]">
          {/* Badge */}
          <span className="pill mb-5 inline-flex">
            <svg width="9" height="9" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path
                d="M7 0l1.5 5.5L14 7l-5.5 1.5L7 14l-1.5-5.5L0 7l5.5-1.5L7 0z"
                fill="currentColor"
              />
            </svg>
            로그인
          </span>

          <h1 className="mb-2 text-[2rem] font-bold tracking-tightx text-ink-deep">
            두잉에 로그인
          </h1>
          <p className="mb-8 text-sm text-charcoal-2">
            학번과 비밀번호로 로그인할 수 있어요.
            {showApplyNotice && (
              <span id={applyNoticeId} className="mt-1 block font-medium text-charcoal">
                로그인하면 지원서 작성으로 이어져요.
              </span>
            )}
          </p>

          {/* Error message */}
          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-md border border-coral/30 bg-coral/10 px-4 py-3 text-sm text-coral-deep"
            >
              {error}
            </div>
          )}

          {/* 로그인은 됐고 카카오 연결만 마치지 못함 — 안내를 읽고 직접 넘어가게 한다 */}
          {kakaoLinkFailure !== null && (
            <div className="mb-5">
              <div
                id={kakaoLinkFailureId}
                role="alert"
                aria-live="polite"
                className="rounded-md border border-coral/30 bg-coral/10 px-4 py-3 text-sm text-coral-deep"
              >
                {kakaoLinkFailure}
              </div>
              {/* 폼이 숨겨지며 제출 버튼의 포커스가 사라진다 — 다음에 누를 버튼으로 옮긴다 */}
              <button
                type="button"
                autoFocus
                aria-describedby={kakaoLinkFailureId}
                onClick={() => window.location.replace(next)}
                className="btn btn-primary btn-big mt-3 w-full"
              >
                계속하기
              </button>
            </div>
          )}

          {/* 카카오 연결 안내 — 어떤 카카오 계정이 붙는지 로그인 전에 확인하게 한다 */}
          {showKakaoLinkNotice && (
            <div
              role="status"
              className="mb-5 rounded-md border border-field bg-paper px-4 py-3 text-sm text-charcoal"
            >
              {/* 학번 칸의 설명이 되는 문장들 — 취소 버튼 이름이 섞이지 않게 버튼은 밖에 둔다 */}
              <div id={kakaoLinkNoticeId}>
                <p>{kakaoLinkPendingNotice(pendingKakaoLink.kakaoNickname)}</p>
                <p className="mt-1 text-charcoal-2">
                  학번과 비밀번호로 로그인하면 이 카카오 계정이 연결됩니다. 본인 카카오 계정이 맞는지 확인해 주세요.
                </p>
                <p className="mt-1 text-charcoal-2">
                  두잉 계정이 없다면 먼저{' '}
                  <Link
                    href={signupHref}
                    // 가입하러 떠나는 사람의 카카오 정보를 브라우저에 남기지 않는다 — 가입 뒤 자동 연결은 하지 않는다.
                    onClick={clearKakaoLinkTicket}
                    className="font-medium text-charcoal underline underline-offset-2 transition-colors hover:text-ink"
                  >
                    회원가입
                  </Link>
                  을 해 주세요.
                </p>
              </div>
              <button
                type="button"
                onClick={cancelKakaoLink}
                // 제출 중 취소는 막는다 — 진행 중인 제출은 이미 쥔 증표로 연결 요청을 보낸다.
                // 로그인이 끝난 뒤에도 막는다 — 연결을 마치고 새 문서가 뜨기 전까지 이 안내가 남는다.
                disabled={isSubmitting || login.isSuccess}
                // 바로 위 문장의 회원가입 링크를 덮지 않게 위로는 글 사이 간격(8px)까지만 넓힌다.
                className="tap-44 max-md:before:-top-2 mt-2 text-xs text-charcoal-2 underline underline-offset-2 transition-colors enabled:hover:text-charcoal disabled:opacity-50"
              >
                카카오 연결 취소
              </button>
            </div>
          )}

          <form className={cn('space-y-4', kakaoLinkFailure !== null && 'hidden')} onSubmit={handleSubmit}>
            {/* Student ID field */}
            <div>
              <label htmlFor="login-studentId" className="mb-1.5 block text-sm font-medium text-charcoal">
                학번
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-charcoal-3">
                  <IconStudentId />
                </span>
                <input
                  id="login-studentId"
                  ref={studentIdInputRef}
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  pattern="\d{8}"
                  autoComplete="username"
                  autoFocus={!linkRequested}
                  aria-describedby={studentIdDescribedBy}
                  value={studentId}
                  onChange={(changeEvent) =>
                    setStudentId(changeEvent.target.value.replace(/\D/g, '').slice(0, 8))
                  }
                  placeholder="8자리 숫자"
                  className={cn(
                    'w-full rounded-md border bg-paper py-3 pl-10 pr-10 text-sm text-charcoal outline-none transition',
                    'placeholder:text-charcoal-3/50',
                    'border-field focus:border-ink focus:ring-1 focus:ring-ink/20',
                  )}
                />
                {isStudentIdValid && (
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-ink">
                    <IconCheck />
                  </span>
                )}
              </div>
            </div>

            {/* Password field */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="text-sm font-medium text-charcoal">
                  비밀번호
                </label>
                <Link
                  href="/forgot-password"
                  // 위아래 입력 칸 사이의 빈 자리(위 18px·아래 8px)만 쓴다 — 입력 칸을 덮지 않게.
                  className="tap-44 max-md:before:-bottom-2 max-md:before:-top-[18px] text-xs text-charcoal-2 underline underline-offset-2 transition-colors hover:text-charcoal"
                >
                  비밀번호를 잊으셨나요?
                </Link>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-charcoal-3">
                  <IconLock />
                </span>
                <input
                  id="login-password"
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(changeEvent) => setPassword(changeEvent.target.value)}
                  className={cn(
                    'w-full rounded-md border bg-paper py-3 pl-10 pr-11 text-sm text-charcoal outline-none transition',
                    'border-field focus:border-ink focus:ring-1 focus:ring-ink/20',
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
                  className="tap-44 absolute inset-y-0 right-3 flex items-center px-1 text-charcoal-3 transition-colors hover:text-charcoal"
                >
                  <IconEye crossed={showPassword} />
                </button>
              </div>
            </div>

            {/* Remember me */}
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(changeEvent) => setRememberMe(changeEvent.target.checked)}
                className="h-5 w-5 cursor-pointer rounded accent-ink"
              />
              <span className="text-sm text-charcoal-2">로그인 상태 유지</span>
            </label>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn btn-primary btn-big mt-2 w-full disabled:opacity-50"
            >
              {isSubmitting && <ButtonSpinner />}로그인
            </button>

            {/* 카카오 로그인 — 연결 안내 중에는 방금 카카오를 다녀온 것이라 숨긴다. 색은 카카오 디자인 가이드 고정값 */}
            {kakaoEnabled && kakaoLinkTicketRead && pendingKakaoLink === null && (
              <button
                type="button"
                onClick={handleKakaoLogin}
                disabled={isSubmitting}
                className="btn btn-big w-full border-transparent bg-[#FEE500] text-black/85 enabled:hover:bg-[#F2DA00] disabled:opacity-50"
              >
                <IconKakao />
                카카오 로그인
              </button>
            )}
          </form>

          {/* Footer links */}
          <div className="mt-6 space-y-2 text-center text-sm text-charcoal-2">
            <p>
              아직 두잉이 처음이세요?{' '}
              <Link
                href={signupHref}
                // 위 안내 상자의 회원가입과 같은 목적지라 카카오 증표도 똑같이 지운다 — 증표가 없으면 아무 일도 없다.
                onClick={clearKakaoLinkTicket}
                className="font-medium text-charcoal underline underline-offset-2 transition-colors hover:text-ink"
              >
                회원가입
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

export function LoginFormPanel() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
