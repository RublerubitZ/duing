import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { InterviewRoundDetail, InterviewRoundDetailMember, InterviewRoundDetailSlot, InterviewRoundStatus } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { RoundDashboard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_components/RoundDashboard';

/** 응답 모으기·배정 검토의 모바일(768px 미만) 본문과 아래 바. 단계 공통 규칙(시트·포커스)은 round-dashboard-mobile.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const fail = (message: string) => HttpResponse.json({ ok: false, message, data: null }, { status: 409 });

const member = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}): InterviewRoundDetailMember => ({
  // 멤버 id 와 지원 id 를 갈라 둔다 — 링크와 확정 거절 명단은 지원 id 를 쓴다.
  memberId, applicationId: memberId + 100, userName, studentId: `2026${memberId}`, status: 'RESPONDED', unresponded: false,
  alternativeAvailabilityText: null, selectedSlotCount: 1, assignedSlotId: null, applicationResult: null, ...overrides,
});
const invited = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}) =>
  member(memberId, userName, { status: 'INVITED', selectedSlotCount: 0, ...overrides });
const noSlot = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}) =>
  member(memberId, userName, { status: 'NO_AVAILABLE_SLOT', selectedSlotCount: 0, alternativeAvailabilityText: '평일 저녁 7시 이후만 가능합니다.', ...overrides });
const excluded = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}) =>
  member(memberId, userName, { status: 'EXCLUDED', ...overrides });
const slot = (slotId: number, startTime: string, overrides: Partial<InterviewRoundDetailSlot> = {}): InterviewRoundDetailSlot => ({
  slotId, startTime: `${startTime}:00`, endTime: `${startTime.slice(0, 14)}59:00`, capacity: 2, selectedCount: 0, assignedCount: 0, ...overrides,
});

/** 서버처럼 멤버에서 센다 — totalMemberCount 에는 제외된 사람이 없다. */
function countsOf(members: InterviewRoundDetailMember[], deadlinePassed: boolean): InterviewRoundDetail['counts'] {
  const count = (status: InterviewRoundDetailMember['status']) => members.filter((each) => each.status === status).length;
  return {
    totalMemberCount: members.length - count('EXCLUDED'), invitedCount: count('INVITED'), respondedCount: count('RESPONDED'),
    noAvailableSlotCount: count('NO_AVAILABLE_SLOT'), assignedCount: count('ASSIGNED'), excludedCount: count('EXCLUDED'),
    unrespondedCount: deadlinePassed ? count('INVITED') : 0,
  };
}
type RoundOverrides = Partial<Omit<InterviewRoundDetail, 'counts'>>;
const roundOf = (status: InterviewRoundStatus, overrides: RoundOverrides): InterviewRoundDetail => {
  const { members = [], deadlinePassed = false } = overrides;
  return {
    roundId: 30, title: '1차 면접', status, availabilityDeadline: '2027-01-03T18:00:00', location: '공학관 2201호', requestSequence: 1,
    slots: [], ...overrides, members, deadlinePassed, counts: countsOf(members, deadlinePassed),
  };
};

let round: InterviewRoundDetail;
let requests: { path: string; body: unknown }[] = [];
let detailRequestCount = 0;
let isDesktop = false;
const widthListeners = new Set<() => void>();
const widenToDesktop = () => {
  isDesktop = true;
  act(() => widthListeners.forEach((listener) => listener()));
};
const actionPaths = () => requests.map((request) => request.path);
/** 요청을 적고 응답한다 — 응답 함수를 넘기면 그때의 라운드를 바꿀 수 있다. */
const recorded = (respond: () => unknown = () => null) => async ({ request }: { request: Request }) => {
  const { pathname, search } = new URL(request.url);
  const text = await request.text();
  requests.push({ path: `${request.method} ${pathname.replace('/api/v1/leader/interview-rounds/30', '')}${search}`, body: text ? JSON.parse(text) : null });
  const response = await respond();
  return response instanceof Response ? response : json(response);
};
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00+09:00') });
  requests = [];
  detailRequestCount = 0;
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
  server.use(
    http.get('*/leader/interview-rounds/30', () => {
      detailRequestCount += 1;
      return json(round);
    }),
    http.post('*/leader/interview-rounds/30/remind', recorded(() => ({ notifiedMemberCount: round.counts.invitedCount }))),
    http.patch('*/leader/interview-rounds/30', recorded()),
    http.post('*/leader/interview-rounds/30/auto-assign', recorded(() => ({ assignedMemberCount: 1, unassignedMemberCount: 0 }))),
    http.post('*/leader/interview-rounds/30/members/:memberId/exclude', recorded()),
    http.put('*/leader/interview-rounds/30/members/:memberId/schedule', recorded()),
  );
});
afterEach(() => {
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
/** 실제 탭처럼 누른 버튼이 포커스를 갖게 하고 누른다. */
const tap = (element: HTMLElement) => {
  passDoubleTapWindow();
  element.focus();
  fireEvent.click(element);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const summary = () => screen.getByRole('group', { name: /1차 면접$/ });
/** 막대는 화면에만 있다(숫자가 같은 말을 한다) — 카드에서 폭을 인라인으로 갖는 것은 막대뿐이다. */
const progressBar = () => summary().querySelector('[style]');
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent);
const barButtons = () => texts(within(screen.getByRole('region', { name: '라운드 작업' })).getAllByRole('button')).filter(Boolean);
const sheetButtons = () => texts(within(screen.getByRole('dialog')).getAllByRole('button')).filter(Boolean);

async function renderRound(status: InterviewRoundStatus, overrides: RoundOverrides = {}) {
  round = roundOf(status, overrides);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <RoundDashboard clubId={1} recruitmentId={10} roundId={30} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: '1차 면접' });
  passDoubleTapWindow();
  return queryClient;
}
/** 다른 운영진이 바꾼 상세를 다시 받는다. */
async function receive(queryClient: QueryClient, status: InterviewRoundStatus, overrides: RoundOverrides) {
  round = roundOf(status, overrides);
  await act(() => queryClient.invalidateQueries());
}

