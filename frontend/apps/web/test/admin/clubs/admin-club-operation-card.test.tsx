import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminClubRegistration, ClubDetail, ClubStatus } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminClubDetailPage } from '@/app/admin/clubs/[clubId]/_pages/AdminClubDetailPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/** 동아리 상세의 모바일(768px 미만) 전용 — 운영 상태 카드와 기본 정보의 회장·회원 줄. */
const NOW = new Date('2026-12-28T12:00:00+09:00');
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failure = (status: number, message: string) => HttpResponse.json({ ok: false, message, data: null }, { status });

const CLUB: ClubDetail = {
  id: 1, name: '두잉동아리', category: 'ACADEMIC', division: null, college: null, department: null, logoUrl: null,
  status: 'ACTIVE', tags: [], tagline: null, centralClub: false, description: null, coverUrl: null, snsLinks: [], faqs: [],
  leaderId: 10, leaderName: '홍길동', photos: [], foundedYear: null, cohortNumber: null, location: null, contactPhone: null,
  contactVisibility: 'PUBLIC', activityFrequency: null, activeDays: [], membershipFeeAmount: null, feeCycle: 'NONE',
  feeNote: null, highlights: [], projects: [], useGeneration: false, activeRecruitment: null,
};
const REGISTRATION: AdminClubRegistration = {
  registrationId: 5, clubId: 1, requester: { id: 9, name: '서이든', studentId: '20261111' }, centralClub: false,
  memberCount: 12, minMembersRequired: 0, members: null, advisor: null, requirementChecks: [],
  bylawsText: null, bylawsCoversMembership: false, bylawsCoversOfficers: false, bylawsCoversFinance: false,
  advisorConsentConfirmed: false, consentedAt: '2026-12-20T01:00:00Z', reviewedAt: null, purgedAt: null,
  purgeScheduledAt: null, purged: false, detailsUnavailable: false,
};

let status: ClubStatus = 'ACTIVE';
let isDesktop = false;
let detailRequestCount = 0;
let decisions: unknown[] = [];
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/admin/clubs/1', () => {
    detailRequestCount += 1;
    return json({ ...CLUB, status });
  }),
  http.get('*/admin/clubs/1/members', () =>
    json([{ memberId: 1, name: '홍길동', studentId: '20200001', major: '물리학과', college: null, grade: 'FRESHMAN', role: 'LEADER' }]),
  ),
  http.get('*/admin/clubs/1/registration', () => json(null)),
  http.patch('*/admin/clubs/1/status', async ({ request }) => {
    const body = await request.json();
    decisions.push(body);
    if (typeof body === 'object' && body !== null && body.status) status = body.status;
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  status = 'ACTIVE';
  isDesktop = false;
  detailRequestCount = 0;
  decisions = [];
  widthListeners.clear();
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

const card = () => screen.queryByRole('region', { name: '운영 상태' });
const buttonNames = () => within(screen.getByRole('region', { name: '운영 상태' })).getAllByRole('button').map((button) => button.textContent);

async function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
  });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminClubDetailPage clubId={1} />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  await screen.findByText(/회원 1명/);
}

/** 카드의 버튼으로 확인 창을 열고, 두 번 두드림으로 보는 시간을 넘긴다. */
async function openConfirm(label: string) {
  await userEvent.click(within(screen.getByRole('region', { name: '운영 상태' })).getByRole('button', { name: label }));
  const confirm = await screen.findByRole('dialog', { name: label });
  vi.setSystemTime(Date.now() + 400);
  return confirm;
}

