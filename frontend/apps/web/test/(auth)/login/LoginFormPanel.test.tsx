import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { User } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { setStorage } from '@duing/storage';
import { useAuthStore } from '@duing/stores';

import { LoginFormPanel } from '@/app/(auth)/login/_components/LoginFormPanel';
import { SESSION_USER_KEY, sessionChangeNotice, setConfirmedSessionUser } from '@/app/_lib/authBoot';
import { PROFILE_CHECK_SNOOZE_KEY } from '@/app/_lib/profileCheckSnooze';

// LoginForm 은 useRouter 뿐 아니라 useSearchParams(next 파라미터)도 사용한다 —
// ManagePage.test.tsx / faq-page.test.tsx 와 동일하게 둘 다 모킹해야 한다.
const replaceSpy = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceSpy, push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}));

const memoryStore = new Map<string, string>();
setStorage({
  getItem: (key) => Promise.resolve(memoryStore.get(key) ?? null),
  setItem: (key, value) => {
    memoryStore.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key) => {
    memoryStore.delete(key);
    return Promise.resolve();
  },
});

const BASE = 'http://localhost:8080/api/v1';
// 실제 ApiClient 를 주입하고 네트워크 레벨(MSW)에서 스텁한다 — TanStack Query 자체는 모킹하지 않는다
// (use-phone-verification.test.tsx, account-dialogs.test.tsx 와 동일 패턴).
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

const TEST_USER: User = {
  id: 1,
  studentId: '20240001',
  name: '홍길동',
  phone: '010-1234-5678',
  grade: 'FRESHMAN',
  role: 'STUDENT',
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
// 로그인 성공 후 복귀는 window.location.replace(하드 이동)다 — jsdom 의 Location 은 재정의 불가라
// (spyOn 이 "Cannot redefine property") 전역을 통째로 스텁한다.
const hardReplaceSpy = vi.fn();
beforeAll(() => vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy }));
afterAll(() => vi.unstubAllGlobals());

afterEach(() => {
  server.resetHandlers();
  replaceSpy.mockReset();
  hardReplaceSpy.mockClear();
  memoryStore.clear();
  window.localStorage.removeItem('duing.accessToken');
  mockSearchParams = new URLSearchParams();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  // 로그인 성공 테스트는 공유 표지·확인값을 남긴다 — 다음 테스트로 넘기지 않는다.
  window.localStorage.removeItem(SESSION_USER_KEY);
  setConfirmedSessionUser(undefined);
});
afterAll(() => server.close());

function renderLoginForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const renderResult = render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <LoginFormPanel />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { queryClient, ...renderResult };
}

// studentId 가 pattern="\d{8}" 을 만족하지 않으면 jsdom 도 브라우저처럼 제출 버튼 클릭 시
// 네이티브 제약 검증에서 submit 이벤트 자체를 막는다. zod 백스톱(handleSubmit)을 직접 검증하려면
// 제출 컨트롤의 활성화 동작을 거치지 않는 form submit 이벤트를 직접 발생시켜야 한다.
function submitForm(container: HTMLElement) {
  const form = container.querySelector('form');
  if (!form) throw new Error('로그인 폼을 찾을 수 없습니다.');
  fireEvent.submit(form);
}