const COLLECTING_MEMBERS = [
  member(1, '정하늘'), member(2, '이준호', { applicationResult: 'ACCEPTED' }), invited(3, '김서연'), invited(4, '최소율'),
  noSlot(5, '오지훈'), excluded(6, '빠진이'), excluded(7, '박불합', { applicationResult: 'REJECTED' }),
];
/** 이름으로 접이 목록의 줄을 읽는다. */
const memberRows = () => screen.queryAllByRole('group').map((group) => group.textContent).filter((text) => /2026\d/.test(text ?? ''));

describe('응답 모으기 모바일 — 요약 카드', () => {
  it('제외된 사람을 빼고 답한 사람·되는 시간 없는 사람·아직인 사람을 세고, 막대는 답을 마친 비율이다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    expect(texts(within(summary()).getAllByRole('listitem'))).toEqual(['2명 답함', '1명 되는 시간 없음', '2명 아직']);
    expect(progressBar()).toHaveStyle({ width: '60%' });
    // 지금까지의 숫자 네 칸과 안내 띠는 없다.
    expect(within(summary()).queryByRole('term')).not.toBeInTheDocument();
  });

  it('되는 시간이 없다고 한 사람이 없으면 그 칸을 뺀다. 모두 답했으면 0명 아직이다', async () => {
    await renderRound('COLLECTING', { members: [member(1, '정하늘')] });
    expect(texts(within(summary()).getAllByRole('listitem'))).toEqual(['1명 답함', '0명 아직']);
    expect(progressBar()).toHaveStyle({ width: '100%' });
  });

  it.each([
    ['며칠 전', '2027-01-01T23:59:00+09:00', false, '마감까지 2일 · 1월 3일 (일) 18:00'],
    ['당일', '2027-01-03T09:00:00+09:00', false, '오늘 18:00 마감'],
    ['지남', '2027-01-04T09:00:00+09:00', true, '마감이 지났습니다 · 1월 3일 (일) 18:00'],
    ['기기 시계가 늦어도 서버가 지났다고 하면 지남', '2027-01-02T09:00:00+09:00', true, '마감이 지났습니다 · 1월 3일 (일) 18:00'],
    ['어제 받은 상세를 열어 둠', '2027-01-04T09:00:00+09:00', false, '마감이 지났습니다 · 1월 3일 (일) 18:00'],
  ])('마감 — %s', async (_case, now, deadlinePassed, text) => {
    vi.setSystemTime(new Date(now));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS, deadlinePassed });
    expect(within(summary()).getByText(text)).toBeInTheDocument();
  });
});

