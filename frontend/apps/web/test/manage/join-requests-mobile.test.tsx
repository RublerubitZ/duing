import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';

import type { JoinRequestStatus, JoinRequestSummary } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

import JoinRequestsPage from '@/app/manage/clubs/[clubId]/members/requests/page';

/** 가입 요청 화면의 모바일(768px 미만) 모양 — 카드 목록·아래 선택 승인 바·상세 시트. 데스크탑은 join-requests-page.test.tsx. */
const CLUB_ID = 7;
const LIST_URL = `*/clubs/${CLUB_ID}/join-requests`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const conflict = (message: string) => HttpResponse.json({ ok: false, message, data: null }, { status: 409 });

function request(joinRequestId: number, userName: string, status: JoinRequestStatus = 'PENDING'): JoinRequestSummary {
  return {
    joinRequestId,
    userName,
    studentId: `2020000${joinRequestId}`,
    major: '컴퓨터공학과',
    code: 'ABCD1234',
    generation: 12,
    status,
    requestedAt: '2026-08-01T02:00:00Z',
    autoApproved: status === 'APPROVED',
  };
}

let pending: JoinRequestSummary[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get(LIST_URL, ({ request: httpRequest }) => {
    const status = new URL(httpRequest.url).searchParams.get('status');
    if (status === 'APPROVED') return json([request(9, '이영희', 'APPROVED')]);
    return json(status === 'PENDING' ? pending : []);
  }),
  http.get(`${LIST_URL}/:id`, ({ params }) => {
    const found = pending.find((each) => each.joinRequestId === Number(params.id));
    return json({ ...found, phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null });
  }),
  http.get(`${LIST_URL}/:id/phone`, () => json({ phone: '010-1234-5678' })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  pending = [request(1, '홍길동'), request(2, '김철수')];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  mockAddToast.mockClear();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

async function renderPage(readyText = '홍길동') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <JoinRequestsPage params={params} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  await screen.findByText(readyText);
}

const checkbox = (name: string) => screen.getByRole('checkbox', { name });
const bulkBar = () => screen.queryByRole('region', { name: '가입 요청 일괄 작업' });
const requestList = () => screen.getByRole('group', { name: '가입 요청 목록' });

/** 카드를 눌러 상세 시트를 열고 내용이 뜰 때까지 기다린다. */
async function openDetail() {
  await userEvent.click(screen.getByRole('button', { name: /홍길동/ }));
  const sheet = await screen.findByRole('dialog', { name: '홍길동 상세' });
  await within(sheet).findByText('010-****-5678');
  return sheet;
}

/** 상세 시트의 거절을 눌러 확인 창을 띄운다. */
async function askReject(sheet: HTMLElement) {
  await userEvent.click(within(sheet).getByRole('button', { name: '거절' }));
  return screen.findByRole('dialog', { name: '홍길동 님의 가입 요청을 거절할까요?' });
}

/** 승인·거절 요청을 붙잡아 둔다 — 돌려준 함수를 부르면 서버가 답한다. */
function holdDecision(respond: () => Response) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.patch(`${LIST_URL}/1`, async () => {
      await held;
      return respond();
    }),
  );
  return release;
}

