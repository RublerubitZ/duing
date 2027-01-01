import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminClubSummary } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminClubsListPage } from '@/app/admin/clubs/_pages/AdminClubsListPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

let search = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin/clubs',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 동아리 관리 목록의 모바일(768px 미만) 모양 — 승인 상자·줄 목록·관리 시트. 데스크탑 표는 admin-clubs-table.test.tsx. */
const NOW = new Date('2026-12-28T12:00:00+09:00');
const PAGE_SIZE = 20;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const conflict = (message: string) => HttpResponse.json({ ok: false, message, data: null }, { status: 409 });

function club(id: number, name: string, overrides: Partial<AdminClubSummary> = {}): AdminClubSummary {
  return {
    id, name, category: 'ACADEMIC', division: null, college: null, logoUrl: null,
    status: 'ACTIVE', tags: [], leaderId: 1, leaderName: '홍길동', leaderStudentId: '20200001',
    centralClub: false, facilitySecuredTimeTarget: false, rejectionReason: null,
    statusChangedAt: null, statusChangedByName: null, pendingSince: null, registration: null,
    ...overrides,
  };
}
const pendingClub = (id: number, name: string, overrides: Partial<AdminClubSummary> = {}) =>
  club(id, name, { status: 'PENDING_APPROVAL', pendingSince: '2026-12-25T01:00:00Z', ...overrides });