describe('응답 모으기 모바일 — 아래 바와 관리 시트', () => {
  const ALL_ANSWERED = [member(1, '정하늘'), noSlot(5, '오지훈')];

  it.each([
    { why: '마감 전 · 답하지 않은 사람 있음', deadlinePassed: false, members: COLLECTING_MEMBERS, primary: '2명에게 다시 알리기', items: ['마감 연장', '응답 그만 받고 시간 정하기', '라운드 취소'] },
    { why: '마감 전 · 모두 답함', deadlinePassed: false, members: ALL_ANSWERED, primary: '시간 정하기', items: ['다시 알리기', '마감 연장', '라운드 취소'] },
    { why: '마감 뒤', deadlinePassed: true, members: COLLECTING_MEMBERS, primary: '시간 정하기', items: ['다시 알리기', '마감 연장', '라운드 취소'] },
  ])('$why — 주 버튼은 $primary', async ({ deadlinePassed, members, primary, items }) => {
    await renderRound('COLLECTING', { deadlinePassed, members });
    expect(barButtons()).toEqual([primary]);
    tap(button('라운드 관리'));
    expect(sheetButtons().map((text) => items.find((item) => text?.startsWith(`${item} `)))).toEqual(items);
  });

  it.each([
    { deadlinePassed: true, members: COLLECTING_MEMBERS, reason: '마감이 지나 답할 수 없습니다. 마감을 늘리면서 알려 주세요' },
    { deadlinePassed: false, members: ALL_ANSWERED, reason: '모두 응답해 알릴 사람이 없습니다' },
    { deadlinePassed: true, members: ALL_ANSWERED, reason: '모두 응답해 알릴 사람이 없습니다' },
  ])('시트의 다시 알리기는 잠겨 있고 까닭을 적는다 — $reason', async ({ deadlinePassed, members, reason }) => {
    await renderRound('COLLECTING', { deadlinePassed, members });
    tap(button('라운드 관리'));
    expect(button(/^다시 알리기/)).toBeDisabled();
    expect(button(/^다시 알리기/)).toHaveTextContent(reason);
  });

  it('다시 알리기는 확인 없이 보내고, 보내는 동안과 끝난 직후의 누름은 받지 않는다', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.post('*/leader/interview-rounds/30/remind', recorded(async () => { await gate; return { notifiedMemberCount: 2 }; })));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    const remind = button('2명에게 다시 알리기');
    passDoubleTapWindow();
    // 두 누름 사이에 요청 상태가 아직 그려지지 않아도 한 번만 나간다.
    fireEvent.click(remind);
    fireEvent.click(remind);
    await waitFor(() => expect(remind).toHaveAttribute('aria-disabled', 'true'));
    tap(remind);
    await waitFor(() => expect(actionPaths()).toEqual(['POST /remind']));
    release();
    expect(await screen.findByText('재알림 발송 완료 — 2명')).toBeInTheDocument();
    expect(remind).not.toHaveAttribute('aria-disabled');
    fireEvent.click(remind);
    await settle();
    expect(actionPaths()).toEqual(['POST /remind']);
    tap(remind);
    await waitFor(() => expect(actionPaths()).toHaveLength(2));
  });

  it('다시 알리기가 실패하면 까닭을 알리고 다시 누를 수 있다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/remind', recorded(() => fail('알림을 보낼 대상이 없습니다.'))));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    tap(button('2명에게 다시 알리기'));
    expect(await screen.findByText('알림을 보낼 대상이 없습니다.')).toBeInTheDocument();
    expect(button('2명에게 다시 알리기')).not.toHaveAttribute('aria-disabled');
  });

  const DEADLINE_PASSED = '마감이 지나 답할 수 없습니다. 마감을 늘리면서 알려 주세요';
  it.each([
    ['마감이 지났으면', { members: COLLECTING_MEMBERS, deadlinePassed: true }, DEADLINE_PASSED],
    ['그사이 모두 답했으면', { members: ALL_ANSWERED }, '모두 응답해 알릴 사람이 없습니다'],
  ])('보내기 전에 받은 새 상세에서 %s 알리지 않고 까닭을 알린다', async (_case, fresh, reason) => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    round = roundOf('COLLECTING', fresh);
    tap(button('2명에게 다시 알리기'));
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '시간 정하기' })).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('보내기 전에 상세를 받는 동안에도 잠겨 있어 두 번 눌러도 한 번만 묻고 한 번만 보낸다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.get('*/leader/interview-rounds/30', async () => { detailRequestCount += 1; await gate; return json(round); }));
    const remind = button('2명에게 다시 알리기');
    passDoubleTapWindow();
    fireEvent.click(remind);
    fireEvent.click(remind);
    await waitFor(() => expect(remind).toHaveAttribute('aria-disabled', 'true'));
    tap(remind);
    await settle();
    expect(detailRequestCount).toBe(2);
    expect(requests).toEqual([]);
    release();
    expect(await screen.findByText('재알림 발송 완료 — 2명')).toBeInTheDocument();
    expect(actionPaths()).toEqual(['POST /remind']);
  });

  it('보내기 전에 상세를 받지 못하면 보내지 않고 까닭을 알리며, 화면이 남아 다시 누를 수 있다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    server.use(http.get('*/leader/interview-rounds/30', () => fail('라운드를 찾을 수 없습니다.'), { once: true }));
    tap(button('2명에게 다시 알리기'));
    expect(await screen.findByText('라운드를 찾을 수 없습니다.')).toBeInTheDocument();
    expect(requests).toEqual([]);
    tap(button('2명에게 다시 알리기'));
    expect(await screen.findByText('재알림 발송 완료 — 2명')).toBeInTheDocument();
  });

  it('상세를 연 채 마감을 넘기면 한 번 다시 받아 주 버튼도 바뀐다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    round = roundOf('COLLECTING', { members: COLLECTING_MEMBERS, deadlinePassed: true });
    vi.setSystemTime(new Date('2027-01-03T18:00:01+09:00'));
    tap(button('라운드 관리'));
    await waitFor(() => expect(button(/^다시 알리기/)).toHaveTextContent(DEADLINE_PASSED));
    tap(button('창 닫기'));
    expect(barButtons()).toEqual(['시간 정하기']);
    expect(detailRequestCount).toBe(2);
  });

  it('기기 시계만 빨라 서버가 아직 마감 전이라 하면 되풀이해 받지 않는다', async () => {
    const queryClient = await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    vi.setSystemTime(new Date('2027-01-03T18:00:01+09:00'));
    tap(button('라운드 관리'));
    await waitFor(() => expect(detailRequestCount).toBe(2));
    tap(button('창 닫기'));
    await settle();
    expect(detailRequestCount).toBe(2);
    await receive(queryClient, 'COLLECTING', { members: COLLECTING_MEMBERS });
    await settle();
    expect(detailRequestCount).toBe(3);
  });

  it('데스크탑은 마감을 넘겨도 다시 받지 않고, 재알림도 바로 보낸다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    widenToDesktop();
    vi.setSystemTime(new Date('2027-01-03T18:00:01+09:00'));
    tap(button('마감 연장'));
    tap(button('취소'));
    await settle();
    expect(detailRequestCount).toBe(1);
    let detailRequestsBeforeRemind = 0;
    server.use(http.post('*/leader/interview-rounds/30/remind', recorded(() => {
      detailRequestsBeforeRemind = detailRequestCount;
      return { notifiedMemberCount: 2 };
    })));
    tap(button('재알림'));
    expect(await screen.findByText('재알림 발송 완료 — 2명')).toBeInTheDocument();
    expect(detailRequestsBeforeRemind).toBe(1);
  });

  it.each([
    ['마감이 늘어 시간 정하기', 'COLLECTING'],
    ['수집이 시작돼 이어서 작성', 'DRAFT'],
  ] as const)('%s 자리에 다시 알리기가 오면 직후의 누름을 삼킨다', async (_case, status) => {
    const queryClient = await renderRound(status, { members: COLLECTING_MEMBERS, deadlinePassed: true });
    passDoubleTapWindow();
    await receive(queryClient, 'COLLECTING', { members: COLLECTING_MEMBERS });
    fireEvent.click(await screen.findByRole('button', { name: '2명에게 다시 알리기' }));
    await settle();
    expect(requests).toEqual([]);
  });

  it('관리 시트에서 시간을 정하면 창과 시트가 함께 닫힌다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    tap(button('라운드 관리'));
    tap(button(/^응답 그만 받고 시간 정하기/));
    tap(within(screen.getByRole('dialog', { name: '응답을 그만 받고 시간을 정할까요?' })).getByRole('button', { name: '더 기다리기' }));
    expect(screen.getByRole('dialog', { name: '1차 면접 관리' })).toBeInTheDocument();
    tap(button(/^응답 그만 받고 시간 정하기/));
    tap(button('시간 정하기'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actionPaths()).toEqual(['POST /auto-assign']);
  });
});

