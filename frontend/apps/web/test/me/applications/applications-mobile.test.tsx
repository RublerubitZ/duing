import type { ReactNode } from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { ApplicantInterviewView, ApplicationSummary, MyApplicationDetail } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ApplicationsPage } from '@/app/me/applications/_pages/ApplicationsPage';

import { settleHistory, unsavedConfirm } from '../../shared/formModalClose';
import { stubViewport } from '../../shared/mobileViewport';

vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('@/app/_components/ExploreNav', () => ({ ExploreNav: () => null }));
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const initialAuth = useAuthStore.getState();

const base: ApplicationSummary = {
  id: 1,
  recruitmentId: 7,
  recruitmentTitle: '2027 겨울 신입 부원 모집',
  recruitmentStatus: 'OPEN',
  clubId: 3,
  clubName: '코드브루',
  category: 'ACADEMIC',
  logoUrl: null,
  status: 'INTERVIEW_PENDING',
  interview: null,
  submittedAt: '2026-12-20T01:00:00Z',
  endedByClubDeactivation: false,
  useInterview: true,
};
const REQUESTED: ApplicantInterviewView = {
  phase: 'AVAILABILITY_REQUESTED',
  availabilityDeadline: '2027-01-03T18:00:00',
  slots: [{ slotId: 1, startTime: '2027-01-05T17:00:00', endTime: '2027-01-05T17:30:00', selected: false }],
  myAlternativeText: null,
  scheduledInterview: null,
};
const RESPONDED: ApplicantInterviewView = { ...REQUESTED, phase: 'RESPONDED' };
/** 회차가 배정 단계로 넘어가 더는 고를 시간이 없다. */
const SCHEDULING: ApplicantInterviewView = { ...REQUESTED, phase: 'SCHEDULING', availabilityDeadline: null, slots: null };

const DETAIL: MyApplicationDetail = {
  id: 1,
  recruitmentId: 7,
  recruitmentTitle: '2027 겨울 신입 부원 모집',
  recruitmentStatus: 'OPEN',
  clubId: 3,
  clubName: '코드브루',
  questions: [],
  answers: [],
  status: 'INTERVIEW_PENDING',
  interview: null,
  submittedAt: '2026-12-20T01:00:00Z',
  interviewAvailabilityCount: 0,
  availabilityDeadline: null,
  useInterview: true,
};

/** 지원 건마다 면접 조회 답을 정한다. 없는 건은 실패(500)다. 부른 순서를 돌려준다. */
function mockApi(summaries: ApplicationSummary[], views: Record<number, () => ApplicantInterviewView | Promise<ApplicantInterviewView>>) {
  const interviewCalls: number[] = [];
  server.use(
    http.get('*/users/me/applications', () => HttpResponse.json({ ok: true, data: summaries, message: null })),
    http.get('*/users/me/applications/1', () => HttpResponse.json({ ok: true, data: DETAIL, message: null })),
    http.get('*/applications/:applicationId/interview', async ({ params }) => {
      const applicationId = Number(params.applicationId);
      interviewCalls.push(applicationId);
      const view = views[applicationId];
      if (!view) return HttpResponse.json({ ok: false, data: null, message: '실패' }, { status: 500 });
      return HttpResponse.json({ ok: true, data: await view(), message: null });
    }),
  );
  return interviewCalls;
}

function renderPage(defaultOpenId?: string, retry: number | false = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>
  );
  return { ...render(<ApplicationsPage defaultOpenId={defaultOpenId} />, { wrapper }), queryClient };
}

const groupPills = () => screen.getByRole('group', { name: '지원 상태 묶음' });
const pillTexts = () => within(groupPills()).getAllByRole('button').map((pill) => pill.textContent);
const findRow = (clubName: string) => screen.findByRole('button', { name: new RegExp(`^${clubName}`) });
const todoCards = () => screen.queryAllByRole('button', { name: /^할 일/ });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00+09:00') });
  useAuthStore.setState({ status: 'authenticated' });
  window.history.replaceState({ marker: 'prev' }, '', '/test-page');
  window.history.pushState({ marker: 'page' }, '', '/test-page');
});
afterEach(async () => {
  cleanup();
  await settleHistory();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  server.resetHandlers();
  useAuthStore.setState(initialAuth, true);
});
afterAll(() => server.close());