describe('동아리 상세 운영 상태 카드 — 모바일', () => {
  it.each<[ClubStatus, string[]]>([
    ['ACTIVE', ['운영 중단']],
    ['INACTIVE', ['재활성']],
    ['REJECTED', ['재심사 대기로 전환']],
    ['PENDING_APPROVAL', ['거절', '승인']],
  ])('%s 이면 %j 버튼을 둔다', async (clubStatus, labels) => {
    status = clubStatus;
    await renderPage();
    await waitFor(() => expect(card()).toBeInTheDocument());
    expect(buttonNames()).toEqual(labels);
  });

  it('확인 창을 거쳐 처리하고, 새 상태의 버튼으로 바뀌며 초점은 카드 제목으로 간다', async () => {
    await renderPage();
    const confirm = await openConfirm('운영 중단');
    await userEvent.click(within(confirm).getByRole('button', { name: '운영 중단' }));

    expect(await screen.findByRole('button', { name: '재활성' })).toBeInTheDocument();
    expect(decisions).toEqual([{ status: 'INACTIVE' }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '운영 상태' })).toHaveFocus());
  });

  // 학생 신청인지 모르는 채 바로 승인할 길을 두지 않는다.
  it.each<[string, () => Response | Promise<Response>, string | RegExp | null]>([
    ['학생 신청이면', () => json(REGISTRATION), '학생 신청'],
    ['신청 자료를 받지 못하면', () => failure(500, '서버 오류'), '신청 자료를 불러오지 못했습니다.'],
    ['신청 자료 API 가 없으면(404)', () => failure(404, '없음'), null],
    ['신청 자료를 받는 중이면', () => new Promise<Response>(() => {}), null],
  ])('승인 대기인데 %s 카드를 그리지 않는다', async (_label, respond, shownWhenSettled) => {
    status = 'PENDING_APPROVAL';
    server.use(http.get('*/admin/clubs/1/registration', respond));
    await renderPage();
    // 응답이 화면에 닿은 뒤에 본다 — 아직 받는 중이라 카드가 없는 것과 가른다.
    if (shownWhenSettled) await screen.findByText(shownWhenSettled);
    else await settle();
    expect(card()).not.toBeInTheDocument();
  });

  it('학생 신청으로 승인된 동아리를 중단하면 초점은 남아 있는 카드 제목으로 간다', async () => {
    server.use(http.get('*/admin/clubs/1/registration', () => json(REGISTRATION)));
    await renderPage();
    await screen.findByRole('region', { name: '신청 자료' });
    const confirm = await openConfirm('운영 중단');
    await userEvent.click(within(confirm).getByRole('button', { name: '운영 중단' }));
    expect(await screen.findByRole('button', { name: '재활성' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '운영 상태' })).toHaveFocus());
  });

  it('거절 사유를 적다가 휴대폰을 돌려 폭이 넓어져도 창과 적던 사유가 남아 그대로 처리된다', async () => {
    status = 'PENDING_APPROVAL';
    await renderPage();
    await waitFor(() => expect(card()).toBeInTheDocument());
    const confirm = await openConfirm('거절');
    await userEvent.type(within(confirm).getByRole('textbox'), '회칙이 빠졌습니다');
    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));
    expect(confirm).toBeInTheDocument();
    expect(within(confirm).getByRole('textbox')).toHaveValue('회칙이 빠졌습니다');
    await userEvent.click(within(confirm).getByRole('button', { name: '거절' }));
    await waitFor(() => expect(decisions).toEqual([{ status: 'REJECTED', rejectionReason: '회칙이 빠졌습니다' }]));
    // 처리가 끝나면 넓은 화면에는 카드가 남지 않는다.
    await waitFor(() => expect(card()).not.toBeInTheDocument());
  });

  it('두 번 두드려 창이 뜨자마자 눌린 확정은 넘기고, 다시 받는 중에는 버튼을 잠근다', async () => {
    await renderPage();
    await userEvent.click(within(screen.getByRole('region', { name: '운영 상태' })).getByRole('button', { name: '운영 중단' }));
    const confirm = await screen.findByRole('dialog', { name: '운영 중단' });
    await userEvent.click(within(confirm).getByRole('button', { name: '운영 중단' }));
    expect(decisions).toEqual([]);
    vi.setSystemTime(Date.now() + 400);
    server.use(http.get('*/admin/clubs/1', () => new Promise<Response>(() => {})));
    await userEvent.click(within(confirm).getByRole('button', { name: '운영 중단' }));
    await waitFor(() => expect(decisions).toEqual([{ status: 'INACTIVE' }]));
    await waitFor(() => expect(screen.getByRole('button', { name: '운영 중단' })).toBeDisabled());
  });

  it('거절된 학생 신청을 재심사로 돌리면 카드는 사라지고 초점은 신청 자료 제목으로 간다', async () => {
    status = 'REJECTED';
    server.use(http.get('*/admin/clubs/1/registration', () => json(REGISTRATION)));
    await renderPage();
    await screen.findByRole('region', { name: '신청 자료' });
    const confirm = await openConfirm('재심사 대기로 전환');
    await userEvent.click(within(confirm).getByRole('button', { name: '재심사 대기로 전환' }));
    await waitFor(() => expect(card()).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { name: '신청 자료' })).toHaveFocus());
  });

  it('그사이 상태가 바뀌어 실패하면 까닭을 창에 보이고 동아리 정보를 다시 받는다', async () => {
    server.use(http.patch('*/admin/clubs/1/status', () => failure(400, '허용되지 않는 상태 전이입니다.')));
    await renderPage();
    const confirm = await openConfirm('운영 중단');
    const before = detailRequestCount;
    status = 'INACTIVE';
    await userEvent.click(within(confirm).getByRole('button', { name: '운영 중단' }));
    expect(await within(confirm).findByText('허용되지 않는 상태 전이입니다.')).toBeInTheDocument();
    await waitFor(() => expect(detailRequestCount).toBeGreaterThan(before));
    expect(await screen.findByRole('button', { name: '재활성', hidden: true })).toBeInTheDocument();
    expect(confirm).toBeInTheDocument();
  });

  it('실패한 뒤 신청 자료까지 다시 받지 못해도 창과 까닭은 남는다', async () => {
    status = 'PENDING_APPROVAL';
    server.use(http.patch('*/admin/clubs/1/status', () => failure(409, '동시에 수정되었어요.')));
    await renderPage();
    await waitFor(() => expect(card()).toBeInTheDocument());
    const confirm = await openConfirm('승인');
    let failedCount = 0;
    server.use(
      http.get('*/admin/clubs/1/registration', () => {
        failedCount += 1;
        return failure(500, '서버 오류');
      }),
    );
    await userEvent.click(within(confirm).getByRole('button', { name: '승인' }));
    expect(await within(confirm).findByText('동시에 수정되었어요.')).toBeInTheDocument();
    // 첫 요청과 재시도 1회가 모두 실패하면 학생 신청인지 다시 모르게 돼 카드의 버튼이 빠진다 — 창은 남아야 한다.
    await waitFor(() => expect(failedCount).toBe(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: '거절', hidden: true })).not.toBeInTheDocument());
    expect(confirm).toBeInTheDocument();
  });

  it('재심사로 돌린 뒤 신청 자료를 다시 받지 못하면 까닭을 알리고, 다시 시도하면 거절·승인이 돌아온다', async () => {
    status = 'REJECTED';
    let isBroken = false;
    server.use(http.get('*/admin/clubs/1/registration', () => (isBroken ? failure(500, '서버 오류') : json(null))));
    await renderPage();
    const confirm = await openConfirm('재심사 대기로 전환');
    isBroken = true;
    await userEvent.click(within(confirm).getByRole('button', { name: '재심사 대기로 전환' }));
    expect(await screen.findByText('신청 자료를 확인하지 못해 승인·거절을 할 수 없습니다.')).toBeInTheDocument();
    expect(buttonNames()).toEqual(['다시 시도']);
    expect(screen.getByRole('heading', { name: '운영 상태' })).toHaveFocus();
    isBroken = false;
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(buttonNames()).toEqual(['거절', '승인']));
  });

  it('기본 정보에 회장과 회원 수를 보이고, 고치는 중에는 카드가 없다', async () => {
    await renderPage();
    const leaderRow = screen.getByText('회장', { selector: 'dt' }).closest('div');
    expect(leaderRow).toHaveTextContent('홍길동');
    expect(screen.getByText('회원', { selector: 'dt' }).closest('div')).toHaveTextContent('1명');
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    expect(card()).not.toBeInTheDocument();
  });

  it('데스크탑에는 카드도 회장·회원 줄도 없다', async () => {
    isDesktop = true;
    await renderPage();
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(screen.queryByText('회장', { selector: 'dt' })).not.toBeInTheDocument();
  });
});

/** 없는 것을 확인하기 전에 조회가 끝날 틈을 준다. */
async function settle() {
  await waitFor(() => expect(screen.getByRole('button', { name: '수정' })).toBeInTheDocument());
  await new Promise((resolve) => setTimeout(resolve, 50));
}