describe('응답 모으기 모바일 — 마감 연장', () => {
  const NOTIFY = /^아직 답하지 않은 2명에게 알리기/;
  const openExtend = () => {
    tap(button('라운드 관리'));
    tap(button(/^마감 연장/));
    fireEvent.change(screen.getByLabelText('새 마감'), { target: { value: '2027-01-05T18:00' } });
  };

  it('알림을 켠 채 연장하면 연장 뒤에 다시 알리고, 두 번 눌러도 한 번씩만 나간다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    expect(screen.getByRole('checkbox', { name: NOTIFY })).toBeChecked();
    expect(screen.getByRole('checkbox')).toHaveAccessibleName('아직 답하지 않은 2명에게 알리기 새 마감 시각을 함께 보냅니다');
    const extend = button('연장하고 알리기');
    passDoubleTapWindow();
    fireEvent.click(extend);
    fireEvent.click(extend);
    expect(await screen.findByText('마감 일시가 연장되었습니다. 재알림 발송 완료 — 2명')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests).toEqual([
      { path: 'PATCH ', body: { availabilityDeadline: '2027-01-05T18:00' } },
      { path: 'POST /remind', body: null },
    ]);
  });

  it('알림을 끄면 연장만 한다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    tap(screen.getByRole('checkbox', { name: NOTIFY }));
    tap(button('연장하기'));
    expect(await screen.findByText('마감 일시가 연장되었습니다.')).toBeInTheDocument();
    expect(actionPaths()).toEqual(['PATCH ']);
  });

  it('모두 답했으면 알릴 사람이 없어 체크박스가 없다', async () => {
    await renderRound('COLLECTING', { members: [member(1, '정하늘')] });
    openExtend();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    tap(button('연장하기'));
    await waitFor(() => expect(actionPaths()).toEqual(['PATCH ']));
  });

  it('창을 연 사이 한 사람이 답하면 알릴 수도 따라 바뀌고, 창은 닫히지 않는다', async () => {
    const queryClient = await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    await receive(queryClient, 'COLLECTING', { members: [member(3, '김서연'), invited(4, '최소율')] });
    expect(await screen.findByRole('checkbox', { name: /^아직 답하지 않은 1명에게 알리기/ })).toBeChecked();
    expect(screen.getByLabelText('새 마감')).toHaveValue('2027-01-05T18:00');
  });

  it('연장이 거절되면 창 안에 까닭을 적고 알리지 않는다', async () => {
    server.use(http.patch('*/leader/interview-rounds/30', recorded(() => fail('마감은 지금보다 뒤여야 합니다.'))));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    tap(button('연장하고 알리기'));
    expect(await within(screen.getByRole('dialog', { name: '마감 연장' })).findByRole('alert')).toHaveTextContent('마감은 지금보다 뒤여야 합니다.');
    expect(button('연장하고 알리기')).toBeEnabled();
    expect(actionPaths()).toEqual(['PATCH ']);
  });

  it('연장하는 사이 마지막 사람이 답해 알림이 거절되면 연장된 것만 알린다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/remind', recorded(() => {
      round = roundOf('COLLECTING', { members: [member(3, '김서연'), member(4, '최소율')] });
      return fail('알림을 보낼 대상이 없습니다.');
    })));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    tap(button('연장하고 알리기'));
    expect(await screen.findByText('마감 일시가 연장되었습니다.')).toBeInTheDocument();
    expect(screen.queryByText(/알림을 보내지 못했습니다/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(actionPaths()).toEqual(['PATCH ', 'POST /remind']);
  });

  it('알림만 실패하면 마감은 늘었다고 알린다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/remind', recorded(() => fail('알림을 보낼 대상이 없습니다.'))));
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    openExtend();
    tap(button('연장하고 알리기'));
    expect(await screen.findByText('마감은 늘렸지만 알림을 보내지 못했습니다. 다시 알리기를 눌러 주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(actionPaths()).toEqual(['PATCH ', 'POST /remind']);
  });
});

describe('응답 모으기 모바일 — 면접 시간', () => {
  const slotSection = () => screen.getByRole('button', { name: '시간 추가' }).closest<HTMLElement>('#round-slots-section')!;
  const slotRows = () => texts(within(slotSection()).getAllByRole('listitem'));

  it('줄마다 고른 사람 수를 적고, 정원의 두 배를 넘게 고른 시간을 많은 순으로 두 개까지 알린다', async () => {
    await renderRound('COLLECTING', {
      members: COLLECTING_MEMBERS,
      slots: [
        slot(1, '2027-01-05T17:00', { selectedCount: 4 }), slot(2, '2027-01-05T17:30', { selectedCount: 9 }),
        slot(3, '2027-01-05T18:00', { selectedCount: 8 }), slot(4, '2027-01-06T17:00', { selectedCount: 5 }),
      ],
    });
    expect(within(slotSection()).getByRole('heading', { name: '어느 시간이 몰리나요' })).toBeInTheDocument();
    expect(within(slotSection()).getByText('시간마다 2명씩 볼 수 있습니다')).toBeInTheDocument();
    expect(slotRows()).toEqual(['5일 17:004명', '5일 17:309명', '5일 18:008명', '6일 17:005명']);
    expect(within(slotSection()).getByText('5일 17:30과 18:00에 몰렸습니다. 시간을 더 열면 더 많이 배정할 수 있습니다.')).toBeInTheDocument();
  });

  it('정원이 섞였으면 줄마다 적고, 달이 바뀌면 달까지 적는다', async () => {
    await renderRound('COLLECTING', {
      members: COLLECTING_MEMBERS,
      slots: [slot(1, '2026-12-31T17:00', { selectedCount: 2, capacity: 1 }), slot(2, '2027-01-01T09:00', { selectedCount: 2, capacity: 3 })],
    });
    expect(screen.queryByText(/씩 볼 수 있습니다/)).not.toBeInTheDocument();
    expect(slotRows()).toEqual(['12월 31일 17:00정원 1명2명', '1월 1일 09:00정원 3명2명']);
    // 두 배(2명)까지는 몰린 것이 아니다.
    expect(screen.queryByText(/몰렸습니다/)).not.toBeInTheDocument();
  });

  it('아무도 고르지 않았으면 제목은 면접 시간이다. 시간 추가와 줄마다의 관리는 남는다', async () => {
    await renderRound('COLLECTING', { members: [invited(3, '김서연')], slots: [slot(1, '2027-01-05T17:00')] });
    expect(within(slotSection()).getByRole('heading', { name: '면접 시간' })).toBeInTheDocument();
    expect(button('1월 5일 17:00 ~ 17:59 관리')).toBeInTheDocument();
    tap(button('시간 추가'));
    expect(screen.getByRole('dialog', { name: '시간 추가' })).toBeInTheDocument();
  });
});

