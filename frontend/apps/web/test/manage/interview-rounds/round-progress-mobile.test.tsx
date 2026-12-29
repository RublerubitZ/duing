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
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  server.use(
    http.get('*/leader/interview-rounds/30', () => json(round)),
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
