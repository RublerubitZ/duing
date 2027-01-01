import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import type { User } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { KakaoLinkPasswordDialog } from '@/app/me/settings/_components/KakaoLinkPasswordDialog';
import { KakaoLinkSetting } from '@/app/me/settings/_components/KakaoLinkSetting';
import { readKakaoLinkTicket, saveKakaoLinkTicket } from '@/app/_lib/kakaoLogin';

const captureSpy = vi.hoisted(() => vi.fn());
vi.mock('posthog-js', () => ({ default: { capture: captureSpy } }));

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });
const assignSpy = vi.fn();

const MEMBER: User = {
  id: 7,
  studentId: '20261234',
  name: '테스터',
  phone: '010-0000-0000',
  grade: 'FRESHMAN',
  role: 'STUDENT',
};

function TestRow({ label, value, action }: { label: string; value: ReactNode; action?: ReactNode }) {
  return (
    <div data-testid="kakao-row">
      <span>{label}</span>
      <span data-testid="kakao-row-value">{value}</span>
      {action}
    </div>
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
  useAuthStore.getState().setSession(MEMBER);
});

afterEach(() => {
  server.resetHandlers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  assignSpy.mockClear();
  captureSpy.mockClear();
  window.history.replaceState(null, '', '/me/settings');
  window.localStorage.clear();
  window.sessionStorage.clear();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});

