import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { adminQueryKeys, ApiClientProvider } from '@duing/hooks';
import type { AdminClubJoinCode } from '@duing/types';

import { AdminClubJoinCodesTable } from '@/app/admin/clubs/[clubId]/join-codes/_components/AdminClubJoinCodesTable';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

// 닫기 확인의 이탈 가드가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/** 가입 링크 목록의 모바일(768px 미만) 카드. 데스크탑 표는 admin-club-join-codes-table.test.tsx. */
const NOW = new Date('2026-12-29T12:00:00+09:00');
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

/** 부원 초대 링크 — 서버는 가입 기한과 초대 만료를 같은 값으로 주고 모집 칸은 비운다. */
function inviteOf(overrides: Partial<AdminClubJoinCode> = {}): AdminClubJoinCode {
  return {
    joinCodeId: 1,
    linkType: 'CLUB_INVITE',
    code: 'AB12CD',
    recruitmentId: null,
    recruitmentTitle: null,
    generation: null,
    maxUses: 30,
    usedCount: 4,
    totalRequestCount: 5,
    pendingCount: 1,
    autoApprove: false,
    joinWindowDays: 0,
    joinExpiresAt: '2026-12-31T03:00:00Z',
    inviteExpiresAt: '2026-12-31T03:00:00Z',
    status: 'ACTIVE',
    createdAt: '2026-12-28T03:00:00Z',
    createdById: 7,
    createdByName: '한도윤',
    revokedAt: null,
    revokedById: null,
    revokedByName: null,
    ...overrides,
  };
}

/** 모집 가입 링크 — 자동 승인이 없고(늘 false) 모집이 진행 중이면 기한이 비어 온다. */
function recruitmentLinkOf(overrides: Partial<AdminClubJoinCode> = {}): AdminClubJoinCode {
  return inviteOf({
    joinCodeId: 2,
    linkType: 'RECRUITMENT',
    code: 'EF34GH',
    recruitmentId: 9,
    recruitmentTitle: '2026 겨울 모집',
    maxUses: 40,
    usedCount: 12,
    totalRequestCount: 12,
    pendingCount: 0,
    joinWindowDays: 7,
    joinExpiresAt: null,
    inviteExpiresAt: null,
    ...overrides,
  });
}

const ACTIVE_INVITE = inviteOf();
const ACTIVE_RECRUITMENT_LINK = recruitmentLinkOf();
const REVOKED_AUTO_INVITE = inviteOf({
  joinCodeId: 3,
  code: 'JK56MN',
  autoApprove: true,
  usedCount: 3,
  totalRequestCount: 3,
  pendingCount: 0,
  status: 'REVOKED',
  createdByName: null,
  revokedAt: '2026-12-28T04:00:00Z',
  revokedById: 3,
  revokedByName: '총동연',
});
/** 모집을 지우면 링크도 함께 폐기되고 제목과 기한을 읽지 못한다. */
const DELETED_RECRUITMENT_LINK = recruitmentLinkOf({
  joinCodeId: 4,
  code: 'PQ78RS',
  recruitmentId: 8,
  recruitmentTitle: null,
  status: 'REVOKED',
  revokedAt: '2026-12-20T04:00:00Z',
  revokedById: 7,
  revokedByName: null,
});
const EXHAUSTED_LINK = recruitmentLinkOf({
  joinCodeId: 5,
  code: 'TV90WX',
  recruitmentId: 6,
  recruitmentTitle: '2026 가을 모집',
  maxUses: 2,
  usedCount: 2,
  totalRequestCount: 2,
  joinExpiresAt: '2026-10-08T03:00:00Z',
  status: 'EXHAUSTED',
});

let joinCodes: AdminClubJoinCode[] = [];
let revokeRequests: Array<{ joinCodeId: number; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/admin/clubs/1/join-codes', () => HttpResponse.json({ ok: true, message: null, data: joinCodes })),
  http.patch('*/admin/clubs/1/join-codes/:joinCodeId/revoke', async ({ params, request }) => {
    const joinCodeId = Number(params.joinCodeId);
    revokeRequests.push({ joinCodeId, body: await request.json() });
    joinCodes = joinCodes.map((joinCode) =>
      joinCode.joinCodeId === joinCodeId
        ? { ...joinCode, status: 'REVOKED', revokedAt: NOW.toISOString(), revokedById: 3, revokedByName: '총동연' }
        : joinCode,
    );
    return new HttpResponse(null, { status: 204 });
  }),
);

