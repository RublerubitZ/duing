import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { User } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import { LoginFormPanel } from '@/app/(auth)/login/_components/LoginFormPanel';
import { readKakaoLinkTicket, saveKakaoLinkTicket } from '@/app/_lib/kakaoLogin';

const captureSpy = vi.hoisted(() => vi.fn());
vi.mock('posthog-js', () => ({ default: { identify: vi.fn(), capture: captureSpy } }));

let mockSearchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}));

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });
const hardReplaceSpy = vi.fn();
const assignSpy = vi.fn();

const MEMBER: User = {
  id: 7,
  studentId: '20261234',
  name: '테스터',
  phone: '010-0000-0000',
  grade: 'FRESHMAN',
  role: 'STUDENT',
};

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
  vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy, assign: assignSpy });
});

afterEach(() => {
  server.resetHandlers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  hardReplaceSpy.mockClear();
  assignSpy.mockClear();
  captureSpy.mockClear();
  mockSearchParams = new URLSearchParams();
  window.localStorage.clear();
  window.sessionStorage.clear();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});

function renderLoginForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <LoginFormPanel />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

function acceptLogin() {
  server.use(
    http.post(`${BASE}/auth/web/login`, () =>
      HttpResponse.json({ ok: true, data: { user: MEMBER }, message: null }),
    ),
  );
}

function captureLinkRequests(respond: () => Response = () => new HttpResponse(null, { status: 201 })) {
  const linkRequests: unknown[] = [];
  server.use(
    http.post(`${BASE}/users/me/kakao-link`, async ({ request }) => {
      linkRequests.push(await request.json());
      return respond();
    }),
  );
  return linkRequests;
}

async function submitCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('학번'), '20261234');
  await user.type(screen.getByLabelText('비밀번호'), 'Abcd1234!');
  await user.click(screen.getByRole('button', { name: '로그인' }));
}

/** 학번 칸이 포커스를 받는 순간마다 그때의 aria-describedby 를 적는다 — 렌더 전에 걸어야 첫 자동 포커스도 잡힌다. */
function recordStudentIdFocus() {
  const describedByAtFocus: (string | null)[] = [];
  const recordFocus = (focusEvent: FocusEvent) => {
    if (focusEvent.target instanceof HTMLInputElement && focusEvent.target.id === 'login-studentId') {
      describedByAtFocus.push(focusEvent.target.getAttribute('aria-describedby'));
    }
  };
  document.addEventListener('focusin', recordFocus);
  return {
    describedByAtFocus,
    stop: () => document.removeEventListener('focusin', recordFocus),
  };
}

function arriveWithLinkTicket(kakaoNickname: string | null, next = '/apply/3') {
  saveKakaoLinkTicket({ linkTicket: 'ticket-1', kakaoNickname });
  mockSearchParams = new URLSearchParams({ kakao: 'link', next });
}

describe('로그인 화면의 카카오 버튼', () => {
  it('카카오 로그인이 꺼져 있으면 버튼이 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');

    renderLoginForm();

    expect(screen.queryByRole('button', { name: '카카오 로그인' })).not.toBeInTheDocument();
  });

  it('버튼을 누르면 로그인 유지 선택과 갈 곳을 적어 두고 카카오로 이동한다', async () => {
    mockSearchParams = new URLSearchParams('next=%2Fapply%2F3');
    const user = userEvent.setup();
    renderLoginForm();

    await user.click(screen.getByRole('checkbox', { name: /로그인 상태 유지/ }));
    await user.click(screen.getByRole('button', { name: '카카오 로그인' }));

    expect(assignSpy).toHaveBeenCalledTimes(1);
    const authorizeUrl = new URL(String(assignSpy.mock.calls[0]?.[0]));
    expect(authorizeUrl.hostname).toBe('kauth.kakao.com');
    const storedAttempt = window.localStorage.getItem(
      `duing.kakao.state.${authorizeUrl.searchParams.get('state')}`,
    );
    expect(JSON.parse(storedAttempt ?? '{}')).toMatchObject({
      intent: 'login',
      next: '/apply/3',
      rememberMe: true,
    });
  });
});

describe('로그인 화면의 학번 로그인', () => {
  it('앞사람이 카카오로 들어왔던 표시를 지운다', async () => {
    window.localStorage.setItem('duing.kakao.used', '1');
    acceptLogin();
    renderLoginForm();

    await submitCredentials(userEvent.setup());

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalled());
    expect(window.localStorage.getItem('duing.kakao.used')).toBeNull();
  });
});

