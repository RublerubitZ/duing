import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse, type PathParams } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, interviewRoundKeys } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import NewRoundPage from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/page';

/** 새 라운드 마법사의 모바일(768px 미만) 모양 — 단계 표시·묶음 순서·두 번 두드리기. 단계별 규칙은 round-wizard.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const candidate = (applicationId: number, userName: string, status: string) => ({
  applicationId, userId: applicationId, userName, studentId: `2026910${applicationId}`,
  college: 'IT_ENGINEERING', major: '컴퓨터정보공학부', grade: 'FRESHMAN', status, submittedAt: '2026-12-20T10:00:00',
});
const CANDIDATES = [candidate(1, '이준호', 'SUBMITTED'), candidate(2, '정하늘', 'INTERVIEW_PENDING'), candidate(3, '박지민', 'INTERVIEW_PENDING')];
const DRAFT = { roundId: 30, title: '1차 면접', status: 'DRAFT', availabilityDeadline: '2027-01-03T18:00:00', totalMemberCount: 2, respondedMemberCount: 0 };

type NewSlot = { startTime: string; endTime: string; capacity: number };
const REGISTERED_SLOT = { slotId: 1, startTime: '2027-01-05T18:00:00', endTime: '2027-01-05T18:30:00', capacity: 2, selectedCount: 0, assignedCount: 0 };

let rounds: object[] = [];
let slots: object[] = [];
/** 슬롯 만들기 요청마다 보낸 목록 */
let createdSlots: NewSlot[][] = [];
let memberCount = 2;
let detailRequestCount = 0;
let requests: { path: string; body: unknown }[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const recorded = (result: unknown) => async ({ request }: { request: Request }) => {
  const text = await request.text();
  requests.push({ path: `${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`, body: text ? JSON.parse(text) : null });
  return json(result);
};
const server = setupServer(
  http.get('*/leader/recruitments/10/interview-rounds', () => json(rounds)),
  http.get('*/leader/recruitments/10/interview-round-candidates', ({ request }) =>
    json(new URL(request.url).searchParams.get('includeUndecided') === 'false' ? CANDIDATES.slice(1) : CANDIDATES),
  ),
  http.get('*/leader/interview-rounds/30', () => {
    detailRequestCount += 1;
    return json({
      ...DRAFT, location: '공학관 2201호', requestSequence: 0, deadlinePassed: false,
      counts: { totalMemberCount: memberCount, invitedCount: memberCount, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 0 },
      members: [],
      slots,
    });
  }),
  http.post('*/leader/recruitments/10/interview-rounds', recorded({ roundId: 30 })),
  http.post('*/leader/interview-rounds/30/request-availability', recorded({ notifiedMemberCount: 2 })),
  http.post('*/leader/interview-rounds/30/cancel', recorded(null)),
  http.post<PathParams, { slots: NewSlot[] }>('*/leader/interview-rounds/30/slots', async ({ request }) => {
    const body = await request.json();
    createdSlots.push(body.slots);
    slots = [...slots, ...body.slots.map((slot, index) => ({ ...slot, slotId: 100 + index, selectedCount: 0, assignedCount: 0 }))];
    return json({ createdSlotIds: [], reinvitedMemberCount: 0 });
  }),
  http.get('*/leader/clubs/me/managed', () => json([{ clubId: 1, clubName: '코드브루', myRole: 'LEADER' }])),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 단계가 막 바뀌었을 때의 누름은 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  rounds = [];
  requests = [];
  slots = [REGISTERED_SLOT];
  createdSlots = [];
  memberCount = 2;
  detailRequestCount = 0;
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  server.events.removeAllListeners();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  widthListeners.clear();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const tap = (element: HTMLElement) => {
  passDoubleTapWindow();
  fireEvent.click(element);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const currentStep = () =>
  within(screen.getByRole('list', { name: '라운드 생성 진행 단계' }))
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step')?.textContent;

/** 주소부터 연다 — 확정 직후 화면이 applicationIds 로 미리 고를 사람을 넘긴다. */
const renderWizard = async (
  searchParams: Awaited<Parameters<typeof NewRoundPage>[0]['searchParams']> = {},
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
) => {
  const page = await NewRoundPage({
    params: Promise.resolve({ clubId: '1', recruitmentId: '10' }),
    searchParams: Promise.resolve(searchParams),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          {page}
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
const resumeDraft = async () => {
  rounds = [DRAFT];
  await renderWizard();
  await screen.findByRole('dialog', { name: '작성 중인 라운드가 있습니다' });
  tap(button('이어하기'));
  await waitFor(() => expect(screen.getByLabelText('라운드 제목')).toHaveValue('1차 면접'));
};

const openSlotStep = async () => {
  await resumeDraft();
  tap(button('저장하고 다음'));
  await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
};
const fillSlotForm = (days: string[], startTime: string, endTime: string) => {
  days.forEach((day) => tap(button(day)));
  fireEvent.change(screen.getByLabelText('시작'), { target: { value: startTime } });
  fireEvent.change(screen.getByLabelText('끝'), { target: { value: endTime } });
};
/** 라운드 상세 응답을 붙잡아 둔다 — 돌려준 함수를 부르면 그때의 응답이 나간다. */
const holdDetail = () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  server.use(http.get('*/leader/interview-rounds/30', async () => { await gate; }));
  return release;
};
const failDetail = () =>
  server.use(http.get('*/leader/interview-rounds/30', () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 })));
const WEDNESDAY_SLOT = { ...REGISTERED_SLOT, slotId: 2, startTime: '2027-01-06T18:00:00', endTime: '2027-01-06T18:30:00' };
const THREE_DAYS = ['1월 5일 (화)', '1월 6일 (수)', '1월 7일 (목)'];

describe('새 라운드 마법사 — 모바일', () => {
  it('단계는 한 줄과 막대로 보이고, 낭독기에는 네 단계 이름과 지금 단계가 남는다', async () => {
    await renderWizard();
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: '라운드 생성 진행 단계' })).getAllByRole('listitem');
    expect(steps.map((item) => item.textContent)).toEqual(['1 대상 선정', '2 라운드 정보', '3 슬롯 등록', '4 검토·발송']);
    expect(currentStep()).toBe('1 대상 선정');
  });

  it('면접 대상 묶음을 미결정보다 먼저 둔다', async () => {
    await renderWizard();
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      '면접 대상',
      '미결정(지원 완료·보류)',
    ]);
  });

  it('미결정을 숨겨도 고른 사람은 남고, 라운드를 만들 때 함께 보낸다', async () => {
    await renderWizard();
    tap(await screen.findByRole('checkbox', { name: '이준호 선택' }));
    tap(screen.getByRole('checkbox', { name: '정하늘 선택' }));
    tap(screen.getByRole('checkbox', { name: '미결정 포함' }));
    expect(await screen.findByRole('button', { name: '이준호 선택 해제' })).toBeInTheDocument();
    tap(button('다음'));
    expect(currentStep()).toBe('2 라운드 정보');
    fireEvent.change(screen.getByLabelText('라운드 제목'), { target: { value: '1차 면접' } });
    fireEvent.change(screen.getByLabelText('가능시간 제출 마감'), { target: { value: '2027-01-03T18:00' } });
    tap(button('라운드 생성'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    expect(requests).toEqual([
      {
        path: 'POST /leader/recruitments/10/interview-rounds',
        body: { title: '1차 면접', availabilityDeadline: '2027-01-03T18:00', applicationIds: [1, 2] },
      },
    ]);
  });

  it('3단계 다음을 두 번 두드려도 그 자리에 온 발송은 눌리지 않고, 발송은 확인 창을 거쳐 한 번 보낸다', async () => {
    await resumeDraft();
    tap(button('저장하고 다음'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    tap(button('다음'));
    expect(button('발송')).toBeEnabled();
    fireEvent.click(button('발송'));
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    button('발송').focus();
    tap(button('발송'));
    expect(screen.getByRole('dialog', { name: '가능시간 요청 발송' })).toHaveTextContent('면접 대상 2명에게 가능시간을 묻는 알림이 갑니다. 보낸 알림은 되돌릴 수 없습니다.');
    fireEvent.click(button('발송하기'));
    await settle();
    expect(requests).toEqual([]);

    server.use(http.post('*/leader/interview-rounds/30/request-availability', () => HttpResponse.json({ ok: false, message: '현재 단계에서 허용되지 않는 라운드 상태 변경입니다.', data: null }, { status: 409 }), { once: true }));
    tap(button('발송하기'));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('현재 단계에서 허용되지 않는 라운드 상태 변경입니다.');
    tap(button('취소'));
    await waitFor(() => expect(button('발송')).toHaveFocus());

    tap(button('발송'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    tap(button('발송하기'));
    expect(await screen.findByRole('heading', { name: '2명에게 보냈습니다' })).toBeInTheDocument();
    expect(requests.map((request) => request.path)).toEqual(['POST /leader/interview-rounds/30/request-availability']);
  });

  it('발송 확인 창은 열 때 상세를 다시 받아, 그사이 대상이 모두 빠졌으면 보낼 수 없다', async () => {
    await resumeDraft();
    tap(button('저장하고 다음'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    tap(button('다음'));
    await settle();
    server.use(
      http.get('*/leader/interview-rounds/30', () =>
        json({
          ...DRAFT, location: '공학관 2201호', requestSequence: 0, deadlinePassed: false, members: [],
          counts: { totalMemberCount: 0, invitedCount: 0, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 2, unrespondedCount: 0 },
          slots: [{ slotId: 1, startTime: '2027-01-05T18:00:00', endTime: '2027-01-05T18:30:00', capacity: 2, selectedCount: 0, assignedCount: 0 }],
        }),
      ),
    );
    tap(button('발송'));
    const dialog = screen.getByRole('dialog', { name: '가능시간 요청 발송' });
    await waitFor(() => expect(dialog).toHaveTextContent('발송 조건이 바뀌어 보낼 수 없습니다.'));
    expect(within(dialog).getByRole('button', { name: '발송하기' })).toBeDisabled();
    tap(button('취소'));
    await waitFor(() => expect(screen.getByRole('group', { name: '발송 조건' })).toHaveFocus());
  });

  it('만든 직후 상세가 늦게 와도, 그때 나온 다음은 이어 두드리던 누름을 받지 않는다', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.get('*/leader/interview-rounds/30', async () => { await gate; }));
    await renderWizard();
    tap(await screen.findByRole('checkbox', { name: '정하늘 선택' }));
    tap(button('다음'));
    fireEvent.change(screen.getByLabelText('라운드 제목'), { target: { value: '1차 면접' } });
    fireEvent.change(screen.getByLabelText('가능시간 제출 마감'), { target: { value: '2027-01-03T18:00' } });
    tap(button('라운드 생성'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    expect(document.querySelector('[data-bottom-bar]')).toBeNull();
    passDoubleTapWindow();
    release();
    fireEvent.click(await screen.findByRole('button', { name: '다음' }));
    expect(currentStep()).toBe('3 슬롯 등록');
    tap(button('다음'));
    expect(currentStep()).toBe('4 검토·발송');
  });

  it('슬롯 생성이 거절되면 까닭을 폼 아래에 적고 3단계에 머문다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/slots', () =>
      HttpResponse.json({ ok: false, message: '이미 등록된 시간대입니다.', data: null }, { status: 409 }),
    ));
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '19:00');
    tap(button('4자리 만들기'));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 등록된 시간대입니다.');
    expect(currentStep()).toBe('3 슬롯 등록');
    // 고른 날과 시각이 그대로라 다시 누를 수 있다.
    expect(screen.getByText('1일 고름')).toBeInTheDocument();
    expect(button('4자리 만들기')).toBeEnabled();
  });

  it('여러 날을 한 번에 만들고, 두 번 두드려도 한 번만 보내며 그 자리에 온 다음은 눌리지 않는다', async () => {
    slots = [];
    memberCount = 40;
    await openSlotStep();
    expect(screen.queryByRole('button', { name: '다음' })).not.toBeInTheDocument();
    fillSlotForm(THREE_DAYS, '17:00', '21:00');
    expect(screen.getByText('자리가 충분합니다').parentElement?.parentElement).toHaveTextContent('3일48자리 · 40명 부름');

    button('48자리 만들기').focus();
    tap(button('48자리 만들기'));
    fireEvent.click(button('48자리 만들기'));
    tap(button('48자리 만들기'));
    fireEvent.click(await screen.findByRole('button', { name: '다음' }));
    expect(currentStep()).toBe('3 슬롯 등록');
    expect(button('다음')).toHaveFocus();
    expect(createdSlots.map((created) => created.length)).toEqual([24]);
    expect(createdSlots[0]?.at(0)).toEqual({ startTime: '2027-01-05T17:00:00', endTime: '2027-01-05T17:30:00', capacity: 2 });
    expect(createdSlots[0]?.at(-1)).toEqual({ startTime: '2027-01-07T20:30:00', endTime: '2027-01-07T21:00:00', capacity: 2 });

    // 고른 날은 비우고 등록된 자리로 센다.
    expect(screen.getByRole('heading', { name: '등록된 슬롯 (24개)' })).toBeInTheDocument();
    expect(screen.queryByText(/일 고름/)).not.toBeInTheDocument();
    expect(screen.getByText('자리가 충분합니다').parentElement?.parentElement).toHaveTextContent('3일48자리 · 40명 부름');
    tap(button('다음'));
    expect(currentStep()).toBe('4 검토·발송');
  });

  it('자리가 모자라면 몇 명이 못 정하는지 알리고, 막지는 않는다 — 4단계에서도 알린다', async () => {
    slots = [];
    memberCount = 40;
    await openSlotStep();
    fillSlotForm(THREE_DAYS, '17:00', '18:00');
    expect(screen.getByText('이대로 보내면 28명은 시간을 정할 수 없습니다. 날이나 시간을 늘려 주세요.')).toBeInTheDocument();
    tap(button('12자리 만들기'));
    await screen.findByRole('button', { name: '다음' });
    tap(button('다음'));
    expect(screen.getByText('이대로 보내면 28명은 시간을 정할 수 없습니다. 날이나 시간을 늘려 주세요.')).toBeInTheDocument();
    expect(button('발송')).toBeEnabled();
  });

  it('이미 있는 시간은 빼고 만든다고 알리고 빼고 보낸다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 5일 (화)'], '18:00', '19:00');
    expect(screen.getByText('이미 있는 시간 1개는 빼고 만듭니다')).toBeInTheDocument();
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(createdSlots).toEqual([[{ startTime: '2027-01-05T18:30:00', endTime: '2027-01-05T19:00:00', capacity: 2 }]]);
  });

  it('빈칸이 있으면 보내지 않고 까닭을 적고, 채우면 까닭이 사라진다', async () => {
    slots = [];
    await openSlotStep();
    tap(button('0자리 만들기'));
    expect(screen.getByRole('alert')).toHaveTextContent('날짜와 시각을 모두 입력해주세요.');
    fillSlotForm(['1월 5일 (화)'], '18:00', '19:00');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(createdSlots).toEqual([]);
  });

  it('한 번에 500개를 넘으면 버튼을 잠그고 까닭을 적는다', async () => {
    await openSlotStep();
    fillSlotForm(THREE_DAYS, '08:00', '22:00');
    fireEvent.change(screen.getByLabelText('한 번에 몇 분'), { target: { value: '5' } });
    // 3일 × 168칸 = 504개. 등록된 18:00~18:30 은 길이가 달라 빠지지 않는다.
    expect(button('1008자리 만들기')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('한 번에 500개까지 만들 수 있습니다. 날이나 시간을 줄여 주세요.');
    fireEvent.change(screen.getByLabelText('끝'), { target: { value: '21:00' } });
    expect(button('936자리 만들기')).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('정확히 500개는 만들 수 있고 501개는 잠근다', async () => {
    slots = [];
    await openSlotStep();
    fireEvent.change(screen.getByLabelText('한 번에 몇 분'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('한 번에 몇 명'), { target: { value: '1' } });
    // 3일 × 167칸 = 501개
    fillSlotForm(THREE_DAYS, '08:00', '21:55');
    expect(button('501자리 만들기')).toBeDisabled();
    // 4일 × 125칸 = 500개
    fillSlotForm(['1월 8일 (금)'], '08:00', '18:25');
    expect(button('500자리 만들기')).toBeEnabled();
    tap(button('500자리 만들기'));
    await waitFor(() => expect(createdSlots.map((created) => created.length)).toEqual([500]));
  });

  it('만든 뒤 목록을 다시 받지 못하면 만들어졌다고 알리고, 같은 날을 다시 만들게 두지 않는다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '19:00');
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST') failDetail();
    });
    tap(button('4자리 만들기'));
    expect(await screen.findByText('면접 시간은 만들었지만 목록을 새로 받지 못했습니다. 화면을 새로고침해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText(/일 고름/)).not.toBeInTheDocument();
    expect(createdSlots).toHaveLength(1);
  });

  it('보내기 전에 목록을 새로 받는 동안에도 잠그고, 받은 목록에 없는 시간만 보낸다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '19:00');
    slots = [...slots, WEDNESDAY_SLOT];
    const releaseDetail = holdDetail();
    tap(button('4자리 만들기'));
    expect(button('4자리 만들기')).toHaveAttribute('aria-disabled', 'true');
    tap(button('4자리 만들기'));
    await settle();
    expect(createdSlots).toEqual([]);
    releaseDetail();
    expect(await screen.findByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(createdSlots).toEqual([[{ startTime: '2027-01-06T18:30:00', endTime: '2027-01-06T19:00:00', capacity: 2 }]]);
  });

  it('보내기 전에 목록을 받지 못하면 보내지 않고, 까닭과 고른 날을 남겨 다시 누를 수 있다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '18:30');
    failDetail();
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('alert')).toHaveTextContent('서버 오류');
    expect(createdSlots).toEqual([]);
    expect(screen.getByText('1일 고름')).toBeInTheDocument();
    expect(button('2자리 만들기')).not.toHaveAttribute('aria-disabled');

    server.resetHandlers();
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(createdSlots).toHaveLength(1);
  });

  it('다른 운영진이 같은 시간을 먼저 만들어 뒀으면 보내지 않고 만든 것으로 친다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '18:30');
    slots = [...slots, WEDNESDAY_SLOT];
    tap(button('2자리 만들기'));
    fireEvent.click(await screen.findByRole('button', { name: '다음' }));
    expect(currentStep()).toBe('3 슬롯 등록');
    expect(screen.getByRole('heading', { name: '등록된 슬롯 (2개)' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/일 고름/)).not.toBeInTheDocument();
    expect(createdSlots).toEqual([]);
  });

  it('만들어졌는데 응답만 잃었으면 목록이 올 때까지 잠근 채 오류를 띄우지 않고, 목록에 있으면 만든 것으로 친다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '18:30');
    let postCount = 0;
    let releaseDetail: () => void = () => {};
    server.use(http.post('*/leader/interview-rounds/30/slots', () => {
      postCount += 1;
      slots = [...slots, WEDNESDAY_SLOT];
      releaseDetail = holdDetail();
      return HttpResponse.error();
    }));
    tap(button('2자리 만들기'));
    await waitFor(() => expect(postCount).toBe(1));
    await settle();
    expect(button('2자리 만들기')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    tap(button('2자리 만들기'));
    await settle();

    releaseDetail();
    expect(await screen.findByRole('heading', { name: '등록된 슬롯 (2개)' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '다음' }));
    expect(currentStep()).toBe('3 슬롯 등록');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/일 고름/)).not.toBeInTheDocument();
    tap(button('다음'));
    expect(currentStep()).toBe('4 검토·발송');
    expect(postCount).toBe(1);
  });

  it('응답을 잃고 목록까지 받지 못했어도, 다시 누르면 목록부터 새로 받아 같은 시간을 또 보내지 않는다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '18:30');
    let postCount = 0;
    server.use(http.post('*/leader/interview-rounds/30/slots', () => {
      postCount += 1;
      slots = [...slots, WEDNESDAY_SLOT];
      failDetail();
      return HttpResponse.error();
    }));
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('alert')).toHaveTextContent('인터넷 연결을 확인해주세요.');
    expect(screen.getByText('1일 고름')).toBeInTheDocument();
    // 목록이 아직 안 오면 다시 눌러도 보내지 않는다.
    tap(button('2자리 만들기'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('서버 오류'));
    expect(postCount).toBe(1);

    server.resetHandlers();
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '등록된 슬롯 (2개)' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(createdSlots).toEqual([]);
  });

  it('정말 만들지 못했으면 까닭과 고른 날을 남기고, 다시 누르면 보낸다', async () => {
    await openSlotStep();
    fillSlotForm(['1월 6일 (수)'], '18:00', '18:30');
    detailRequestCount = 0;
    server.use(http.post('*/leader/interview-rounds/30/slots', () => HttpResponse.error(), { once: true }));
    tap(button('2자리 만들기'));
    expect(await screen.findByRole('alert')).toHaveTextContent('인터넷 연결을 확인해주세요.');
    expect(screen.getByText('1일 고름')).toBeInTheDocument();
    // 보내기 전에 한 번, 실패한 뒤에 한 번만 다시 받는다.
    expect(detailRequestCount).toBe(2);
    tap(button('2자리 만들기'));
    await waitFor(() => expect(createdSlots).toHaveLength(1));
  });

  it('고른 채 자정을 넘긴 날은 고름이 풀리고 자리에도 세지 않는다', async () => {
    slots = [];
    await openSlotStep();
    tap(button('이전 주'));
    fillSlotForm(['12월 29일 (화)', '12월 30일 (수)'], '18:00', '19:00');
    expect(button('8자리 만들기')).toBeEnabled();
    vi.setSystemTime(new Date('2026-12-30T00:01:00+09:00'));
    fireEvent.change(screen.getByLabelText('끝'), { target: { value: '18:30' } });
    expect(button('12월 29일 (화)')).toBeDisabled();
    expect(button('12월 29일 (화)')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('1일 고름')).toBeInTheDocument();
    expect(button('2자리 만들기')).toBeEnabled();
    expect(screen.getByText('자리가 충분합니다').parentElement?.parentElement).toHaveTextContent('1일2자리 · 2명 부름');
  });

  it('자정을 넘긴 뒤 화면이 그대로일 때 바로 눌러도 지난 날은 만들지 않는다', async () => {
    slots = [];
    await openSlotStep();
    tap(button('이전 주'));
    fillSlotForm(['12월 29일 (화)', '12월 30일 (수)'], '18:00', '18:30');
    vi.setSystemTime(new Date('2026-12-30T00:01:00+09:00'));
    tap(button('4자리 만들기'));
    expect(await screen.findByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(createdSlots).toEqual([[{ startTime: '2026-12-30T18:00:00', endTime: '2026-12-30T18:30:00', capacity: 2 }]]);
  });

  it('자정이 지나 고른 날이 모두 빠졌으면, 두 번 두드려도 그 자리에 온 다음은 눌리지 않는다', async () => {
    await openSlotStep();
    tap(button('이전 주'));
    fillSlotForm(['12월 29일 (화)'], '18:00', '18:30');
    vi.setSystemTime(new Date('2026-12-30T00:01:00+09:00'));
    tap(button('2자리 만들기'));
    fireEvent.click(button('다음'));
    expect(currentStep()).toBe('3 슬롯 등록');
    expect(createdSlots).toEqual([]);
    tap(button('다음'));
    expect(currentStep()).toBe('4 검토·발송');
  });

  it('폰을 돌렸다 되돌려도 고른 날과 시각이 남는다', async () => {
    slots = [];
    await openSlotStep();
    fillSlotForm(THREE_DAYS, '17:00', '21:00');
    isDesktop = true;
    act(() => widthListeners.forEach((listener) => listener()));
    expect(screen.getByLabelText('시작 날짜')).toBeInTheDocument();
    isDesktop = false;
    act(() => widthListeners.forEach((listener) => listener()));
    expect(screen.getByText('3일 고름')).toBeInTheDocument();
    expect(button('48자리 만들기')).toBeEnabled();
  });

  it('보낸 뒤에는 단체방 안내문을 보여 주고 복사하며, 현황으로 가는 길을 둔다', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    writeText.mockRejectedValueOnce(new Error('NotAllowedError'));
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    await openSlotStep();
    tap(button('다음'));
    tap(button('발송'));
    tap(button('발송하기'));
    expect(await screen.findByRole('heading', { name: '2명에게 보냈습니다' })).toBeInTheDocument();
    const notice = '[코드브루] 1차 면접에서 되는 시간을 골라 주세요.\n마감 1월 3일 (일) 18:00\n두잉에 로그인해 마이페이지 > 지원현황에서 고를 수 있습니다.';
    await waitFor(() => expect(screen.getByText(/되는 시간을 골라 주세요/).textContent).toBe(notice));
    expect(screen.getByText('이름은 넣지 않습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '현황 보기' })).toHaveAttribute('href', '/manage/clubs/1/recruitments/10/interview/rounds/30');

    tap(button('안내문 복사'));
    expect(await screen.findByRole('alert')).toHaveTextContent('복사하지 못했습니다. 글을 길게 눌러 직접 복사해 주세요.');
    tap(button('안내문 복사'));
    expect(await screen.findByRole('button', { name: '복사됨' })).toBeInTheDocument();
    expect(writeText).toHaveBeenLastCalledWith(notice);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('작성 중인 라운드 창이 막 떴을 때의 누름은 폐기로 받지 않는다', async () => {
    rounds = [DRAFT];
    await renderWizard();
    fireEvent.click(await screen.findByRole('button', { name: '폐기하고 새로 만들기' }));
    await settle();
    expect(requests).toEqual([]);
    tap(button('폐기하고 새로 만들기'));
    await waitFor(() => expect(requests.map((request) => request.path)).toEqual(['POST /leader/interview-rounds/30/cancel']));
  });

  it('폰을 돌려 데스크탑 폭이 돼도 2단계에 적던 값이 남는다', async () => {
    await resumeDraft();
    fireEvent.change(screen.getByLabelText('장소'), { target: { value: '학생회관 3층' } });
    isDesktop = true;
    act(() => widthListeners.forEach((listener) => listener()));
    expect(screen.queryByText('2 / 4')).not.toBeInTheDocument();
    expect(screen.getByLabelText('장소')).toHaveValue('학생회관 3층');
  });
});

describe('새 라운드 마법사 — 확정 직후 화면에서 이어 만들기', () => {
  const isChecked = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `${name} 선택` }).checked;
  const createRound = async () => {
    tap(button('다음'));
    fireEvent.change(screen.getByLabelText('라운드 제목'), { target: { value: '2차 면접' } });
    fireEvent.change(screen.getByLabelText('가능시간 제출 마감'), { target: { value: '2027-01-03T18:00' } });
    tap(button('라운드 생성'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
  };
  const createdApplicationIds = () =>
    requests.filter((request) => request.path === 'POST /leader/recruitments/10/interview-rounds').map((request) => request.body);

  it('주소로 받은 사람을 미리 고르되, 후보에 없는 사람은 빼고 만든다', async () => {
    await renderWizard({ applicationIds: '1,3,99' });
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect([isChecked('이준호'), isChecked('정하늘'), isChecked('박지민')]).toEqual([true, false, true]);
    expect(screen.getByText('2명 선택')).toBeInTheDocument();
    await createRound();
    expect(createdApplicationIds()).toEqual([expect.objectContaining({ applicationIds: [1, 3] })]);
  });

  it('같은 이름이 여러 번 온 주소도 모두 읽는다', async () => {
    await renderWizard({ applicationIds: ['1', '3'] });
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect([isChecked('이준호'), isChecked('정하늘'), isChecked('박지민')]).toEqual([true, false, true]);
  });

  it.each([
    ['미리 고를 사람이 있으면 후보를 다시 받을 때까지 옛 목록을 보이지 않는다', '1,3', false],
    ['미리 고를 사람이 없으면 받아 둔 목록을 바로 보인다', undefined, true],
    ['쓸 수 없는 번호뿐이면 없는 것과 같다', ',0,-3,1.5,abc', true],
  ])('%s', async (_case, applicationIds, showsCachedCandidates) => {
    const queryClient = new QueryClient();
    // 확정하기 전에 받아 둔 목록 — 라운드에 있던 이준호·박지민이 아직 없다.
    queryClient.setQueryData(interviewRoundKeys.candidates(10, true), CANDIDATES.slice(1, 2));
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(http.get('*/leader/recruitments/10/interview-round-candidates', async () => { await gate; return json(CANDIDATES); }));
    await renderWizard({ applicationIds }, queryClient);
    await waitFor(() => expect(currentStep()).toMatch(/^1/));
    expect(screen.queryByRole('checkbox', { name: '정하늘 선택' }) !== null).toBe(showsCachedCandidates);
    release();
    await screen.findByRole('checkbox', { name: '박지민 선택' });
    expect([isChecked('이준호'), isChecked('박지민')]).toEqual([!showsCachedCandidates, !showsCachedCandidates]);
  });

  it('미리 고른 사람을 빼고 더할 수 있고, 미결정을 숨겨도 남는다', async () => {
    await renderWizard({ applicationIds: '1,3' });
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    tap(screen.getByRole('checkbox', { name: '미결정 포함' }));
    expect(await screen.findByRole('button', { name: '이준호 선택 해제' })).toBeInTheDocument();
    expect(isChecked('박지민')).toBe(true);
    tap(screen.getByRole('checkbox', { name: '박지민 선택' }));
    tap(screen.getByRole('checkbox', { name: '정하늘 선택' }));
    await createRound();
    expect(createdApplicationIds()).toEqual([expect.objectContaining({ applicationIds: [1, 2] })]);
  });

  it.each([
    ['없음', undefined], ['빈 값', ''], ['숫자가 아님', 'abc,,-3'], ['모두 후보에 없음', '98,99'],
  ])('주소가 %s 이면 아무도 고르지 않는다', async (_case, applicationIds) => {
    await renderWizard({ applicationIds });
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect(screen.getByText('후보를 선택하세요')).toBeInTheDocument();
    expect(button('다음')).toBeDisabled();
  });

  it('작성 중이던 라운드를 폐기하면 미리 고르기가 남고, 그 라운드에 있던 사람도 돌아오면 고른다', async () => {
    rounds = [DRAFT];
    let isDraftDiscarded = false;
    server.use(
      http.get('*/leader/recruitments/10/interview-round-candidates', () => json(isDraftDiscarded ? CANDIDATES : CANDIDATES.slice(0, 2))),
      http.post('*/leader/interview-rounds/30/cancel', () => {
        isDraftDiscarded = true;
        rounds = [];
        return json(null);
      }),
    );
    await renderWizard({ applicationIds: '2,3' });
    await screen.findByRole('dialog', { name: '작성 중인 라운드가 있습니다' });
    tap(button('폐기하고 새로 만들기'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await screen.findByRole('checkbox', { name: '박지민 선택' });
    expect([isChecked('이준호'), isChecked('정하늘'), isChecked('박지민')]).toEqual([false, true, true]);
    await createRound();
    expect(createdApplicationIds()).toEqual([expect.objectContaining({ applicationIds: [2, 3] })]);
  });

  it('작성 중이던 라운드를 이어 쓰면 미리 고르기는 쓰지 않는다', async () => {
    rounds = [DRAFT];
    await renderWizard({ applicationIds: '2,3' });
    await screen.findByRole('dialog', { name: '작성 중인 라운드가 있습니다' });
    tap(button('이어하기'));
    await waitFor(() => expect(screen.getByLabelText('라운드 제목')).toHaveValue('1차 면접'));
    tap(button('저장하고 다음'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    expect(requests).toEqual([]);
  });
});