/** 스크롤한 요소를 순서대로 적는다 — jsdom 에는 scrollIntoView 가 없다. */
let scrolledElements: Element[] = [];

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 확인 창은 열린 직후의 누름을 삼킨다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  joinCodes = [
    ACTIVE_INVITE,
    ACTIVE_RECRUITMENT_LINK,
    REVOKED_AUTO_INVITE,
    DELETED_RECRUITMENT_LINK,
    EXHAUSTED_LINK,
  ];
  revokeRequests = [];
  scrolledElements = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value(this: Element) {
      scrolledElements.push(this);
    },
  });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const nextTask = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

function setDesktop(next: boolean) {
  isDesktop = next;
  act(() => widthListeners.forEach((notify) => notify()));
}

function screenOf(queryClient: QueryClient, highlightJoinCodeId: number | null) {
  return (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminClubJoinCodesTable clubId={1} highlightJoinCodeId={highlightJoinCodeId} />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>
  );
}

const createQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

async function renderList(highlightJoinCodeId: number | null = null) {
  const queryClient = createQueryClient();
  render(screenOf(queryClient, highlightJoinCodeId));
  await screen.findByRole('list', { name: '가입 링크 목록' });
  return queryClient;
}

function cardOf(code: string): HTMLElement {
  const card = screen.getByText(code).closest('li');
  if (card === null) throw new Error(`코드 ${code} 카드를 찾지 못했습니다.`);
  return card;
}

/** 카드의 이름표 — 값 줄들. */
const factsOf = (code: string) =>
  within(cardOf(code))
    .getAllByRole('term')
    .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

async function openRevokeDialog() {
  await userEvent.click(screen.getByRole('button', { name: '부원 초대 링크 강제 폐기' }));
  return screen.findByRole('dialog', { name: '가입 링크를 폐기할까요?' });
}