describe('LoginFormPanel', () => {
  it('학번이 8자리가 아니면 제출 시 검증 에러를 보여준다', async () => {
    let loginCalled = false;
    server.use(
      http.post(`${BASE}/auth/web/login`, () => {
        loginCalled = true;
        return HttpResponse.json({
          ok: true,
          data: { user: TEST_USER },
          message: null,
        });
      }),
    );
    const user = userEvent.setup();
    const { container } = renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '2024');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    submitForm(container);

    expect(screen.getByText('학번은 8자리 숫자여야 합니다.')).toBeInTheDocument();
    expect(loginCalled).toBe(false);
  });

  // 로그인 페이지는 세션 보유 상태에서도 열린다(사용자 전환) — 이전 계정의 캐시가
  // 새 계정 화면에 렌더되지 않도록 로그인 성공이 캐시를 비워야 한다(공용 단말 정보 노출 방지).
  it('로그인 성공 시 이전 계정의 React Query 캐시를 비운다', async () => {
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: true, data: { user: TEST_USER }, message: null }),
      ),
    );
    const user = userEvent.setup();
    const { container, queryClient } = renderLoginForm();
    queryClient.setQueryData(['users', 'me'], { id: 99, name: '이전사용자' });
    queryClient.setQueryData(['users', 'me', 'clubs'], [{ clubId: 99 }]);

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    submitForm(container);

    await waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    expect(queryClient.getQueryData(['users', 'me', 'clubs'])).toBeUndefined();
    // me 만은 비운 자리에 로그인 응답(새 계정)으로 다시 심는다 — 이전 사용자 정보는 남지 않는다.
    expect(queryClient.getQueryData(['users', 'me'])).toEqual(TEST_USER);
  });

  it('유효한 학번·비밀번호로 제출하면 login 을 호출한다', async () => {
    let capturedBody: unknown = null;
    server.use(
      http.post(`${BASE}/auth/web/login`, async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({
          ok: true,
          data: { user: TEST_USER },
          message: null,
        });
      }),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    // 복귀는 라우터가 아니라 문서 하드 이동이어야 한다 — 게스트 상태에서 MY 탭 등으로 /me 를
    // 클라이언트 내비게이션한 뒤엔 미들웨어의 307(→/login) 결과가 라우터 캐시에 남아, 로그인 뒤
    // router.replace('/me') 가 서버에 묻지 않고 그 캐시로 /login 에 되돌아온다(실기기 재현).
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(capturedBody).toEqual({ studentId: '20240001', password: 'password1234', rememberMe: false });
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: TEST_USER });
    expect('accessToken' in useAuthStore.getState()).toBe(false);
    expect(window.localStorage.getItem('duing.accessToken')).toBeNull();
  });

  it('로그인 실패 시 학번 기준 에러 문구를 보여준다', async () => {
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: false, data: null, message: 'Invalid credentials' }, { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(await screen.findByText('학번 또는 비밀번호가 올바르지 않습니다.')).toBeInTheDocument();
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  // 정지된 계정은 비밀번호가 맞아도 로그인이 막힌다. 이때 자격증명 문구를 보여주면 사용자가 맞는
  // 비밀번호를 계속 의심하며 재시도하고, 문의할 곳도 알지 못한다.
  it('정지된 계정이면 자격증명 문구 대신 정지 안내와 문의처를 보여준다', async () => {
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json(
          {
            ok: false,
            data: null,
            message: '정지된 계정입니다. 사유: 커뮤니티 신고 3건 누적 — 문의: duing.official@gmail.com',
            code: 'ACCOUNT_SUSPENDED',
          },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'correctpassword');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(
      await screen.findByText(
        '정지된 계정입니다. 사유: 커뮤니티 신고 3건 누적 — 문의: duing.official@gmail.com',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('학번 또는 비밀번호가 올바르지 않습니다.')).not.toBeInTheDocument();
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  // 연속 실패로 계정이 잠긴 것도 자격증명 문제가 아니다 — 얼마나 기다려야 하는지가 안내의 핵심인데
  // 일반 장애 문구로 덮으면 그 정보가 사라진다.
  it('연속 실패로 계정이 잠기면 서버가 준 잠금 안내를 그대로 보여준다', async () => {
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json(
          {
            ok: false,
            data: null,
            message: '로그인 시도가 너무 많아 계정이 일시적으로 잠겼습니다. 잠시 후 다시 시도해주세요.',
          },
          { status: 429 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(
      await screen.findByText(
        '로그인 시도가 너무 많아 계정이 일시적으로 잠겼습니다. 잠시 후 다시 시도해주세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('학번 또는 비밀번호가 올바르지 않습니다.')).not.toBeInTheDocument();
  });

  // 검증 오류(400)는 필드명이 섞인 서버 문구라 그대로 노출하면 안 된다. 프론트 zod 가 먼저 막으므로
  // 여기까지 오는 것은 입력 형식 문제이고, 사용자에게는 입력을 다시 보라는 안내가 맞다.
  // 초대 링크(/join/{code})로 들어온 신입생은 계정이 없어 회원가입으로 빠진다 — 그 링크가 복귀 경로를
  // 떨어뜨리면 가입을 마쳐도 원래 목적지로 돌아올 방법이 없다.
  it('next 가 있으면 로그인 성공 후 그 경로로 하드 이동한다', async () => {
    mockSearchParams = new URLSearchParams({ next: '/manage' });
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: true, data: { user: TEST_USER }, message: null }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/manage'));
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  it('next 가 있으면 회원가입 링크에도 같은 복귀 경로를 이어 넘긴다', () => {
    mockSearchParams = new URLSearchParams({ next: '/join/ABCD1234' });
    renderLoginForm();

    expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute(
      'href',
      `/signup?next=${encodeURIComponent('/join/ABCD1234')}`,
    );
  });

  it('next 가 없으면 회원가입 링크는 그대로 둔다', () => {
    renderLoginForm();

    expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/signup');
  });

  // next 는 조작 가능한 값이라 로그인 복귀와 같은 검증을 회원가입 링크에도 태워야 한다.
  it('오프-오리진으로 해석되는 next 는 회원가입 링크로도 전파하지 않는다', () => {
    mockSearchParams = new URLSearchParams({ next: '//evil.example.com' });
    renderLoginForm();

    expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/signup');
  });

  // 지원하려다 로그인 화면으로 온 사용자가 왜 이 화면이 나왔는지 알 수 있어야 한다.
  it.each([
    ['지원서 주소', '/apply/12'],
    ['쿼리가 붙은 주소', '/apply/12?x=1'],
    ['해시가 붙은 주소', '/apply/12#frag'],
    ['가드가 전송 접미를 떼면 지원서 주소', '/apply/12.rsc'],
  ])('지원서 작성으로 돌아갈 방문이면 로그인 뒤 이어진다고 안내한다 — %s', (_label, nextParam) => {
    mockSearchParams = new URLSearchParams({ next: nextParam });
    renderLoginForm();

    expect(screen.getByText('로그인하면 지원서 작성으로 이어져요.')).toBeInTheDocument();
  });

  it.each([
    ['next 없음', null],
    ['다른 내부 경로', '/me'],
    ['이름만 비슷한 경로', '/applyfoo/12'],
    ['외부 주소', 'https://evil.com/apply/1'],
    ['프로토콜 상대경로', '//evil.com/apply/1'],
    // 원본은 지원서 주소 모양이지만 가드가 버린다 — 원본 값으로 판단하면 안내가 떠 버린다.
    ['가드가 버리는 지원서 주소', '/apply/12?x=\t1'],
    ['id 없음', '/apply'],
    ['id 자리가 빔', '/apply/'],
    ['숫자가 아닌 id', '/apply/abc'],
    ['지원서 아래 다른 경로', '/apply/12/extra'],
    ['상위로 빠지는 경로', '/apply/../me'],
    ['쿼리에 지원서 주소가 든 다른 경로', '/me?from=/apply/12'],
    ['0 으로 시작하는 id', '/apply/012'],
  ])('지원서 작성으로 돌아가지 않으면 안내하지 않는다 — %s', (_label, nextParam) => {
    mockSearchParams = new URLSearchParams(nextParam === null ? {} : { next: nextParam });
    renderLoginForm();

    expect(screen.getByText('학번과 비밀번호로 로그인할 수 있어요.')).toBeInTheDocument();
    expect(screen.queryByText(/지원서 작성으로 이어져요/)).not.toBeInTheDocument();
  });

  // 학번 칸은 자동 포커스라 스크린리더가 위의 안내 문단을 지나친다.
  it('지원서 작성으로 돌아갈 방문이면 학번 칸이 안내를 접근성 설명으로 가진다', () => {
    mockSearchParams = new URLSearchParams({ next: '/apply/12' });
    renderLoginForm();

    expect(screen.getByLabelText('학번')).toHaveAccessibleDescription('로그인하면 지원서 작성으로 이어져요.');
  });

  it('next 가 없으면 학번 칸에 접근성 설명이 없다', () => {
    renderLoginForm();

    const studentIdInput = screen.getByLabelText('학번');
    expect(studentIdInput).not.toHaveAttribute('aria-describedby');
    expect(studentIdInput).toHaveAccessibleDescription('');
  });

  it('서버 검증 오류는 필드명이 섞인 원문 대신 입력 확인 문구로 대체한다', async () => {
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: 'studentId: 학번은 8자리 숫자여야 합니다.' },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'somepassword');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(await screen.findByText('학번 또는 비밀번호가 올바르지 않습니다.')).toBeInTheDocument();
    expect(screen.queryByText(/studentId:/)).not.toBeInTheDocument();
  });
});

// 새로 로그인하면 정보 확인 팝업의 "나중에" 숨김을 푼다(스펙 D5) — 실패한 로그인은 건드리지 않는다.
describe('LoginFormPanel — 정보 확인 팝업 숨김 해제', () => {
  afterEach(() => {
    window.localStorage.removeItem(PROFILE_CHECK_SNOOZE_KEY);
  });

  function seedSnooze() {
    window.localStorage.setItem(
      PROFILE_CHECK_SNOOZE_KEY,
      JSON.stringify({ userId: TEST_USER.id, semesterYear: 2026, semesterTerm: 1, until: Date.now() + 60_000 }),
    );
  }

  it('로그인에 성공하면 하드 이동 전에 숨김을 지운다', async () => {
    seedSnooze();
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: true, data: { user: TEST_USER }, message: null }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(window.localStorage.getItem(PROFILE_CHECK_SNOOZE_KEY)).toBeNull();
  });

  it('로그인에 실패하면 숨김을 그대로 둔다', async () => {
    seedSnooze();
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: false, data: null, message: 'Invalid credentials' }, { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(await screen.findByText('학번 또는 비밀번호가 올바르지 않습니다.')).toBeInTheDocument();
    expect(window.localStorage.getItem(PROFILE_CHECK_SNOOZE_KEY)).not.toBeNull();
  });
});

// 다른 탭의 바뀜으로 이 문서가 막혀 있으면 부트스트랩이 표지를 쓰지 않는다 — 로그인 응답(지금 쿠키의 사용자)을 이동 전에 직접 써야 다른 탭이 곧바로 알아챈다.
describe('LoginFormPanel — 탭 사이 사용자 표지', () => {
  it('로그인에 성공하면 이동 전에 공유 표지에 그 사용자 id 를 쓰고 이 탭의 확인값도 맞춘다', async () => {
    // 이 탭은 옛 계정(9)으로 확인을 마친 상태다.
    window.localStorage.setItem(SESSION_USER_KEY, '9');
    setConfirmedSessionUser('9');
    let sharedSessionUserAtNavigation: string | null = null;
    let noticeAtNavigation: string | null | undefined;
    hardReplaceSpy.mockImplementationOnce(() => {
      sharedSessionUserAtNavigation = window.localStorage.getItem(SESSION_USER_KEY);
      noticeAtNavigation = sessionChangeNotice();
    });
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: true, data: { user: TEST_USER }, message: null }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();

    await user.type(screen.getByLabelText('학번'), '20240001');
    await user.type(screen.getByLabelText('비밀번호'), 'password1234');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(sharedSessionUserAtNavigation).toBe(String(TEST_USER.id));
    // 확인값이 옛 값이면 부트스트랩 effect 전까지 이 탭의 요청이 막힌다.
    expect(noticeAtNavigation).toBeNull();
  });
});