describe('응답 모으기 모바일 — 사람 목록', () => {
  it('답하지 않은 사람만 펼쳐 두고, 답한 사람과 빠진 사람은 눌러서 연다', async () => {
    await renderRound('COLLECTING', { members: COLLECTING_MEMBERS });
    const folds = ['아직 답하지 않은 사람 2명', '답한 사람 2명', '빠진 사람 2명'];
    expect(folds.map((name) => button(name).getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
    expect(memberRows()).toEqual(['오지훈 20265평일 저녁 7시 이후만 가능합니다.', '김서연 20263선택 0개초대됨', '최소율 20264선택 0개초대됨']);
    tap(button('답한 사람 2명'));
    tap(button('빠진 사람 2명'));
    tap(button('아직 답하지 않은 사람 2명'));
    expect(memberRows()).toEqual([
      '오지훈 20265평일 저녁 7시 이후만 가능합니다.', '정하늘 20261선택 1개응답 완료', '이준호 20262선택 1개응답 완료',
      '빠진이 20266선택 1개제외됨', '박불합 20267선택 1개불합격',
    ]);
  });

  it('비어 있는 목록은 그리지 않는다', async () => {
    await renderRound('COLLECTING', { members: [member(1, '정하늘')] });
    expect(button('답한 사람 1명')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^아직 답하지 않은 사람/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^빠진 사람/ })).not.toBeInTheDocument();
  });

  it('제외하면 알림이 가지 않는다고 적고, 접힌 빠진 사람으로 옮겨 가면 포커스는 맨 위 카드가 받는다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/members/3/exclude', recorded(() => {
      round = roundOf('COLLECTING', { members: [excluded(3, '김서연'), invited(4, '최소율')] });
      return null;
    })));
    await renderRound('COLLECTING', { members: [invited(3, '김서연'), invited(4, '최소율')] });
    tap(button('김서연 20263 관리'));
    expect(button(/^제외/)).toHaveTextContent('지원자에게 알림은 가지 않습니다');
    tap(button(/^제외/));
    expect(screen.getByRole('dialog', { name: '김서연 제외' })).toHaveTextContent('지원자에게 알림은 가지 않습니다');
    tap(button('제외하기'));
    expect(await screen.findByRole('button', { name: '빠진 사람 1명' })).toBeInTheDocument();
    await waitFor(() => expect(summary()).toHaveFocus());
  });
});

const ASSIGNING_SLOTS = [
  slot(1, '2027-01-05T17:00', { assignedCount: 2 }), slot(2, '2027-01-05T18:00', { capacity: 1, assignedCount: 1 }), slot(3, '2027-01-07T17:00', { assignedCount: 1 }),
];
const ASSIGNED_MEMBERS = [
  member(1, '정하늘', { assignedSlotId: 1 }),
  member(2, '이준호', { assignedSlotId: 3 }),
  member(3, '가합격', { assignedSlotId: 1, applicationResult: 'ACCEPTED' }),
  noSlot(4, '배정된이', { assignedSlotId: 2 }),
];
const REMAINING_MEMBERS = [
  noSlot(5, '오지훈'), invited(6, '최소율', { unresponded: true }), member(7, '한지민'), member(8, '가불합', { applicationResult: 'REJECTED' }),
];
const ASSIGNING = {
  members: [...ASSIGNED_MEMBERS, ...REMAINING_MEMBERS, excluded(9, '빠진이')], slots: ASSIGNING_SLOTS, deadlinePassed: true,
};
const pill = (name: string) => within(screen.getByRole('group', { name: '지원자 보기' })).getByRole('button', { name });
const pressedPills = () => texts(screen.getAllByRole('button', { pressed: true }));

describe('배정 검토 모바일 — 요약과 알약', () => {
  it('정해진 사람과 남은 사람을 세고, 아직 알리지 않았다고 적는다. 가능없음 섹션은 없다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    expect(within(summary()).getByText('아직 아무에게도 알리지 않았습니다')).toBeInTheDocument();
    expect(texts(within(summary()).getAllByRole('listitem'))).toEqual(['4명 시간 정해짐', '4명 남음']);
    expect(progressBar()).toHaveStyle({ width: '50%' });
    expect(screen.queryByText(/가능한 시간이 없는 지원자/)).not.toBeInTheDocument();
    expect(texts(within(screen.getByRole('group', { name: '지원자 보기' })).getAllByRole('button'))).toEqual(['남은 사람 4', '전체 8', '시간표']);
    expect(barButtons()).toEqual(['자동배정 다시', '확정']);
    expect(screen.getByRole('heading', { name: '면접 슬롯' })).toBeInTheDocument();
  });

  it('남은 사람이 있으면 남은 사람부터, 없으면 시간표부터 보인다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    expect(pressedPills()).toEqual(['남은 사람 4']);
    cleanup();
    await renderRound('ASSIGNING', { ...ASSIGNING, members: ASSIGNED_MEMBERS });
    expect(pressedPills()).toContain('시간표');
    tap(pill('남은 사람 0'));
    expect(screen.getByText('남은 사람이 없습니다')).toBeInTheDocument();
  });
});