describe('총동연 가입 링크 목록 — 모바일', () => {
  it('표 대신 링크마다 카드 하나에 표의 값을 모두 적는다', async () => {
    await renderList();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);

    const inviteCard = within(cardOf('AB12CD'));
    expect(inviteCard.getByText('부원 초대')).toBeInTheDocument();
    expect(inviteCard.getByText('활성')).toBeInTheDocument();
    expect(inviteCard.getByRole('button', { name: '링크 복사' })).toBeInTheDocument();
    expect(factsOf('AB12CD')).toEqual([
      ['사용', '4 / 30 · 대기 1건'],
      ['자동 승인', '사용 안 함'],
      ['만료', '2026.12.31 12:00'],
      ['발급', '한도윤 · 2026.12.28 12:00'],
    ]);
    expect(within(cardOf('TV90WX')).getByText('소진')).toBeInTheDocument();
  });

  it('복사 버튼은 코드가 아니라 가입 주소를 복사한다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await renderList();
    await userEvent.click(within(cardOf('AB12CD')).getByRole('button', { name: '링크 복사' }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/join\/AB12CD$/));
  });

  it('폐기된 링크는 누가 언제 끊었는지 적고, 탈퇴한 사람은 표와 같은 말로 적는다', async () => {
    await renderList();

    expect(within(cardOf('JK56MN')).getByText('폐기', { selector: 'span' })).toBeInTheDocument();
    expect(factsOf('JK56MN')).toEqual([
      ['사용', '3 / 30 · 대기 0건'],
      ['자동 승인', '사용'],
      ['만료', '2026.12.31 12:00'],
      ['발급', '탈퇴한 회원 · 2026.12.28 12:00'],
      ['폐기', '총동연 · 2026.12.28 13:00'],
    ]);
  });

  it('모집 링크에는 자동 승인 줄이 없고, 정해지지 않은 기한과 지워진 모집은 표처럼 적는다', async () => {
    await renderList();

    expect(within(cardOf('EF34GH')).getByText('모집 가입 · 2026 겨울 모집')).toBeInTheDocument();
    expect(factsOf('EF34GH')).toEqual([
      ['사용', '12 / 40 · 대기 0건'],
      ['만료', '-'],
      ['발급', '한도윤 · 2026.12.28 12:00'],
    ]);
    expect(within(cardOf('PQ78RS')).getByText('모집 가입 · 삭제된 모집')).toBeInTheDocument();
    expect(factsOf('PQ78RS')).toContainEqual(['폐기', '탈퇴한 회원 · 2026.12.20 13:00']);
  });

  it('강제 폐기는 활성 링크에만 보인다', async () => {
    await renderList();

    expect(screen.getAllByRole('button', { name: /강제 폐기/ }).map((button) => button.getAttribute('aria-label'))).toEqual([
      '부원 초대 링크 강제 폐기',
      '모집 가입 · 2026 겨울 모집 링크 강제 폐기',
    ]);
  });

  it('폐기하면 사유를 보내고 창을 닫은 뒤 초점을 카드 목록에 둔다', async () => {
    await renderList();
    const dialog = await openRevokeDialog();
    passDoubleTapWindow();
    await userEvent.type(within(dialog).getByLabelText(/폐기 사유/), ' 유출 신고 접수 ');
    await userEvent.click(within(dialog).getByRole('button', { name: '강제 폐기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(revokeRequests).toEqual([{ joinCodeId: 1, body: { reason: '유출 신고 접수' } }]);
    await waitFor(() => expect(factsOf('AB12CD')).toContainEqual(['폐기', '총동연 · 2026.12.29 12:00']));
    expect(screen.queryByRole('button', { name: '부원 초대 링크 강제 폐기' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: '가입 링크 목록' })).toHaveFocus();
  });

  it('취소하면 눌렀던 버튼으로 초점이 돌아온다', async () => {
    await renderList();
    const dialog = await openRevokeDialog();
    passDoubleTapWindow();
    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: '부원 초대 링크 강제 폐기' })).toHaveFocus();
    expect(revokeRequests).toEqual([]);
  });

  it('막 열린 창은 두 번 두드린 누름을 삼킨다', async () => {
    await renderList();
    const dialog = await openRevokeDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    passDoubleTapWindow();
    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('창을 연 채 폭이 바뀌어도 적던 사유가 남는다', async () => {
    await renderList();
    const dialog = await openRevokeDialog();
    await userEvent.type(within(dialog).getByLabelText(/폐기 사유/), '유출 신고');

    setDesktop(true);

    expect(screen.getByRole('table', { hidden: true })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText(/폐기 사유/)).toHaveValue('유출 신고');
  });
});

describe('활동 이력에서 넘어온 링크 — 모바일', () => {
  it('그 카드만 강조하고 한 번만 민다 — 재조회나 화면 돌리기로 다시 밀지 않는다', async () => {
    const queryClient = await renderList(3);

    await waitFor(() => expect(scrolledElements).toEqual([cardOf('JK56MN')]));
    expect(cardOf('JK56MN')).toHaveAttribute('data-highlighted', 'true');
    expect(cardOf('AB12CD')).not.toHaveAttribute('data-highlighted');

    joinCodes = [inviteOf({ usedCount: 5, totalRequestCount: 6, pendingCount: 2 }), ...joinCodes.slice(1)];
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(factsOf('AB12CD')[0]).toEqual(['사용', '5 / 30 · 대기 2건']));
    setDesktop(true);
    setDesktop(false);
    await nextTask();
    expect(scrolledElements).toHaveLength(1);
  });

  it('하이드레이션 첫 프레임의 표가 아니라 폭이 정해진 뒤의 카드로 민다', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    queryClient.setQueryData(adminQueryKeys.clubJoinCodes(1), joinCodes);
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(screenOf(queryClient, 3));
    expect(container.querySelector('table')).not.toBeNull();

    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, screenOf(queryClient, 3));
    });
    await nextTask();

    expect(container.querySelector('table')).toBeNull();
    expect(scrolledElements).toEqual([cardOf('JK56MN')]);

    act(() => root?.unmount());
    container.remove();
  });
});