// 연결 상태를 서버처럼 들고 있다 — 연결·해제 요청이 상태를 바꾸고, 다시 조회하면 바뀐 값을 준다.
function serveKakaoLink(initiallyLinked: boolean) {
  const linkRequests: unknown[] = [];
  const serverState = { linked: initiallyLinked, linkRequests, unlinkCount: 0, statusRequestCount: 0 };
  server.use(
    http.get(`${BASE}/users/me/kakao-link`, () => {
      serverState.statusRequestCount += 1;
      return HttpResponse.json({
        ok: true,
        data: { linked: serverState.linked, linkedAt: serverState.linked ? '2026-12-18T01:00:00Z' : null },
        message: null,
      });
    }),
    http.post(`${BASE}/users/me/kakao-link`, async ({ request }) => {
      serverState.linkRequests.push(await request.json());
      serverState.linked = true;
      return new HttpResponse(null, { status: 201 });
    }),
    http.delete(`${BASE}/users/me/kakao-link`, () => {
      serverState.unlinkCount += 1;
      serverState.linked = false;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return serverState;
}

function renderSetting(
  { isAdmin, isMemberError = false }: { isAdmin?: boolean; isMemberError?: boolean } = { isAdmin: false },
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <KakaoLinkSetting Row={TestRow} isAdmin={isAdmin} isMemberError={isMemberError} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

// 뒤로가기 — 열린 창은 히스토리 엔트리를 하나 물고 있다가 뒤로가기를 닫기로 받는다(backDismiss).
async function pressBack() {
  const popped = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    window.history.back();
    await popped;
  });
}

function arriveFromKakao(kakaoNickname: string | null) {
  saveKakaoLinkTicket({ linkTicket: 'ticket-2', kakaoNickname });
  window.history.replaceState(null, '', '/me/settings?kakao=link');
}

const LINK_OUTCOME_UNKNOWN_MESSAGE =
  '카카오 연결 결과를 확인하지 못했습니다. 다시 시도하거나, 창을 닫고 연결 상태를 확인해 주세요.';

describe('설정의 카카오 로그인 행', () => {
  it('연결하지 않은 회원에게는 연결 안 됨과 연결하기 버튼을 보인다', async () => {
    serveKakaoLink(false);

    renderSetting();

    expect(await screen.findByText('연결 안 됨')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연결하기' })).toBeInTheDocument();
  });

  it('관리자에게는 연결하기 대신 사용할 수 없다고 알린다', async () => {
    serveKakaoLink(false);
    renderSetting({ isAdmin: true });
    expect(await screen.findByText('관리자 계정은 사용할 수 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('연결한 뒤 관리자가 된 회원에게는 사용할 수 없다고 알리고 해제만 남기며, 해제해도 포커스를 잃지 않는다', async () => {
    serveKakaoLink(true);
    const user = userEvent.setup();
    renderSetting({ isAdmin: true });

    expect(await screen.findByText('연결됨 · 관리자 계정은 사용할 수 없습니다')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '연결 해제' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '해제' }));

    const blockedNotice = await screen.findByText('관리자 계정은 사용할 수 없습니다');
    expect(screen.queryByRole('button', { name: '연결하기' })).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(blockedNotice.parentElement).toContainElement(document.activeElement as HTMLElement);
  });

  it('회원 정보를 받기 전에는 연결하기를 보이지 않는다', async () => {
    const serverState = serveKakaoLink(false);
    renderSetting({});
    await waitFor(() => expect(serverState.statusRequestCount).toBe(1));
    // 연결 상태가 화면에 반영될 시간을 준 뒤에 본다 — 반영 전에는 누구에게도 버튼이 없다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByRole('button', { name: '연결하기' })).not.toBeInTheDocument();
  });

  it('회원 정보를 받지 못했으면 확인하지 못했다고 알린다 — 이미 연결한 회원은 그대로 해제할 수 있다', async () => {
    serveKakaoLink(false);
    const { unmount } = renderSetting({ isMemberError: true });
    expect(await screen.findByText('확인하지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '연결하기' })).not.toBeInTheDocument();
    unmount();

    serveKakaoLink(true);
    renderSetting({ isMemberError: true });
    expect(await screen.findByRole('button', { name: '연결 해제' })).toBeInTheDocument();
  });

  it('연결하기를 누르면 설정에서 시작한 연결로 적어 두고 카카오로 이동한다', async () => {
    serveKakaoLink(false);
    vi.stubGlobal('location', { ...window.location, assign: assignSpy });
    const user = userEvent.setup();
    renderSetting();

    await user.click(await screen.findByRole('button', { name: '연결하기' }));

    const authorizeUrl = new URL(String(assignSpy.mock.calls[0]?.[0]));
    const storedAttempt = window.localStorage.getItem(
      `duing.kakao.state.${authorizeUrl.searchParams.get('state')}`,
    );
    expect(JSON.parse(storedAttempt ?? '{}')).toMatchObject({ intent: 'link', next: null, rememberMe: false });
  });

  it('연결한 회원에게는 연결일과 연결 해제 버튼을 보인다', async () => {
    serveKakaoLink(true);

    renderSetting();

    expect(await screen.findByText('연결됨 · 2026.12.18')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '연결 해제' })).toBeInTheDocument();
  });

  it('연결 해제는 한 번 확인한 뒤 해제하고 연결 안 됨으로 바뀐다', async () => {
    window.localStorage.setItem('duing.kakao.used', '1');
    const serverState = serveKakaoLink(true);
    const user = userEvent.setup();
    renderSetting();

    await user.click(await screen.findByRole('button', { name: '연결 해제' }));
    const confirmDialog = await screen.findByRole('dialog');
    expect(serverState.unlinkCount).toBe(0);
    await user.click(within(confirmDialog).getByRole('button', { name: '해제' }));

    expect(await screen.findByText('연결 안 됨')).toBeInTheDocument();
    expect(serverState.unlinkCount).toBe(1);
    expect(window.localStorage.getItem('duing.kakao.used')).toBeNull();
    // 확인 창을 연 버튼이 사라져도 포커스는 행의 동작 칸에 남는다.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '연결하기' }).parentElement).toHaveFocus(),
    );
  });

  it('해제하지 못하면 확인 창 안에 알리고 연결됨으로 남는다', async () => {
    serveKakaoLink(true);
    server.use(
      http.delete(`${BASE}/users/me/kakao-link`, () =>
        HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderSetting();

    await user.click(await screen.findByRole('button', { name: '연결 해제' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: '해제' }));

    expect(await within(confirmDialog).findByRole('alert')).toHaveTextContent(
      '카카오 연결을 해제하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('연결됨 · 2026.12.18')).toBeInTheDocument();
  });

  it('연결 상태를 받지 못하면 확인하지 못했다고 알리고 버튼을 보이지 않는다', async () => {
    server.use(
      http.get(`${BASE}/users/me/kakao-link`, () =>
        HttpResponse.json({ ok: false, data: null, message: '오류' }, { status: 500 }),
      ),
    );

    renderSetting();

    expect(await screen.findByText('확인하지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '연결하기' })).not.toBeInTheDocument();
  });
});

describe('카카오를 다녀온 뒤의 비밀번호 확인', () => {
  it('증표를 들고 돌아오면 어떤 카카오 계정인지 보여 주며 비밀번호를 묻는다', async () => {
    serveKakaoLink(false);
    arriveFromKakao('홍길동');

    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    expect(
      within(passwordDialog).getByText(
        "카카오 계정 '홍길동'을(를) 연결합니다. 본인 계정이 맞는지 확인해 주세요.",
      ),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('닉네임이 없으면 계정 이름 없이 안내한다', async () => {
    serveKakaoLink(false);
    arriveFromKakao(null);

    renderSetting();

    expect(
      await screen.findByText('지금 이 브라우저에 로그인된 카카오 계정이 연결됩니다.'),
    ).toBeInTheDocument();
  });

  it('비밀번호를 넣으면 연결하고 창을 닫는다', async () => {
    const serverState = serveKakaoLink(false);
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(serverState.linkRequests).toEqual([{ linkTicket: 'ticket-2', currentPassword: 'Abcd1234!' }]);
    expect(readKakaoLinkTicket()).toBeNull();
    expect(captureSpy).toHaveBeenCalledWith('kakao_linked', { source: 'settings' });
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
    expect(await screen.findByText('연결됨 · 2026.12.18')).toBeInTheDocument();
    // 여는 버튼 없이 열린 창이라, 닫히면 포커스를 행의 동작 칸으로 보낸다.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '연결 해제' }).parentElement).toHaveFocus(),
    );
  });

  it('연결 요청 중에는 ESC·뒤로가기로 창이 닫히지 않고 증표도 남는다', async () => {
    serveKakaoLink(false);
    server.use(
      http.post(`${BASE}/users/me/kakao-link`, async () => {
        await delay('infinite');
        return new HttpResponse(null, { status: 201 });
      }),
    );
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));
    await waitFor(() => expect(within(passwordDialog).getByRole('button', { name: '취소' })).toBeDisabled());

    await user.keyboard('{Escape}');
    await pressBack();

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(readKakaoLinkTicket()).not.toBeNull();
  });

  it('비밀번호가 틀리면 창을 닫지 않고 알려 주며 다시 넣을 수 있다', async () => {
    serveKakaoLink(false);
    server.use(
      http.post(`${BASE}/users/me/kakao-link`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '서버 문구', code: 'INVALID_CURRENT_PASSWORD' },
          { status: 400 },
        ),
      ),
    );
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Wrong-password1!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('현재 비밀번호가 맞지 않습니다.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(readKakaoLinkTicket()).not.toBeNull();
    // 보낸 비밀번호는 입력칸에 남기지 않는다 — 다시 넣게 한다.
    expect(within(passwordDialog).getByLabelText('현재 비밀번호')).toHaveValue('');
    expect(within(passwordDialog).getByRole('button', { name: '연결하기' })).toBeEnabled();
  });

  it('증표가 만료됐으면 알려 주고 증표를 버린다', async () => {
    serveKakaoLink(false);
    server.use(
      http.post(`${BASE}/users/me/kakao-link`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '서버 문구', code: 'KAKAO_LINK_TICKET_INVALID' },
          { status: 400 },
        ),
      ),
    );
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '시간이 지났습니다. 카카오 로그인을 다시 시도해 주세요.',
    );
    expect(readKakaoLinkTicket()).toBeNull();
    // 같은 증표로 다시 보내도 같은 결과다 — 제출을 막고 취소만 남긴다.
    expect(within(passwordDialog).getByRole('button', { name: '연결하기' })).toBeDisabled();
  });

  it('연결 요청이 끊기면 실패로 단정하지 않고, 상태를 다시 조회하며 같은 증표로 다시 시도할 수 있다', async () => {
    const serverState = serveKakaoLink(false);
    server.use(http.post(`${BASE}/users/me/kakao-link`, () => HttpResponse.error(), { once: true }));
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await screen.findByText('연결 안 됨');
    const statusRequestsBeforeLink = serverState.statusRequestCount;
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(LINK_OUTCOME_UNKNOWN_MESSAGE);
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
    await waitFor(() => expect(serverState.statusRequestCount).toBeGreaterThan(statusRequestsBeforeLink));
    expect(readKakaoLinkTicket()).not.toBeNull();
    expect(within(passwordDialog).getByLabelText('현재 비밀번호')).toHaveValue('');

    // 같은 쌍의 재연결은 서버에서 멱등이라, 이미 저장됐어도 다시 보내면 성공으로 끝난다.
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(serverState.linkRequests).toEqual([{ linkTicket: 'ticket-2', currentPassword: 'Abcd1234!' }]);
  });

  it('연결 요청에 서버 오류(5xx)가 오면 실패로 단정하지 않고 증표를 남긴다', async () => {
    serveKakaoLink(false);
    server.use(
      http.post(`${BASE}/users/me/kakao-link`, () =>
        HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 502 }),
      ),
    );
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), 'Abcd1234!');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(LINK_OUTCOME_UNKNOWN_MESSAGE);
    expect(readKakaoLinkTicket()).not.toBeNull();
    expect(within(passwordDialog).getByLabelText('현재 비밀번호')).toHaveValue('');
    expect(within(passwordDialog).getByRole('button', { name: '연결하기' })).toBeEnabled();
  });

  it('공백만 입력하면 요청을 보내지 않고 비밀번호를 넣으라고 알린다', async () => {
    const serverState = serveKakaoLink(false);
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await user.type(within(passwordDialog).getByLabelText('현재 비밀번호'), '   ');
    await user.click(within(passwordDialog).getByRole('button', { name: '연결하기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('현재 비밀번호를 입력해 주세요.');
    expect(serverState.linkRequests).toHaveLength(0);
    expect(readKakaoLinkTicket()).not.toBeNull();
  });

  it('취소하면 증표를 버리고 연결하지 않는다', async () => {
    const serverState = serveKakaoLink(false);
    arriveFromKakao('홍길동');
    const user = userEvent.setup();
    renderSetting();

    const passwordDialog = await screen.findByRole('dialog');
    await screen.findByText('연결 안 됨');
    await user.click(within(passwordDialog).getByRole('button', { name: '취소' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(readKakaoLinkTicket()).toBeNull();
    expect(serverState.linkRequests).toHaveLength(0);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '연결하기' }).parentElement).toHaveFocus(),
    );
  });

  it('입력만 하고 닫았다가 다시 열면 입력칸이 비어 있다', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const pendingLink = { linkTicket: 'ticket-2', kakaoNickname: '홍길동' };
    const renderDialog = (link: typeof pendingLink | null) => (
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <KakaoLinkPasswordDialog pendingLink={link} onLinked={vi.fn()} onCancel={vi.fn()} />
        </ApiClientProvider>
      </QueryClientProvider>
    );
    const user = userEvent.setup();
    const view = render(renderDialog(pendingLink));

    await user.type(screen.getByLabelText('현재 비밀번호'), 'Abcd1234!');
    view.rerender(renderDialog(null));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    view.rerender(renderDialog(pendingLink));

    expect(await screen.findByLabelText('현재 비밀번호')).toHaveValue('');
  });

  it('주소에 연결 표시만 있고 증표가 없으면 창을 열지 않는다', async () => {
    serveKakaoLink(false);
    window.history.replaceState(null, '', '/me/settings?kakao=link');

    renderSetting();

    expect(await screen.findByText('연결 안 됨')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