let clubs: AdminClubSummary[] = [];
let decisions: Array<{ path: string; body: unknown }> = [];
let listRequests: string[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/admin/clubs', ({ request }) => {
    const params = new URL(request.url).searchParams;
    listRequests.push(params.toString());
    const status = params.get('status');
    const page = Number(params.get('page') ?? 0);
    const keyword = params.get('keyword') ?? '';
    const matched = clubs.filter((each) => (status === null || each.status === status) && each.name.includes(keyword));
    return json({
      content: matched.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
      page,
      size: PAGE_SIZE,
      totalElements: matched.length,
      totalPages: Math.ceil(matched.length / PAGE_SIZE),
      hasNext: matched.length > (page + 1) * PAGE_SIZE,
    });
  }),
  http.patch('*/admin/clubs/:id/:field', async ({ request, params }) => {
    const body = await request.json();
    decisions.push({ path: `${params.id}/${params.field}`, body });
    if (params.field === 'status') {
      clubs = clubs.map((each) => (each.id === Number(params.id) ? { ...each, status: 'ACTIVE' } : each));
    }
    return json(null);
  }),
  http.post('*/admin/clubs/:id/:action', ({ params }) => {
    decisions.push({ path: `${params.id}/${params.action}`, body: null });
    return json({ rejectedApplicationCount: 3, rejectedJoinRequestCount: 1 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 확인 창은 열린 직후의 확정을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  clubs = [pendingClub(1, '달빛러너'), club(2, '새벽별'), club(3, '모두의책상')];
  decisions = [];
  listRequests = [];
  search = '';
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const clubList = () => screen.getByRole('group', { name: '동아리 목록' });
const pendingBox = () => screen.queryByRole('region', { name: '승인을 기다리는 동아리' });
const filterTab = (name: string) => screen.getByRole('tab', { name });

function setDesktop(next: boolean) {
  isDesktop = next;
  act(() => widthListeners.forEach((notify) => notify()));
}

/** 뒤로 가기 — jsdom 의 popstate 는 비동기라 도착할 때까지 기다린다. */
async function pressBack() {
  await act(async () => {
    const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    window.history.back();
    await popped;
  });
}

async function renderPage(ready: { role: string; name?: string | RegExp } = { role: 'button', name: '새벽별 관리' }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminClubsListPage />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  await screen.findByRole(ready.role, { name: ready.name });
  return queryClient;
}

async function openSheet(name = '새벽별') {
  await userEvent.click(screen.getByRole('button', { name: `${name} 관리` }));
  return screen.findByRole('dialog', { name: `${name} 관리` });
}

/** 시트의 할 일을 눌러 확인 창을 띄우고, 두 번 두드림으로 보는 시간을 넘긴다. */
async function openConfirm(sheet: HTMLElement, action: RegExp, confirmTitle: string) {
  await userEvent.click(within(sheet).getByRole('button', { name: action }));
  const confirm = await screen.findByRole('dialog', { name: confirmTitle });
  passDoubleTapWindow();
  return confirm;
}

const press = (dialog: HTMLElement, name: string) => userEvent.click(within(dialog).getByRole('button', { name }));

describe('동아리 관리 목록 — 모바일', () => {
  it('승인 대기는 맨 위 상자에, 목록은 전체로 시작하고 승인 대기 알약은 따로 두지 않는다', async () => {
    await renderPage();

    const box = pendingBox();
    expect(box).not.toBeNull();
    expect(box).toHaveTextContent('달빛러너');
    expect(box).toHaveTextContent('3일 전부터 대기');
    expect(filterTab('전체')).toHaveAttribute('aria-selected', 'true');
    // jsdom 에는 CSS 가 없어 숨김은 클래스로 본다(실제 화면은 브라우저 확인).
    expect(filterTab('승인 대기')).toHaveClass('max-md:hidden');
    expect(within(clubList()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('상자에서 승인하면 확인 창을 거쳐 처리하고 초점은 목록으로 간다', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '달빛러너 승인' }));
    const confirm = await screen.findByRole('dialog', { name: '승인' });
    passDoubleTapWindow();
    await press(confirm, '승인');

    await waitFor(() => expect(pendingBox()).not.toBeInTheDocument());
    expect(decisions).toEqual([{ path: '1/status', body: { status: 'ACTIVE' } }]);
    await waitFor(() => expect(clubList()).toHaveFocus());
  });

  it('확인 창이 뜬 직후의 확정은 두 번 두드린 것으로 보고 흘려보낸다', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '달빛러너 승인' }));
    const confirm = await screen.findByRole('dialog', { name: '승인' });
    await press(confirm, '승인');
    expect(confirm).toBeInTheDocument();
    expect(decisions).toHaveLength(0);

    passDoubleTapWindow();
    await press(confirm, '승인');
    await waitFor(() => expect(decisions).toHaveLength(1));
  });

  it('상자에서 거절하면 적은 사유를 함께 보낸다', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '달빛러너 거절' }));
    const confirm = await screen.findByRole('dialog', { name: '거절' });
    passDoubleTapWindow();
    await userEvent.type(within(confirm).getByRole('textbox'), '회칙이 비어 있습니다.');
    await press(confirm, '거절');
    await waitFor(() =>
      expect(decisions).toEqual([
        { path: '1/status', body: { status: 'REJECTED', rejectionReason: '회칙이 비어 있습니다.' } },
      ]),
    );
  });

  it('심사 중 학생 신청은 상자와 시트 어디에도 바로 승인하는 버튼이 없다', async () => {
    clubs = [pendingClub(4, '별빛천문', { leaderName: null, registration: { memberCount: 26 } })];
    await renderPage({ role: 'button', name: '별빛천문 관리' });

    const box = within(screen.getByRole('region', { name: '승인을 기다리는 동아리' }));
    expect(box.getByRole('link', { name: '별빛천문 신청서 보기' })).toHaveAttribute('href', '/admin/clubs/4');
    expect(box.getByText('학생 신청')).toBeInTheDocument();
    expect(box.queryByRole('button')).not.toBeInTheDocument();

    const sheet = await openSheet('별빛천문');
    expect(within(sheet).getByRole('link', { name: /신청서 보기/ })).toHaveAttribute('href', '/admin/clubs/4');
    expect(within(sheet).queryByRole('button', { name: /승인|거절/ })).not.toBeInTheDocument();
  });

  it('승인 대기가 많으면 다섯 곳만 보이고, 모두 보기를 누르면 목록이 승인 대기로 바뀐다', async () => {
    clubs = [...Array.from({ length: 7 }, (_, index) => pendingClub(index + 10, `신청${index + 1}`)), club(2, '새벽별')];
    await renderPage();
    await userEvent.type(screen.getByRole('searchbox'), '신청1{Enter}');
    const box = screen.getByRole('region', { name: '승인을 기다리는 동아리' });
    expect(within(box).getAllByRole('listitem')).toHaveLength(5);

    await userEvent.click(within(box).getByRole('button', { name: '승인 대기 7곳 모두 보기' }));
    expect(clubList()).toHaveFocus();
    await waitFor(() => expect(within(clubList()).getAllByRole('listitem')).toHaveLength(7));
    expect(pendingBox()).not.toBeInTheDocument();
    expect(filterTab('승인 대기')).toHaveAttribute('aria-selected', 'true');
    expect(filterTab('승인 대기')).not.toHaveClass('max-md:hidden');
    // 검색어가 남으면 '7곳 모두 보기'와 목록 수가 어긋난다.
    expect(screen.getByRole('searchbox')).toHaveValue('');

    // 고른 알약을 다시 눌러도 그대로고, 다른 알약을 누르면 상자가 돌아온다.
    await userEvent.click(filterTab('승인 대기'));
    expect(filterTab('승인 대기')).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(filterTab('운영 중'));
    expect(await screen.findByRole('region', { name: '승인을 기다리는 동아리' })).toBeInTheDocument();
  });

  it('대기 시작이 오늘이면 오늘부터 대기, 시각을 모르면 적지 않는다', async () => {
    clubs = [
      pendingClub(1, '오늘신청', { pendingSince: '2026-12-28T00:30:00Z' }),
      pendingClub(2, '시각모름', { pendingSince: undefined }),
    ];
    await renderPage({ role: 'button', name: '오늘신청 관리' });
    const [today, unknown] = within(screen.getByRole('region', { name: '승인을 기다리는 동아리' })).getAllByRole('listitem');
    expect(today).toHaveTextContent('오늘부터 대기');
    expect(unknown).not.toHaveTextContent('대기');
  });

  it('상자 조회가 실패하면 목록은 그대로 두고 다시 시도할 수 있다', async () => {
    let isFailing = true;
    server.use(
      http.get('*/admin/clubs', ({ request }) => {
        if (isFailing && new URL(request.url).searchParams.get('status') === 'PENDING_APPROVAL') return conflict('실패');
        return undefined;
      }),
    );
    await renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('승인 대기 동아리를 불러오지 못했습니다.');
    isFailing = false;
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('region', { name: '승인을 기다리는 동아리' })).toBeInTheDocument();
  });

  it('신호 화면에는 상자와 관리 버튼이 없고 살펴볼 점을 보인다', async () => {
    search = 'signal=JOIN_REQUEST_WAITING';
    clubs = [
      club(2, '새벽별', {
        signalDetail: {
          operatorsLastActiveAt: null,
          resultWaiting: null,
          joinRequestWaiting: { requestCount: 3, oldestRequestedAt: '2026-12-10T01:00:00Z' },
        },
      }),
    ];
    await renderPage({ role: 'link', name: /새벽별/ });
    expect(clubList()).toHaveTextContent('운영진');
    expect(clubList()).toHaveTextContent('18일');
    expect(pendingBox()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '새벽별 관리' })).not.toBeInTheDocument();
  });

  it('쪽을 넘겨도 초점은 목록 묶음에 남는다', async () => {
    clubs = Array.from({ length: 25 }, (_, index) => club(index + 1, `동아리${index + 1}`));
    await renderPage({ role: 'button', name: '동아리1 관리' });
    await userEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(await screen.findByRole('button', { name: '동아리25 관리' })).toBeInTheDocument();
    expect(clubList()).toHaveFocus();
  });
});