describe('배정 검토 모바일 — 남은 사람', () => {
  it('까닭과 적어 낸 말을 줄이지 않고 적고, 결과가 정해진 사람은 버튼 대신 까닭을 적는다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    expect(screen.getByText('남은 자리 1개')).toBeInTheDocument();
    expect(memberRows()).toEqual([
      '오지훈 20265되는 시간 없음 · 평일 저녁 7시 이후만 가능합니다.시간 정하기',
      '최소율 20266답하지 않음시간 정하기',
      '한지민 20267답했지만 아직 못 정함시간 정하기',
      '가불합 20268답했지만 아직 못 정함결과 확정 — 수동 배정 불가',
    ]);
    // 배정은 줄의 버튼이 맡으므로 ⋯ 에는 제외만 있다.
    tap(button('오지훈 20265 관리'));
    expect(sheetButtons()).toHaveLength(1);
    expect(button(/^제외/)).toBeInTheDocument();
  });

  it('시간 정하기는 수동 배정 창을 열고, 정해져 줄이 사라지면 포커스는 맨 위 카드가 받는다', async () => {
    server.use(http.put('*/leader/interview-rounds/30/members/5/schedule', recorded(() => {
      round = roundOf('ASSIGNING', { ...ASSIGNING, members: [...ASSIGNED_MEMBERS, noSlot(5, '오지훈', { assignedSlotId: 3 }), invited(6, '최소율')] });
      return null;
    })));
    await renderRound('ASSIGNING', ASSIGNING);
    tap(within(screen.getByRole('group', { name: /^오지훈/ })).getByRole('button', { name: '오지훈 시간 정하기' }));
    tap(within(screen.getByRole('dialog', { name: '오지훈 수동 배정' })).getByRole('radio', { name: /^1월 7일 17:00/ }));
    tap(button('배정'));
    await waitFor(() => expect(memberRows()).toHaveLength(1));
    expect(texts(within(summary()).getAllByRole('listitem'))).toEqual(['5명 시간 정해짐', '1명 남음']);
    await waitFor(() => expect(summary()).toHaveFocus());
    expect(requests).toEqual([{ path: 'PUT /members/5/schedule', body: { slotId: 3, expectedRoundStatus: 'ASSIGNING' } }]);
  });
});

describe('배정 검토 모바일 — 전체와 시간표', () => {
  it('전체는 제외되지 않은 모두와 접힌 빠진 사람이고, 배정된 뒤에도 적어 낸 말을 보인다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    tap(pill('전체 8'));
    expect(memberRows()).toHaveLength(8);
    expect(memberRows()[3]).toBe('배정된이 202641월 5일 18:00 ~ 18:59평일 저녁 7시 이후만 가능합니다.가능없음');
    expect(memberRows()[4]).toBe('오지훈 20265배정 없음 · 선택 0개평일 저녁 7시 이후만 가능합니다.가능없음');
    expect(button('빠진 사람 1명')).toHaveAttribute('aria-expanded', 'false');
    tap(button('정하늘 20261 관리'));
    expect(sheetButtons().map((text) => text?.split(' ')[0])).toEqual(['수동', '제외']);
  });

  it('시간표는 고른 날의 사람을 시간순으로 보이고, 이름은 지원서로 간다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    tap(pill('시간표'));
    const dates = within(screen.getByRole('group', { name: '면접 날짜' }));
    expect(texts(dates.getAllByRole('button'))).toEqual(['5일 (화) 3', '7일 (목) 1']);
    expect(pressedPills()).toEqual(['시간표', '5일 (화) 3']);
    expect(texts(screen.getAllByRole('listitem').filter((item) => /^\d\d:\d\d/.test(item.textContent ?? '')))).toEqual([
      '17:00정하늘 20261가합격 20263합격', '18:00배정된이 20264',
    ]);
    expect(screen.getByRole('link', { name: '정하늘 20261' })).toHaveAttribute('href', '/manage/clubs/1/recruitments/10/applicants/101');
    tap(button('가합격 20263 관리'));
    expect(sheetButtons()).toHaveLength(1);
    tap(button('창 닫기'));
    tap(dates.getByRole('button', { name: '7일 (목) 1' }));
    expect(memberRows()).toEqual(['이준호 20262']);
  });

  it('하루뿐이면 날짜 알약이 없고, 아무도 정해지지 않았으면 그렇다고 적는다', async () => {
    await renderRound('ASSIGNING', { ...ASSIGNING, members: [ASSIGNED_MEMBERS[0]!] });
    expect(memberRows()).toEqual(['정하늘 20261']);
    expect(screen.queryByRole('group', { name: '면접 날짜' })).not.toBeInTheDocument();
    cleanup();
    await renderRound('ASSIGNING', { ...ASSIGNING, members: REMAINING_MEMBERS });
    tap(pill('시간표'));
    expect(screen.getByText('아직 시간이 정해진 사람이 없습니다')).toBeInTheDocument();
  });

  it('해를 넘긴 날짜는 달까지 적는다', async () => {
    await renderRound('ASSIGNING', {
      members: [member(1, '정하늘', { assignedSlotId: 2 }), member(2, '이준호', { assignedSlotId: 1 })],
      slots: [slot(1, '2026-12-31T17:00'), slot(2, '2027-01-01T09:00')],
    });
    expect(texts(within(screen.getByRole('group', { name: '면접 날짜' })).getAllByRole('button'))).toEqual(['12월 31일 (목) 1', '1월 1일 (금) 1']);
  });
});