describe('지원현황 모바일 — 할 일 카드', () => {
  it('요청받은 지원이 하나면 "할 일 1개"와 마감을 보이고, 줄에는 시간 고르기와 남은 날을 적는다', async () => {
    stubViewport(true);
    mockApi([base], { 1: () => REQUESTED });
    renderPage();

    const row = await findRow('코드브루');
    expect(todoCards().map((card) => card.textContent)).toEqual(['할 일 1개면접 시간 고르기코드브루 · 1월 3일 (일) 18:00까지']);
    expect(row).toHaveTextContent('시간 고르기');
    expect(row).toHaveTextContent('마감까지 2일');
    expect(row).not.toHaveTextContent('면접 대상');
  });

  it('여러 개면 마감이 가까운 순으로 "할 일 1/2"를 단다', async () => {
    stubViewport(true);
    mockApi([base, { ...base, id: 2, clubName: '고정관념' }], {
      1: () => REQUESTED,
      2: () => ({ ...REQUESTED, availabilityDeadline: '2027-01-01T23:00:00' }),
    });
    renderPage();

    const row = await findRow('고정관념');
    expect(todoCards().map((card) => card.textContent)).toEqual([
      '할 일 1/2면접 시간 고르기고정관념 · 1월 1일 (금) 23:00까지',
      '할 일 2/2면접 시간 고르기코드브루 · 1월 3일 (일) 18:00까지',
    ]);
    expect(row).toHaveTextContent('오늘 23:00 마감');
  });

  it('이미 답했거나 조회가 실패한 지원은 카드 없이 지금 배지로 보인다', async () => {
    stubViewport(true);
    const interviewCalls = mockApi([base, { ...base, id: 2, clubName: '고정관념' }], { 1: () => RESPONDED });
    renderPage();

    expect(await findRow('코드브루')).toHaveTextContent('면접 대상');
    expect(await findRow('고정관념')).toHaveTextContent('면접 대상');
    expect(todoCards()).toEqual([]);
    expect(groupPills()).not.toHaveClass('invisible');
    expect(interviewCalls.sort()).toEqual([1, 2]);
  });

  it('면접 조회가 끝날 때까지 목록 자리표시를 두고, 끝나면 카드와 목록이 함께 나온다', async () => {
    stubViewport(true);
    let release: (view: ApplicantInterviewView) => void = () => {};
    const gate = new Promise<ApplicantInterviewView>((resolve) => {
      release = resolve;
    });
    const interviewCalls = mockApi([base], { 1: () => gate });
    renderPage();

    await waitFor(() => expect(interviewCalls).toEqual([1]));
    expect(screen.getByLabelText('지원 내역 불러오는 중')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^코드브루/ })).not.toBeInTheDocument();
    // 카드가 끼어들며 보이던 알약이 밀리지 않게 자리만 차지한다.
    expect(groupPills()).toHaveClass('invisible');

    release(REQUESTED);
    await findRow('코드브루');
    expect(todoCards()).toHaveLength(1);
    expect(groupPills()).not.toHaveClass('invisible');
    expect(screen.queryByLabelText('지원 내역 불러오는 중')).not.toBeInTheDocument();
  });

  it('면접 조회가 한 번 실패하면 재시도를 기다리지 않고 받은 목록을 보인다', async () => {
    stubViewport(true);
    // 첫 답은 실패, 재시도는 끝나지 않는다.
    const retryCalls = mockApi([base], { 1: () => new Promise<ApplicantInterviewView>(() => {}) });
    server.use(
      http.get('*/applications/1/interview', () => HttpResponse.json({ ok: false, data: null, message: '실패' }, { status: 500 }), {
        once: true,
      }),
    );
    renderPage(undefined, 1);

    expect(await findRow('코드브루')).toHaveTextContent('면접 대상');
    await waitFor(() => expect(retryCalls).toEqual([1]));
    expect(screen.queryByLabelText('지원 내역 불러오는 중')).not.toBeInTheDocument();
  });

  it('마감 시각이 지난 할 일은 카드도 시간 고르기 배지도 마감 문구도 없다 — 정각까지는 할 일이다', async () => {
    stubViewport(true);
    mockApi([base, { ...base, id: 2, clubName: '고정관념' }], {
      1: () => ({ ...REQUESTED, availabilityDeadline: '2027-01-01T11:59:59' }),
      2: () => ({ ...REQUESTED, availabilityDeadline: '2027-01-01T12:00:00' }),
    });
    renderPage();

    const expiredRow = await findRow('코드브루');
    expect(expiredRow).toHaveTextContent('면접 대상');
    expect(expiredRow).not.toHaveTextContent('시간 고르기');
    expect(expiredRow).not.toHaveTextContent('마감');
    expect(todoCards().map((card) => card.textContent)).toEqual(['할 일 1개면접 시간 고르기고정관념 · 1월 1일 (금) 12:00까지']);
  });

  it('면접 조회가 끝나지 않아도 알림 딥링크는 상세 창을 바로 연다', async () => {
    stubViewport(true);
    mockApi([base], { 1: () => new Promise<ApplicantInterviewView>(() => {}) });
    renderPage('1');

    expect(await screen.findByRole('dialog', { name: '지원 상세 정보' })).toHaveTextContent('코드브루');
    expect(screen.getByLabelText('지원 내역 불러오는 중')).toBeInTheDocument();
  });

  it('면접 조회가 실패한 지원의 상세를 열어 다시 조회하는 동안에도 목록을 자리표시로 되돌리지 않는다', async () => {
    stubViewport(true);
    const views: Record<number, () => Promise<ApplicantInterviewView>> = {};
    const interviewCalls = mockApi([base], views);
    const user = userEvent.setup();
    renderPage();
    const row = await findRow('코드브루');

    // 첫 조회는 실패했고, 상세 창이 다시 부르는 조회는 끝나지 않는다.
    views[1] = () => new Promise<ApplicantInterviewView>(() => {});
    await user.click(row);
    await waitFor(() => expect(interviewCalls).toHaveLength(2));
    await screen.findByText('지원 진행 단계');

    expect(row).toBeInTheDocument();
    expect(screen.queryByLabelText('지원 내역 불러오는 중')).not.toBeInTheDocument();
  });

  it('마감된 모집·면접을 안 쓰는 모집·확정된 지원·심사 중·결과가 난 지원은 조회하지 않는다', async () => {
    stubViewport(true);
    const interviewCalls = mockApi(
      [
        { ...base, id: 1, clubName: '마감동아리', recruitmentStatus: 'CLOSED' },
        { ...base, id: 2, clubName: '면접없는동아리', useInterview: false },
        { ...base, id: 3, clubName: '확정동아리', interview: { startAt: '2027-01-05T18:00:00', endAt: '2027-01-05T18:30:00', location: '공학관 2201호' } },
        { ...base, id: 4, clubName: '심사동아리', status: 'SUBMITTED' },
        { ...base, id: 5, clubName: '합격동아리', status: 'ACCEPTED' },
      ],
      {},
    );
    renderPage();

    expect(await findRow('확정동아리')).toHaveTextContent('2027.01.05 18:00 · 공학관 2201호');
    expect(await findRow('심사동아리')).toHaveTextContent('심사 중');
    expect(interviewCalls).toEqual([]);
  });

  it('PC 는 면접을 조회하지 않고 카드도 없다', async () => {
    const interviewCalls = mockApi([base], { 1: () => REQUESTED });
    const { container } = renderPage();

    await waitFor(() => expect(container.querySelector('.apply-row')).toHaveTextContent('면접 대상'));
    expect(interviewCalls).toEqual([]);
    expect(todoCards()).toEqual([]);
  });
});