describe('동아리 관리 시트', () => {
  it('할 일마다 결과를 함께 적고, 확인 창을 취소하면 시트로 돌아온다', async () => {
    await renderPage();
    const sheet = await openSheet();
    expect(within(sheet).getByRole('button', { name: /운영 중단/ })).toHaveTextContent('진행 중인 모집을 모두 마감합니다');

    const confirm = await openConfirm(sheet, /운영 중단/, '운영 중단');
    await press(confirm, '취소');
    await waitFor(() => expect(confirm).not.toBeInTheDocument());
    expect(sheet).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /운영 중단/ })).toHaveFocus();
  });

  it('처리에 성공하면 시트까지 닫고 초점은 목록으로, 그 뒤 다른 시트를 그냥 닫으면 누른 버튼으로 돌아간다', async () => {
    await renderPage();
    const confirm = await openConfirm(await openSheet(), /중앙동아리 지정/, '중앙동아리 지정');
    await press(confirm, '확인');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(decisions).toEqual([{ path: '2/central-club', body: { centralClub: true } }]);
    await waitFor(() => expect(clubList()).toHaveFocus());

    const nextSheet = await openSheet('모두의책상');
    await press(nextSheet, '닫기');
    await waitFor(() => expect(nextSheet).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: '모두의책상 관리' })).toHaveFocus());
  });

  // 되돌리기 어려운 처리라 창마다 막는지 본다(승인·거절 창은 위 상자 테스트).
  it.each<[string, RegExp, string, string]>([
    ['중앙동아리', /중앙동아리 지정/, '중앙동아리 지정', '확인'],
    ['확보 대상', /확보 대상 지정/, '기본 확보 시간 대상 지정', '확인'],
    ['미결 정리', /남은 미결 정리/, '멈춘시계의 남은 미결을 정리할까요?', '정리하기'],
  ])('%s 창도 뜬 직후의 확정은 흘려보낸다', async (_label, action, title, confirmName) => {
    clubs = [club(7, '멈춘시계', { status: 'INACTIVE', undecidedApplicationCount: 3, pendingJoinRequestCount: 1 })];
    await renderPage({ role: 'button', name: '멈춘시계 관리' });
    const sheet = await openSheet('멈춘시계');
    await userEvent.click(within(sheet).getByRole('button', { name: action }));
    const confirm = await screen.findByRole('dialog', { name: title });
    await press(confirm, confirmName);
    expect(confirm).toBeInTheDocument();
    expect(decisions).toHaveLength(0);

    passDoubleTapWindow();
    await press(confirm, confirmName);
    await waitFor(() => expect(decisions).toHaveLength(1));
    // 처리에 성공하면 시트까지 닫히고 초점은 목록이다.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(clubList()).toHaveFocus());
  });

  it('시트에서 삭제하면 시트까지 닫히고 초점은 목록이다', async () => {
    clubs = [club(8, '빈교실', { status: 'INACTIVE' }), club(2, '새벽별')];
    await renderPage();
    const confirm = await openConfirm(await openSheet('빈교실'), /^삭제/, '동아리 삭제');
    await userEvent.type(within(confirm).getByLabelText('동아리명 입력 확인'), '빈교실');
    await press(confirm, '삭제');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(decisions).toHaveLength(1);
    await waitFor(() => expect(clubList()).toHaveFocus());
  });

  it('실패하면 까닭을 확인 창에 보이고 확인 창도 시트도 그대로 둔다', async () => {
    server.use(http.patch('*/admin/clubs/:id/status', () => conflict('동시에 수정되었어요.')));
    await renderPage();
    const sheet = await openSheet();
    const confirm = await openConfirm(sheet, /운영 중단/, '운영 중단');
    await press(confirm, '운영 중단');
    expect(await within(confirm).findByText(/동시에 수정되었어요/)).toBeInTheDocument();
    expect(sheet).toBeInTheDocument();
  });

  it('요청을 보내는 동안에는 Esc·뒤로 가기로 확인 창도 시트도 닫히지 않는다', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('*/admin/clubs/:id/status', async () => {
        await held;
        return conflict('동시에 수정되었어요.');
      }),
    );
    await renderPage();
    const sheet = await openSheet();
    const confirm = await openConfirm(sheet, /운영 중단/, '운영 중단');
    await press(confirm, '운영 중단');
    await waitFor(() => expect(confirm).toHaveAttribute('aria-busy', 'true'));

    await userEvent.keyboard('{Escape}');
    await pressBack();
    expect(confirm).toBeInTheDocument();
    expect(sheet).toBeInTheDocument();
    release();
    expect(await within(confirm).findByText(/동시에 수정되었어요/)).toBeInTheDocument();
  });

  it('뒤로 가기는 확인 창부터 하나씩 닫는다', async () => {
    await renderPage();
    const sheet = await openSheet();
    const confirm = await openConfirm(sheet, /운영 중단/, '운영 중단');
    await pressBack();
    await waitFor(() => expect(confirm).not.toBeInTheDocument());
    expect(sheet).toBeInTheDocument();
    await pressBack();
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
  });

  it('시트를 연 채 화면이 넓어지면 시트만 사라지고, 다시 좁혀도 저절로 열리지 않는다', async () => {
    await renderPage();
    await openConfirm(await openSheet(), /운영 중단/, '운영 중단');
    setDesktop(true);
    expect(screen.queryByRole('dialog', { name: '새벽별 관리' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '운영 중단' })).toBeInTheDocument();
    // 넓어지면 처음부터 데스크탑이었던 것처럼 '승인 대기' 탭의 표다(열린 창 뒤라 hidden 까지 찾는다).
    expect(await screen.findByRole('table', { hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '승인 대기', hidden: true })).toHaveAttribute('aria-selected', 'true');
    setDesktop(false);
    expect(screen.queryByRole('dialog', { name: '새벽별 관리' })).not.toBeInTheDocument();
  });

  it('다시 받은 목록에서 그 동아리가 빠지면 닫히고, 다시 나타나도 저절로 열리지 않는다', async () => {
    const queryClient = await renderPage();
    const sheet = await openSheet();
    const before = clubs;
    clubs = clubs.filter((each) => each.id !== 2);
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(sheet).not.toBeInTheDocument());

    clubs = before;
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByRole('button', { name: '새벽별 관리' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('거절된 동아리는 사유를 보이고 재심사·삭제를 할 수 있다', async () => {
    clubs = [club(5, '종이배', { status: 'REJECTED', rejectionReason: '회칙이 비어 있습니다.' })];
    await renderPage({ role: 'button', name: '종이배 관리' });
    const sheet = await openSheet('종이배');
    expect(sheet).toHaveTextContent('거절 사유: 회칙이 비어 있습니다.');
    expect(within(sheet).getByRole('button', { name: /재심사 대기로 전환/ })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /^삭제/ })).toBeInTheDocument();
  });
});

describe('동아리 관리 목록 — 데스크탑은 그대로', () => {
  it('승인 대기 탭의 표로 시작하고 상자·관리 버튼·목록 묶음 이름이 없다', async () => {
    isDesktop = true;
    await renderPage({ role: 'table' });
    expect(filterTab('승인 대기')).toHaveAttribute('aria-selected', 'true');
    expect(pendingBox()).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '동아리 목록' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /관리$/ })).not.toBeInTheDocument();
  });

  it('승인 상자 조회를 따로 내지 않는다', async () => {
    isDesktop = true;
    search = 'status=ACTIVE';
    await renderPage({ role: 'table' });
    expect(listRequests).toEqual([expect.stringContaining('status=ACTIVE')]);
  });
});