describe('배정 검토 모바일 — 확정', () => {
  const CONFIRM = '*/leader/interview-rounds/30/confirm';
  const unresolved = (unresponded: InterviewRoundDetailMember[], responded: [InterviewRoundDetailMember, number[]][]) =>
    HttpResponse.json({
      ok: false, message: '미처리 지원자가 있습니다',
      data: {
        code: 'INTERVIEW_ROUND_HAS_UNRESOLVED_MEMBERS',
        unresponded: unresponded.map(({ applicationId, userName, status }) => ({ applicationId, applicantName: userName, memberStatus: status })),
        respondedUnassigned: responded.map(([{ applicationId, userName }, selectedSlotIds]) => ({ applicationId, applicantName: userName, selectedSlotIds })),
      },
    }, { status: 409 });
  const [NO_SLOT, INVITED, RESPONDED, DECIDED] = REMAINING_MEMBERS as [InterviewRoundDetailMember, InterviewRoundDetailMember, InterviewRoundDetailMember, InterviewRoundDetailMember];
  /** 화면이 보여 준 남은 사람 그대로 — 한지민이 고른 시간은 찼고, 가불합은 결과가 정해져 빈자리를 따지지 않는다. */
  const sameList = () => unresolved([NO_SLOT, INVITED], [[RESPONDED, [1, 2]], [DECIDED, [3]]]);
  const confirmAnswers = (whenAsked: () => unknown, whenForced: () => unknown = () => {
    round = { ...round, status: 'SCHEDULED' };
    return { assignedMemberCount: 4, excludedMemberCount: 4 };
  }) => server.use(http.post(CONFIRM, (info) => recorded(new URL(info.request.url).searchParams.get('force') === 'true' ? whenForced : whenAsked)(info)));
  const openSheet = () => {
    tap(button('확정'));
    return within(screen.getByRole('dialog', { name: '면접 일정을 확정할까요?' }));
  };

  it('누구에게 알림이 가고 누가 빠지는지 먼저 보인다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    const sheet = openSheet();
    expect(sheet.getByText('공학관 2201호')).toBeInTheDocument();
    expect(sheet.getByText('확정한 뒤에는 장소를 고칠 수 없습니다')).toBeInTheDocument();
    expect(texts(sheet.getAllByRole('listitem'))).toEqual([
      '4명 일정 확정 알림이 갑니다 1월 5일 (화) ~ 1월 7일 (목)',
      '4명 이 라운드에서 빠지고 대기열로 돌아갑니다 알림이 가지 않으니 다음 라운드에서 부르거나 따로 연락해 주세요',
    ]);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('보낸 뒤에는 라운드를 취소할 수 없고, 한 사람씩 시간만 바꿀 수 있습니다.');
    expect(sheetButtons()).toEqual(['고치기', '취소', '4명에게 알리기']);
  });

  it('모두 정해졌으면 빠지는 사람을 적지 않는다', async () => {
    await renderRound('ASSIGNING', { ...ASSIGNING, members: ASSIGNED_MEMBERS });
    expect(openSheet().getAllByRole('listitem')).toHaveLength(1);
  });

  it('시트를 연 사이 상세가 바뀌면 숫자가 따라 바뀌고 시트는 닫히지 않는다', async () => {
    const queryClient = await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    await receive(queryClient, 'ASSIGNING', { ...ASSIGNING, members: [...ASSIGNED_MEMBERS.slice(0, 1), NO_SLOT, INVITED] });
    expect(await screen.findByRole('button', { name: '1명에게 알리기' })).toBeInTheDocument();
    expect(texts(within(screen.getByRole('dialog')).getAllByRole('listitem'))).toEqual([
      expect.stringMatching(/^1명 .*1월 5일 \(화\)$/), expect.stringMatching(/^2명 이 라운드에서/),
    ]);
  });

  it('거절된 명단이 보여 준 남은 사람과 같으면 다시 묻지 않고 확정한다. 끝날 때까지 잠겨 있고 두 번 눌러도 한 번이다', async () => {
    let releaseDetail: () => void = () => {};
    const detailGate = new Promise<void>((resolve) => { releaseDetail = resolve; });
    confirmAnswers(sameList);
    await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    server.use(http.get('*/leader/interview-rounds/30', async () => { await detailGate; return json(round); }));
    const notify = button('4명에게 알리기');
    passDoubleTapWindow();
    fireEvent.click(notify);
    fireEvent.click(notify);
    await waitFor(() => expect(actionPaths()).toEqual(['POST /confirm?force=false']));
    // 상세를 다시 받는 사이 요청은 없지만 시트는 잠겨 있다.
    await settle();
    expect(notify).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    tap(notify);
    expect(actionPaths()).toHaveLength(1);
    releaseDetail();
    expect(await screen.findByText('확정 완료 — 4명 알림')).toBeInTheDocument();
    expect(actionPaths()).toEqual(['POST /confirm?force=false', 'POST /confirm?force=true']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('group', { name: '확정 1차 면접' })).toHaveFocus());
  });

  it.each([
    ['그사이 한 사람이 더 남음', () => unresolved([NO_SLOT, INVITED, ASSIGNED_MEMBERS[0]!], [[RESPONDED, [1]], [DECIDED, [3]]])],
    ['고른 시간에 빈자리가 있는 사람이 있음', () => unresolved([NO_SLOT, INVITED], [[RESPONDED, [1, 3]], [DECIDED, [3]]])],
  ])('%s — 지금 미처리 창을 띄운다', async (_case, answer) => {
    confirmAnswers(answer);
    await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    tap(button('4명에게 알리기'));
    const dialog = await screen.findByRole('dialog', { name: '미처리 지원자가 있습니다' });
    expect(actionPaths()).toEqual(['POST /confirm?force=false']);
    tap(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(button('확정')).toHaveFocus());
  });

  it('Safari 처럼 누른 버튼이 포커스를 갖지 않아도, 시트를 취소하면 포커스가 [확정]으로 간다', async () => {
    await renderRound('ASSIGNING', ASSIGNING);
    fireEvent.click(button('확정'));
    tap(within(screen.getByRole('dialog', { name: '면접 일정을 확정할까요?' })).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(button('확정')).toHaveFocus());
  });

  it('데스크탑의 [확정]은 정해진 사람이 없어도 잠기지 않아, 창을 취소하면 포커스가 그리로 간다', async () => {
    await renderRound('ASSIGNING', { ...ASSIGNING, members: REMAINING_MEMBERS });
    widenToDesktop();
    fireEvent.click(button('확정'));
    tap(within(screen.getByRole('dialog', { name: '라운드 확정' })).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(button('확정')).toHaveFocus());
  });

  it('미처리 창이 뜬 사이 정해진 사람이 없어져 [확정]이 잠기면, 창을 닫을 때 포커스는 맨 위 카드가 받는다', async () => {
    confirmAnswers(() => {
      round = roundOf('ASSIGNING', { ...ASSIGNING, members: REMAINING_MEMBERS });
      return unresolved([NO_SLOT, INVITED, ASSIGNED_MEMBERS[0]!], [[RESPONDED, [1]], [DECIDED, [3]]]);
    });
    await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    tap(button('4명에게 알리기'));
    const dialog = await screen.findByRole('dialog', { name: '미처리 지원자가 있습니다' });
    await settle();
    tap(within(dialog).getByRole('button', { name: '취소' }));
    expect(button('확정')).toBeDisabled();
    await waitFor(() => expect(summary()).toHaveFocus());
  });

  it('상세를 다시 받지 못했으면 빈자리를 알 수 없어 이어 확정하지 않고 미처리 창을 띄운다', async () => {
    confirmAnswers(sameList);
    await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    // 시트를 열 때의 다시 받기가 끝난 뒤, 거절된 다음의 다시 받기만 실패시킨다.
    await settle();
    server.use(http.get('*/leader/interview-rounds/30', () => new HttpResponse(null, { status: 500 }), { once: true }));
    tap(button('4명에게 알리기'));
    expect(await screen.findByRole('dialog', { name: '미처리 지원자가 있습니다' })).toBeInTheDocument();
    expect(actionPaths()).toEqual(['POST /confirm?force=false']);
  });

  it('이어진 확정이 실패하면 시트 안에 까닭을 적고 다시 누를 수 있다', async () => {
    confirmAnswers(sameList, () => fail('이미 확정된 라운드입니다.'));
    await renderRound('ASSIGNING', ASSIGNING);
    openSheet();
    tap(button('4명에게 알리기'));
    expect(await within(screen.getByRole('dialog', { name: '면접 일정을 확정할까요?' })).findByRole('alert')).toHaveTextContent('이미 확정된 라운드입니다.');
    expect(button('4명에게 알리기')).toBeEnabled();
  });

  it('시간이 정해진 사람이 없으면 확정을 잠그고 까닭을 적는다', async () => {
    await renderRound('ASSIGNING', { ...ASSIGNING, members: [...REMAINING_MEMBERS, excluded(9, '빠진이', { assignedSlotId: 1 })] });
    expect(button('확정')).toBeDisabled();
    expect(within(screen.getByRole('region', { name: '라운드 작업' })).getByText('시간이 정해진 사람이 없어 아직 확정할 수 없습니다')).toBeInTheDocument();
    cleanup();
    await renderRound('ASSIGNING', ASSIGNING);
    expect(button('확정')).toBeEnabled();
    expect(screen.queryByText(/아직 확정할 수 없습니다/)).not.toBeInTheDocument();
  });

  it('장소는 시트에서 고친다 — 고치는 동안 알리기를 잠그고, 빈 값은 저장할 수 없다', async () => {
    server.use(http.patch('*/leader/interview-rounds/30', recorded(() => { round = { ...round, location: '학생회관 301호' }; return null; })));
    await renderRound('ASSIGNING', { ...ASSIGNING, location: null });
    const sheet = openSheet();
    expect(sheet.getByText('아직 없음')).toBeInTheDocument();
    expect(sheet.getByText("적지 않으면 지원자에게 '미정'으로 보입니다")).toBeInTheDocument();
    tap(button('장소 고치기'));
    expect(button('4명에게 알리기')).toBeDisabled();
    const input = sheet.getByLabelText('장소');
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: '   ' } });
    expect(button('저장')).toBeDisabled();
    fireEvent.change(input, { target: { value: ' 학생회관 301호 ' } });
    tap(button('저장'));
    expect(await sheet.findByText('학생회관 301호')).toBeInTheDocument();
    expect(sheet.queryByLabelText('장소')).not.toBeInTheDocument();
    expect(button('4명에게 알리기')).toBeEnabled();
    expect(requests).toEqual([{ path: 'PATCH ', body: { location: '학생회관 301호' } }]);
  });

  it('장소 저장이 거절되면 적던 값을 둔 채 까닭을 적고, 그만두면 알리기가 풀린다', async () => {
    server.use(http.patch('*/leader/interview-rounds/30', recorded(() => fail('이미 확정된 라운드입니다.'))));
    await renderRound('ASSIGNING', ASSIGNING);
    const sheet = openSheet();
    tap(button('장소 고치기'));
    expect(sheet.getByLabelText('장소')).toHaveValue('공학관 2201호');
    fireEvent.change(sheet.getByLabelText('장소'), { target: { value: '학생회관' } });
    tap(button('저장'));
    expect(await sheet.findByRole('alert')).toHaveTextContent('이미 확정된 라운드입니다.');
    expect(sheet.getByLabelText('장소')).toHaveValue('학생회관');
    tap(button('장소 고치기 취소'));
    expect(sheet.queryByRole('alert')).not.toBeInTheDocument();
    expect(sheet.getByText('공학관 2201호')).toBeInTheDocument();
    expect(button('4명에게 알리기')).toBeEnabled();
  });
});