describe('지원현황 모바일 — 카드에서 바로 고르기', () => {
  it('카드를 누르면 고르기 창이 열리고, 보내면 창이 닫히고 카드가 사라진다', async () => {
    stubViewport(true);
    let view = REQUESTED;
    mockApi([base], { 1: () => view });
    server.use(
      http.put('*/applications/1/interview-availability', () => {
        view = RESPONDED;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await findRow('코드브루');

    await user.click(screen.getByRole('button', { name: /^할 일/ }));
    expect(screen.getByRole('dialog', { name: '면접 가능한 시간 고르기' })).toHaveTextContent('코드브루');
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '1개 보내기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(todoCards()).toEqual([]));
    const row = await findRow('코드브루');
    expect(row).toHaveTextContent('면접 대상');
    // 카드가 사라졌으니 포커스는 그 지원의 줄로 간다.
    expect(row).toHaveFocus();
  });

  it('보내지 않고 닫으면 포커스가 그 카드로 돌아간다 — 두 번째로 닫아도 같다', async () => {
    stubViewport(true);
    mockApi([base, { ...base, id: 2, clubName: '고정관념' }], { 1: () => REQUESTED, 2: () => REQUESTED });
    const user = userEvent.setup();
    renderPage();
    await findRow('코드브루');
    const card = screen.getByRole('button', { name: /^할 일 2\/2/ });

    for (let count = 0; count < 2; count += 1) {
      await user.click(card);
      await user.click(screen.getByRole('button', { name: '모달 닫기' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(card).toHaveFocus();
      await settleHistory();
    }
  });

  it('보낸 뒤 카드가 사라지기 전에 다른 곳으로 옮긴 포커스는 건드리지 않는다', async () => {
    stubViewport(true);
    let view: ApplicantInterviewView | Promise<ApplicantInterviewView> = REQUESTED;
    let release: (nextView: ApplicantInterviewView) => void = () => {};
    mockApi([base, { ...base, id: 2, clubName: '고정관념', status: 'SUBMITTED' }], { 1: () => view });
    server.use(
      http.put('*/applications/1/interview-availability', () => {
        view = new Promise<ApplicantInterviewView>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const otherRow = await findRow('고정관념');
    await user.click(screen.getByRole('button', { name: /^할 일/ }));
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '1개 보내기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    otherRow.focus();
    release(RESPONDED);
    await waitFor(() => expect(todoCards()).toEqual([]));
    expect(otherRow).toHaveFocus();
  });

  it('열어 둔 사이 고를 시간이 없어지면 창을 닫고, 다시 생겨도 저절로 열지 않는다', async () => {
    stubViewport(true);
    let view = REQUESTED;
    mockApi([base], { 1: () => view });
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    await findRow('코드브루');
    await user.click(screen.getByRole('button', { name: /^할 일/ }));

    view = SCHEDULING;
    await queryClient.invalidateQueries();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    view = REQUESTED;
    await queryClient.invalidateQueries();
    await waitFor(() => expect(todoCards()).toHaveLength(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('409 로 거절되면 목록은 새 상태를 따르고, 창에는 서버 문구와 적은 말이 남는다', async () => {
    stubViewport(true);
    let view = REQUESTED;
    mockApi([base], { 1: () => view });
    server.use(
      http.put('*/applications/1/interview-availability', () => {
        view = SCHEDULING;
        return HttpResponse.json({ ok: false, data: null, message: '응답 기간이 종료되었습니다.' }, { status: 409 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await findRow('코드브루');
    await user.click(screen.getByRole('button', { name: /^할 일/ }));
    await user.click(screen.getByRole('checkbox', { name: /되는 시간이 없어요/ }));
    await user.type(screen.getByRole('textbox'), '주말만 돼요');
    await user.click(screen.getByRole('button', { name: '되는 시간 없음 보내기' }));

    await waitFor(() => expect(todoCards()).toEqual([]));
    expect(screen.getByRole('alert')).toHaveTextContent('응답 기간이 종료되었습니다.');
    expect(screen.getByRole('textbox')).toHaveValue('주말만 돼요');

    await user.click(screen.getByRole('button', { name: '모달 닫기' }));
    expect(unsavedConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(async () => expect(await findRow('코드브루')).toHaveFocus());
  });

  it('쓰는 중에 화면을 돌려 폭이 넓어져도 창과 적은 말이 남는다', async () => {
    const viewport = stubViewport(true);
    mockApi([base], { 1: () => REQUESTED });
    const user = userEvent.setup();
    renderPage();
    await findRow('코드브루');
    await user.click(screen.getByRole('button', { name: /^할 일/ }));
    await user.click(screen.getByRole('checkbox', { name: /되는 시간이 없어요/ }));
    await user.type(screen.getByRole('textbox'), '주말만 돼요');

    viewport.resize(false);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('주말만 돼요');
  });
});

describe('지원현황 모바일 — 알약 묶음', () => {
  const rows: ApplicationSummary[] = [
    { ...base, id: 1, clubName: '심사동아리', status: 'SUBMITTED' },
    { ...base, id: 2, clubName: '확정동아리', interview: { startAt: '2027-01-05T18:00:00', endAt: '2027-01-05T18:30:00', location: null } },
    { ...base, id: 3, clubName: '합격동아리', status: 'ACCEPTED' },
    { ...base, id: 4, clubName: '불합격동아리', status: 'REJECTED' },
    { ...base, id: 5, clubName: '미발표동아리', recruitmentStatus: 'CLOSED' },
  ];
  const shownClubs = () =>
    screen
      .getAllByRole('button', { name: /동아리/ })
      .map((row) => row.textContent?.match(/^.*?동아리/)?.[0]);

  it('진행 중 = 심사 중·면접, 끝남 = 합격·불합격·미발표로 세고 거른다', async () => {
    stubViewport(true);
    mockApi(rows, {});
    const user = userEvent.setup();
    renderPage();
    await findRow('심사동아리');
    expect(pillTexts()).toEqual(['전체 5', '진행 중 2', '끝남 3']);

    await user.click(within(groupPills()).getByRole('button', { name: '진행 중 2' }));
    expect(shownClubs()).toEqual(['심사동아리', '확정동아리']);
    expect(within(groupPills()).getByRole('button', { pressed: true })).toHaveTextContent('진행 중');

    await user.click(within(groupPills()).getByRole('button', { name: '끝남 3' }));
    expect(shownClubs()).toEqual(['합격동아리', '불합격동아리', '미발표동아리']);
  });

  it('첫 화면이 밀리지 않게 지금 탭과 새 알약은 CSS 로 가른다', async () => {
    mockApi(rows, {});
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector('.apply-row')).not.toBeNull());

    expect(groupPills()).toHaveClass('md:hidden');
    const currentTabs = screen.getByRole('button', { name: /최종 불합격/ }).parentElement;
    expect(currentTabs).toHaveClass('hidden', 'md:flex');
    // 인라인 display 는 클래스를 이겨 두 묶음이 함께 보인다.
    expect(currentTabs?.style.display).toBe('');
    expect(groupPills().style.display).toBe('');
  });
});