/** 뒤로가기 1회. jsdom 의 traversal 은 태스크 큐에 실리므로 popstate 발화 자체를 기다린다(profile-check-prompt 와 같은 하네스). */
async function pressBack() {
  expect(window.history.state.__overlayId).toEqual(expect.any(Number));
  const popped = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    window.history.back();
    await popped;
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

describe('가입 요청(모바일) — 카드 목록', () => {
  it('표 대신 카드로 이름·학과·학번·요청일을 보여주고, 카드 이름으로 동명이인을 구분할 수 있다', async () => {
    await renderPage();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const card = screen.getByRole('button', { name: /홍길동/ });
    expect(card).toHaveAccessibleName(/컴퓨터공학과/);
    expect(card).toHaveAccessibleName(/20200001/);
    expect(card).toHaveTextContent('2026.08.01 요청');
    expect(screen.queryByText('ABCD1234')).not.toBeInTheDocument();
  });

  it('처리된 요청에는 체크박스·전체 선택이 없고 자동 승인 표시는 남으며, 대기 칩의 건수는 그대로다', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: '대기 2' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(checkbox('홍길동 선택'));
    await userEvent.click(screen.getByRole('button', { name: '승인' }));

    expect(await screen.findByText('이영희')).toBeInTheDocument();
    expect(screen.getByText('자동 승인')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(bulkBar()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '대기 2' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('요청이 없으면 전과 같은 빈 상태를 안내하고 대기 칩에 0 을 붙이지 않는다', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '거절' }));
    expect(await screen.findByText('거절된 가입 요청이 없어요')).toBeInTheDocument();

    cleanup();
    pending = [];
    await renderPage('대기 중인 가입 요청이 없어요');
    expect(screen.getByRole('button', { name: '대기' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('가입 요청(모바일) — 선택 승인', () => {
  it('고르면 아래 바가 나타나고, 선택 승인은 고른 요청만 보낸 뒤 초점을 목록으로 옮긴다', async () => {
    let bulkBody: unknown = null;
    server.use(
      http.patch(`${LIST_URL}/bulk-approve`, async ({ request: httpRequest }) => {
        bulkBody = await httpRequest.json();
        pending = pending.slice(1);
        return json({ approvedCount: 1, failures: [] });
      }),
    );
    await renderPage();
    expect(bulkBar()).not.toBeInTheDocument();

    await userEvent.click(checkbox('홍길동 선택'));
    expect(bulkBar()).toHaveTextContent('1명 선택');
    await userEvent.click(screen.getByRole('button', { name: '선택 승인' }));

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('1건을 승인했습니다.'));
    expect(bulkBody).toEqual({ joinRequestIds: [1] });
    expect(bulkBar()).not.toBeInTheDocument();
    expect(requestList()).toHaveFocus();
  });

  it('전체 선택은 일부만 골랐을 때 중간 표시가 되고, 선택 해제로 바가 사라진다', async () => {
    await renderPage();

    await userEvent.click(checkbox('전체 선택'));
    expect(bulkBar()).toHaveTextContent('2명 선택');
    // 화면 아래에 보이는 바는 읽는 순서도 목록 뒤다.
    expect(requestList().compareDocumentPosition(screen.getByText('2명 선택'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await userEvent.click(checkbox('김철수 선택'));
    expect(checkbox('전체 선택')).toBePartiallyChecked();

    await userEvent.click(screen.getByRole('button', { name: '선택 해제' }));
    expect(bulkBar()).not.toBeInTheDocument();
    expect(checkbox('전체 선택')).not.toBePartiallyChecked();
  });

  it('승인에 실패하면 바 안에 서버 문구를 보이고 선택을 남긴다', async () => {
    server.use(http.patch(`${LIST_URL}/bulk-approve`, () => conflict('남은 인원이 부족합니다.')));
    await renderPage();

    await userEvent.click(checkbox('홍길동 선택'));
    await userEvent.click(screen.getByRole('button', { name: '선택 승인' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('남은 인원이 부족합니다.');
    expect(bulkBar()).toContainElement(screen.getByRole('alert'));
    expect(checkbox('홍길동 선택')).toBeChecked();

    // 체크를 풀었다가 다시 골라도 지난 실패 문구가 따라오지 않는다.
    await userEvent.click(checkbox('홍길동 선택'));
    await userEvent.click(checkbox('김철수 선택'));
    expect(bulkBar()).toHaveTextContent('1명 선택');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('일부만 승인되면 결과 창을 띄우고, 닫으면 초점을 목록으로 옮긴다', async () => {
    server.use(
      http.patch(`${LIST_URL}/bulk-approve`, () => {
        pending = pending.slice(1);
        return json({ approvedCount: 1, failures: [{ joinRequestId: 2, reason: '남은 인원이 부족합니다.' }] });
      }),
    );
    await renderPage();

    await userEvent.click(checkbox('전체 선택'));
    await userEvent.click(screen.getByRole('button', { name: '선택 승인' }));

    const result = await screen.findByRole('dialog', { name: '일괄 승인 결과' });
    expect(within(result).getByText('김철수')).toBeInTheDocument();
    await userEvent.click(within(result).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(requestList()).toHaveFocus());
  });
});

describe('가입 요청(모바일) — 상세 시트', () => {
  it('내용을 불러오기 전에도 시트 이름은 누구의 상세인지 알려준다', async () => {
    server.use(http.get(`${LIST_URL}/1`, () => delay('infinite')));
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: /홍길동/ }));
    expect(await screen.findByRole('dialog', { name: '홍길동 상세' })).toBeInTheDocument();
  });

  it('번호 보기로 원본을 받아오고, 승인하면 시트가 닫히며 초점이 목록으로 간다', async () => {
    server.use(
      http.patch(`${LIST_URL}/1`, () => {
        pending = pending.slice(1);
        return json({ result: 'APPROVED' });
      }),
    );
    await renderPage();
    const sheet = await openDetail();
    expect(within(sheet).getByText('ABCD1234')).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole('button', { name: '번호 보기' }));
    expect(await within(sheet).findByText('010-1234-5678')).toBeInTheDocument();

    // 읽는 순서도 보이는 순서(거절 → 승인)와 같다.
    const actions = within(sheet)
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((label) => label === '승인' || label === '거절');
    expect(actions).toEqual(['거절', '승인']);

    await userEvent.click(within(sheet).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(screen.queryByText('홍길동')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockAddToast).toHaveBeenCalledWith('가입 요청을 승인했습니다.');
    await waitFor(() => expect(requestList()).toHaveFocus());
  });

  it('처리하지 않고 닫으면 눌렀던 카드로 초점이 돌아간다', async () => {
    await renderPage();
    const sheet = await openDetail();
    await userEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /홍길동/ })).toHaveFocus());
  });

  it('보내는 동안에는 Esc·닫기·뒤로 가기로 닫히지 않고, 실패하면 시트 안에 서버 문구를 보인다', async () => {
    const release = holdDecision(() => conflict('이미 처리된 요청입니다.'));
    await renderPage();
    const sheet = await openDetail();
    await userEvent.click(within(sheet).getByRole('button', { name: '승인' }));

    // 바깥 누르기·아래로 밀기는 busy 가 막는다(sheet-busy-guard.test.tsx) — 여기서는 넘겼는지만 본다.
    await waitFor(() => expect(sheet).toHaveAttribute('aria-busy', 'true'));
    expect(within(sheet).getByRole('button', { name: '닫기' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await pressBack();
    expect(screen.getByRole('dialog', { name: '홍길동 상세' })).toBeInTheDocument();

    release();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이미 처리된 요청입니다.');
    // 다 보낸 뒤에는 뒤로 가기로 닫힌다.
    await pressBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('거절은 확인 창에서 한 번 더 눌러야 보내고, 처리되면 시트까지 닫고 초점을 목록으로 옮긴다', async () => {
    let decisionBody: unknown = null;
    server.use(
      http.patch(`${LIST_URL}/1`, async ({ request: httpRequest }) => {
        decisionBody = await httpRequest.json();
        pending = pending.slice(1);
        return json({ result: 'REJECTED' });
      }),
    );
    await renderPage();
    const sheet = await openDetail();
    const confirm = await askReject(sheet);
    expect(decisionBody).toBeNull();

    await userEvent.click(within(confirm).getByRole('button', { name: '거절' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(decisionBody).toMatchObject({ status: 'REJECTED' });
    expect(mockAddToast).toHaveBeenCalledWith('가입 요청을 거절했습니다.');
    await waitFor(() => expect(requestList()).toHaveFocus());
  });

  it('거절 확인 창은 취소·뒤로 가기로 그 창만 닫히고, 초점이 거절 버튼으로 돌아간다', async () => {
    let sent = false;
    server.use(
      http.patch(`${LIST_URL}/1`, () => {
        sent = true;
        return json({ result: 'REJECTED' });
      }),
    );
    await renderPage();
    const sheet = await openDetail();

    await userEvent.click(within(await askReject(sheet)).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: '거절' })).toHaveFocus());

    await askReject(sheet);
    await pressBack();
    expect(screen.getByRole('dialog', { name: '홍길동 상세' })).toBeInTheDocument();
    expect(sent).toBe(false);
  });

  it('거절에 실패하면 확인 창 안에만 서버 문구를 보이고, 취소하면 지운다', async () => {
    server.use(http.patch(`${LIST_URL}/1`, () => conflict('이미 처리된 요청입니다.')));
    await renderPage();
    const sheet = await openDetail();
    const confirm = await askReject(sheet);
    await userEvent.click(within(confirm).getByRole('button', { name: '거절' }));

    expect(await within(confirm).findByRole('alert')).toHaveTextContent('이미 처리된 요청입니다.');
    expect(within(sheet).queryByText('이미 처리된 요청입니다.')).not.toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: '취소' }));
    expect(screen.queryByText('이미 처리된 요청입니다.')).not.toBeInTheDocument();
  });

  it('거절을 보내는 동안에는 Esc·뒤로 가기로 확인 창도 시트도 닫히지 않는다', async () => {
    const release = holdDecision(() => conflict('이미 처리된 요청입니다.'));
    await renderPage();
    const sheet = await openDetail();
    const confirm = await askReject(sheet);
    await userEvent.click(within(confirm).getByRole('button', { name: '거절' }));
    await waitFor(() => expect(confirm).toHaveAttribute('aria-busy', 'true'));

    await userEvent.keyboard('{Escape}');
    await pressBack();
    expect(confirm).toBeInTheDocument();
    expect(sheet).toBeInTheDocument();

    release();
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('이미 처리된 요청입니다.');
  });

  it('보내는 중에 화면이 넓어져도 옆 패널의 버튼은 잠겨 있다', async () => {
    const release = holdDecision(() => conflict('이미 처리된 요청입니다.'));
    await renderPage();
    const sheet = await openDetail();
    await userEvent.click(within(sheet).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sheet).toHaveAttribute('aria-busy', 'true'));

    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));

    const panel = screen.getByRole('complementary', { name: '홍길동 상세' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: '승인' })).toBeDisabled();
    release();
    expect(await within(panel).findByRole('alert')).toHaveTextContent('이미 처리된 요청입니다.');
  });
});