describe('로그인 화면에서 카카오 연결', () => {
  it('연결 증표가 있으면 아직 연결되지 않은 카카오 계정을 알리고 계정이 없으면 회원가입으로 안내하며, 카카오 버튼은 숨긴다', async () => {
    arriveWithLinkTicket('홍길동');

    renderLoginForm();

    const notice = await screen.findByRole('status');
    expect(
      within(notice).getByText("카카오 계정 '홍길동'은(는) 아직 두잉 계정에 연결되지 않았습니다."),
    ).toBeInTheDocument();
    expect(
      within(notice).getByText(
        '학번과 비밀번호로 로그인하면 이 카카오 계정이 연결됩니다. 본인 카카오 계정이 맞는지 확인해 주세요.',
      ),
    ).toBeInTheDocument();
    expect(notice).toHaveTextContent('두잉 계정이 없다면 먼저 회원가입을 해 주세요.');
    // 가입하러 가도 원래 가려던 곳으로 돌아올 수 있게 복귀 경로를 이어 준다.
    expect(within(notice).getByRole('link', { name: '회원가입' })).toHaveAttribute(
      'href',
      '/signup?next=%2Fapply%2F3',
    );
    expect(screen.queryByRole('button', { name: '카카오 로그인' })).not.toBeInTheDocument();
  });

  it('카카오가 닉네임을 주지 않았으면 계정 이름 없이 아직 연결되지 않았다고 안내한다', async () => {
    arriveWithLinkTicket(null);

    renderLoginForm();

    expect(
      within(await screen.findByRole('status')).getByText(
        '지금 이 브라우저에 로그인된 카카오 계정은 아직 두잉 계정에 연결되지 않았습니다.',
      ),
    ).toBeInTheDocument();
  });

  it('안내가 떠 있으면 학번 칸이 안내 문장을 접근성 설명으로 가진다 — 취소 버튼 이름은 섞이지 않는다', async () => {
    arriveWithLinkTicket('홍길동', '/me');

    renderLoginForm();

    await screen.findByRole('status');
    const studentIdInput = screen.getByLabelText('학번');
    expect(studentIdInput).toHaveAccessibleDescription(
      "카카오 계정 '홍길동'은(는) 아직 두잉 계정에 연결되지 않았습니다. " +
        '학번과 비밀번호로 로그인하면 이 카카오 계정이 연결됩니다. 본인 카카오 계정이 맞는지 확인해 주세요. ' +
        '두잉 계정이 없다면 먼저 회원가입을 해 주세요.',
    );
  });

  it('지원서 안내와 카카오 연결 안내가 함께 보이면 학번 칸의 설명에 둘 다 들어가고, 연결을 취소하면 지원서 안내만 남는다', async () => {
    arriveWithLinkTicket('홍길동', '/apply/12');
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByRole('status');

    const studentIdInput = screen.getByLabelText('학번');
    expect(studentIdInput).toHaveAccessibleDescription(
      /^로그인하면 지원서 작성으로 이어져요\. 카카오 계정 '홍길동'은\(는\) 아직 두잉 계정에 연결되지 않았습니다\./,
    );

    await user.click(screen.getByRole('button', { name: '카카오 연결 취소' }));

    expect(studentIdInput).toHaveAccessibleDescription('로그인하면 지원서 작성으로 이어져요.');
  });

  it('안내 방문에서 학번 칸은 안내 설명을 가진 뒤에야 포커스를 받는다', async () => {
    arriveWithLinkTicket('홍길동');
    const focusRecord = recordStudentIdFocus();

    renderLoginForm();

    await screen.findByRole('status');
    const studentIdInput = screen.getByLabelText('학번');
    await waitFor(() => expect(studentIdInput).toHaveFocus());
    focusRecord.stop();
    // 포커스 순간에 설명이 없으면 스크린리더는 나중에 붙은 설명을 다시 읽지 않는다.
    expect(focusRecord.describedByAtFocus).toHaveLength(1);
    expect(focusRecord.describedByAtFocus[0]).toBe(studentIdInput.getAttribute('aria-describedby'));
    expect(focusRecord.describedByAtFocus[0]).toBeTruthy();
  });

  it('평소 방문에서는 학번 칸이 그대로 자동 포커스된다', () => {
    renderLoginForm();

    expect(screen.getByLabelText('학번')).toHaveFocus();
  });

  it('증표가 없는 평소 화면에서는 학번 칸에 접근성 설명이 없다', () => {
    renderLoginForm();

    const studentIdInput = screen.getByLabelText('학번');
    expect(studentIdInput).not.toHaveAttribute('aria-describedby');
    expect(studentIdInput).toHaveAccessibleDescription('');
  });

  it('연결을 취소하면 학번 칸의 안내 설명도 사라진다', async () => {
    arriveWithLinkTicket('홍길동', '/me');
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByRole('status');

    await user.click(screen.getByRole('button', { name: '카카오 연결 취소' }));

    const studentIdInput = screen.getByLabelText('학번');
    expect(studentIdInput).not.toHaveAttribute('aria-describedby');
    expect(studentIdInput).toHaveAccessibleDescription('');
  });

  it('안내의 회원가입을 누르면 카카오 연결 증표를 지운다', async () => {
    arriveWithLinkTicket('홍길동');
    const user = userEvent.setup();
    renderLoginForm();

    await user.click(within(await screen.findByRole('status')).getByRole('link', { name: '회원가입' }));

    expect(window.sessionStorage.getItem('duing.kakao.link-ticket')).toBeNull();
  });

  it('안내가 떠 있을 때 화면 아래의 회원가입을 눌러도 카카오 연결 증표를 지운다', async () => {
    arriveWithLinkTicket('홍길동');
    const user = userEvent.setup();
    renderLoginForm();

    const notice = await screen.findByRole('status');
    const footerSignupLink = within(screen.getByText('아직 두잉이 처음이세요?')).getByRole('link', { name: '회원가입' });
    expect(notice).not.toContainElement(footerSignupLink);

    await user.click(footerSignupLink);

    expect(window.sessionStorage.getItem('duing.kakao.link-ticket')).toBeNull();
  });

  it('학번으로 로그인하면 방금 넣은 비밀번호로 연결까지 마치고 원래 가려던 곳으로 이동한다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    const linkRequests = captureLinkRequests();
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3'));
    expect(linkRequests).toEqual([{ linkTicket: 'ticket-1', currentPassword: 'Abcd1234!' }]);
    expect(readKakaoLinkTicket()).toBeNull();
    expect(captureSpy).toHaveBeenCalledWith('kakao_linked', { source: 'login' });
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
  });

  it('로그인 응답을 기다리는 동안에는 연결을 취소할 수 없고, 응답이 오면 그대로 연결한다', async () => {
    arriveWithLinkTicket('홍길동');
    // 로그인 응답을 붙잡아 둔다 — 취소가 늦게 눌려도 진행 중인 제출은 옛 증표로 연결 요청을 보낸다.
    let releaseLogin: () => void = () => undefined;
    const loginGate = new Promise<void>((resolve) => {
      releaseLogin = resolve;
    });
    server.use(
      http.post(`${BASE}/auth/web/login`, async () => {
        await loginGate;
        return HttpResponse.json({ ok: true, data: { user: MEMBER }, message: null });
      }),
    );
    const linkRequests = captureLinkRequests();
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    await waitFor(() => expect(screen.getByRole('button', { name: '카카오 연결 취소' })).toBeDisabled());
    releaseLogin();
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3'));
    expect(linkRequests).toEqual([{ linkTicket: 'ticket-1', currentPassword: 'Abcd1234!' }]);
  });

  it('연결까지 마치고 새 문서가 뜨기를 기다리는 동안에도 연결을 취소할 수 없다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    captureLinkRequests();
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    // 이동 함수는 스텁이라 안내가 남는다 — 느린 회선에서 새 문서가 뜨기 전과 같은 상태다.
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3'));
    expect(screen.getByRole('button', { name: '카카오 연결 취소' })).toBeDisabled();
  });

  it('로그인은 됐는데 연결만 실패하면 자동으로 넘어가지 않고 사유와 계속하기를 보인다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    captureLinkRequests(() =>
      HttpResponse.json(
        { ok: false, data: null, message: '서버 문구', code: 'KAKAO_ACCOUNT_ALREADY_LINKED' },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인했지만 카카오 계정은 연결하지 못했습니다. 이미 다른 계정에 연결된 카카오 계정입니다.',
    );
    expect(hardReplaceSpy).not.toHaveBeenCalled();
    expect(readKakaoLinkTicket()).toBeNull();
    // 화면에 머무는 동안 숨겨진 입력칸에 평문 비밀번호가 남지 않는다.
    expect(screen.getByLabelText('비밀번호')).toHaveValue('');
    // 폼이 숨겨져도 키보드 사용자가 길을 잃지 않는다.
    expect(screen.getByRole('button', { name: '계속하기' })).toHaveFocus();
    // 포커스가 옮겨 가며 알림 낭독이 끊겨도 버튼에서 사유를 다시 듣는다. 숨겨진 학번 칸은 연결 안내를 가리키지 않는다.
    expect(screen.getByRole('button', { name: '계속하기' })).toHaveAccessibleDescription(
      /카카오 계정은 연결하지 못했습니다/,
    );
    expect(screen.getByLabelText('학번')).not.toHaveAttribute('aria-describedby');

    await user.click(screen.getByRole('button', { name: '계속하기' }));
    expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3');
  });

  it('연결만 실패한 화면은 이미 로그인된 상태라 지원서로 돌아갈 방문이어도 "로그인하면" 안내를 숨긴다', async () => {
    arriveWithLinkTicket('홍길동', '/apply/12');
    acceptLogin();
    captureLinkRequests(() =>
      HttpResponse.json(
        { ok: false, data: null, message: '서버 문구', code: 'KAKAO_ACCOUNT_ALREADY_LINKED' },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);
    expect(screen.getByText('로그인하면 지원서 작성으로 이어져요.')).toBeInTheDocument();

    await submitCredentials(user);

    expect(await screen.findByRole('button', { name: '계속하기' })).toBeInTheDocument();
    expect(screen.queryByText('로그인하면 지원서 작성으로 이어져요.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('학번')).not.toHaveAttribute('aria-describedby');
  });

  it('연결 요청이 끊기면 연결하지 못했다고 단정하지 않고 설정에서 확인하라고 안내한다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    captureLinkRequests(() => HttpResponse.error());
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인했지만 카카오 연결 결과를 확인하지 못했습니다. 내 정보 설정에서 연결 상태를 확인해 주세요.',
    );
    expect(hardReplaceSpy).not.toHaveBeenCalled();
    // 서버에서는 연결됐을 수 있다 — 로그아웃 안내는 하는 쪽으로 남긴다.
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
  });

  it('연결 요청이 서버 오류로 끝나면 연결하지 못했다고 단정하지 않고 설정에서 확인하라고 안내한다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    captureLinkRequests(() =>
      HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }),
    );
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인했지만 카카오 연결 결과를 확인하지 못했습니다. 내 정보 설정에서 연결 상태를 확인해 주세요.',
    );
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  it('로그인이 실패하면 연결 증표는 남아 다시 시도할 수 있다', async () => {
    arriveWithLinkTicket('홍길동');
    server.use(
      http.post(`${BASE}/auth/web/login`, () =>
        HttpResponse.json({ ok: false, data: null, message: '자격 오류' }, { status: 401 }),
      ),
    );
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await submitCredentials(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('학번 또는 비밀번호가 올바르지 않습니다.');
    expect(readKakaoLinkTicket()).not.toBeNull();
    expect(screen.getByRole('button', { name: '카카오 연결 취소' })).toBeEnabled();
  });

  it('연결을 취소하면 증표를 버리고 평소 로그인 화면으로 돌아간다', async () => {
    arriveWithLinkTicket('홍길동');
    acceptLogin();
    const linkRequests = captureLinkRequests();
    const user = userEvent.setup();
    renderLoginForm();
    await screen.findByText(/아직 두잉 계정에 연결되지 않았습니다/);

    await user.click(screen.getByRole('button', { name: '카카오 연결 취소' }));

    expect(screen.queryByText(/아직 두잉 계정에 연결되지 않았습니다/)).not.toBeInTheDocument();
    expect(readKakaoLinkTicket()).toBeNull();
    expect(screen.getByRole('button', { name: '카카오 로그인' })).toBeInTheDocument();
    // 취소 버튼이 사라져도 포커스가 body 로 떨어지지 않는다.
    expect(screen.getByLabelText('학번')).toHaveFocus();

    await submitCredentials(user);
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/apply/3'));
    expect(linkRequests).toHaveLength(0);
  });

  it('주소에 연결 표시만 있고 증표가 없으면 평소 로그인 화면이다', async () => {
    mockSearchParams = new URLSearchParams('kakao=link');
    acceptLogin();
    const linkRequests = captureLinkRequests();
    const user = userEvent.setup();
    renderLoginForm();

    // 안내가 뜨지 않아도 학번 칸 포커스는 평소처럼 간다.
    await waitFor(() => expect(screen.getByLabelText('학번')).toHaveFocus());
    expect(screen.getByLabelText('학번')).not.toHaveAttribute('aria-describedby');
    await submitCredentials(user);

    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/me'));
    expect(linkRequests).toHaveLength(0);
  });
});
