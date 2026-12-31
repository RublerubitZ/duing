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

/** 확정된 라운드의 모바일(768px 미만) 화면 — 면접 당일 일정표와 확정 직후. 단계 공통 규칙은 round-dashboard-mobile.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const member = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}): InterviewRoundDetailMember => ({
  // 멤버 id 와 지원 id 를 갈라 둔다 — 링크는 지원 id 를 쓴다.
  memberId, applicationId: memberId + 100, userName, studentId: `2026${memberId}`, status: 'ASSIGNED', unresponded: false,
  alternativeAvailabilityText: null, selectedSlotCount: 1, assignedSlotId: null, applicationResult: null, ...overrides,
});
const excluded = (memberId: number, userName: string, overrides: Partial<InterviewRoundDetailMember> = {}) =>
  member(memberId, userName, { status: 'EXCLUDED', ...overrides });
const slot = (slotId: number, startTime: string, endTime: string): InterviewRoundDetailSlot => ({
  slotId, startTime: `${startTime}:00`, endTime: `${endTime}:00`, capacity: 2, selectedCount: 0, assignedCount: 0,
});
const SLOTS = [
  slot(1, '2027-01-05T17:00', '2027-01-05T17:30'), slot(2, '2027-01-05T17:30', '2027-01-05T18:00'),
  slot(3, '2027-01-06T17:00', '2027-01-06T17:30'), slot(4, '2027-01-07T17:00', '2027-01-07T17:30'),
];
const ASSIGNED = [
  member(1, '최소율', { assignedSlotId: 2 }), member(2, '김서연', { assignedSlotId: 1 }), member(3, '박가온', { assignedSlotId: 1 }),
  // 1월 6일 시간에는 아무도 없다.
  member(4, '한유나', { assignedSlotId: 4 }),
];
const MEMBERS = [...ASSIGNED, excluded(5, '빠진이'), excluded(6, '박불합', { applicationResult: 'REJECTED', assignedSlotId: 3 })];

let round: InterviewRoundDetail;
let isDesktop = false;
const widthListeners = new Set<() => void>();
let requests: string[] = [];
const writeText = vi.fn((_text: string) => Promise.resolve());
const recorded = (respond: () => unknown = () => null) => ({ request }: { request: Request }) => {
  const { pathname, search } = new URL(request.url);
  requests.push(`${request.method} ${pathname.replace('/api/v1/leader/interview-rounds/30', '')}${search}`);
  const response = respond();
  return response instanceof Response ? response : json(response);
};
const server = setupServer(
  http.get('*/leader/interview-rounds/30', () => json(round)),
  http.get('*/leader/clubs/me/managed', () => json([{ clubId: 1, clubName: '코드브루', myRole: 'LEADER' }])),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-04T12:00:00+09:00') });
  isDesktop = false;
  requests = [];
  writeText.mockClear();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  widthListeners.clear();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
/** 실제 탭처럼 누른 버튼이 포커스를 갖게 하고 누른다. */
const tap = (element: HTMLElement) => {
  passDoubleTapWindow();
  element.focus();
  fireEvent.click(element);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const topCard = () => screen.getByRole('group', { name: '확정 1차 면접' });
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent);
const barButtons = () => texts(within(screen.getByRole('region', { name: '라운드 작업' })).getAllByRole('button')).filter(Boolean);
const dateButtons = () => within(screen.getByRole('group', { name: '면접 날짜' })).getAllByRole('button');
const pressedDate = () => dateButtons().find((date) => date.getAttribute('aria-pressed') === 'true')?.textContent;
/** 시간표의 줄 — 시각과 그 시각의 사람들. */
const timetableRows = () => texts(screen.queryAllByRole('listitem')).filter((text) => /^\d\d:\d\d/.test(text ?? ''));

const roundOf = (status: InterviewRoundStatus, overrides: Partial<InterviewRoundDetail>): InterviewRoundDetail => ({
  roundId: 30, title: '1차 면접', status, availabilityDeadline: '2027-01-03T18:00:00', location: '공학관 2201호', requestSequence: 1, deadlinePassed: true,
  counts: { totalMemberCount: 4, invitedCount: 0, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 4, excludedCount: 2, unrespondedCount: 0 },
  members: MEMBERS, slots: SLOTS, ...overrides,
});
async function renderRound(overrides: Partial<InterviewRoundDetail> = {}, status: InterviewRoundStatus = 'SCHEDULED') {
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
  await screen.findByRole('group', { name: /1차 면접$/ });
  passDoubleTapWindow();
  return queryClient;
}
/** 폭을 바꾼다. */
const resizeTo = (width: 'desktop' | 'mobile') => {
  isDesktop = width === 'desktop';
  act(() => widthListeners.forEach((listener) => listener()));
};

describe('면접 당일 모바일 — 다음 면접', () => {
  it.each([
    ['시작 전', '2027-01-04T12:00:00+09:00', '다음 면접1월 5일 화요일 17:00', '5일 (화) 3'],
    ['진행 중', '2027-01-05T17:20:00+09:00', '다음 면접1월 5일 화요일 17:00', '5일 (화) 3'],
    ['끝난 시각에는 이어지는 면접', '2027-01-05T17:30:00+09:00', '다음 면접1월 5일 화요일 17:30', '5일 (화) 3'],
    ['아무도 없는 시간은 건너뜀', '2027-01-05T19:00:00+09:00', '다음 면접1월 7일 목요일 17:00', '7일 (목) 1'],
    ['모두 끝나면 마지막 날', '2027-01-08T09:00:00+09:00', '면접이 모두 끝났습니다', '7일 (목) 1'],
  ])('%s', async (_when, now, headline, date) => {
    vi.setSystemTime(new Date(now));
    await renderRound();
    expect(topCard()).toHaveTextContent(new RegExp(`${headline}공학관 2201호 · 4명 확정$`));
    expect(pressedDate()).toBe(date);
  });

  describe('화면을 켜 둔 채 시간이 지나면', () => {
    const clocks = vi.fn<(callback: () => void, timer: unknown) => void>();
    beforeEach(() => {
      clocks.mockClear();
      const setRealInterval = globalThis.setInterval;
      // 1분을 기다리지 않는다 — 1분마다 도는 것만 받아 두고 직접 부른다.
      vi.stubGlobal('setInterval', (callback: () => void, delay?: number) => {
        const timer = setRealInterval(callback, delay);
        if (delay === 60_000) clocks(callback, timer);
        return timer;
      });
    });
    const passTo = (time: string, wake: () => void) => {
      vi.setSystemTime(new Date(`${time}:00+09:00`));
      act(wake);
    };
    const minutePasses = () => clocks.mock.calls.forEach(([callback]) => callback());
    const returnToTab = () => { document.dispatchEvent(new Event('visibilitychange')); };

    it.each([['1분마다', minutePasses], ['탭으로 돌아올 때', returnToTab]])('%s 다음 면접과 처음 고른 날이 따라간다', async (_when, wake) => {
      await renderRound();
      expect(pressedDate()).toBe('5일 (화) 3');
      passTo('2027-01-05T17:30', wake);
      expect(topCard()).toHaveTextContent('1월 5일 화요일 17:30');
      passTo('2027-01-05T18:00', wake);
      expect(topCard()).toHaveTextContent('1월 7일 목요일 17:00');
      expect(pressedDate()).toBe('7일 (목) 1');
      expect(timetableRows()).toEqual(['17:00한유나 20264']);
    });

    it('직접 고른 날은 바뀌지 않는다', async () => {
      await renderRound();
      tap(button('5일 (화) 3'));
      passTo('2027-01-06T09:00', minutePasses);
      expect(topCard()).toHaveTextContent('1월 7일 목요일 17:00');
      expect(pressedDate()).toBe('5일 (화) 3');
    });

    it('데스크탑 폭과 다른 단계에서는 시계를 돌리지 않고, 폭을 넓히면 멈춘다', async () => {
      const stopTimer = vi.spyOn(globalThis, 'clearInterval');
      await renderRound({}, 'ASSIGNING');
      cleanup();
      isDesktop = true;
      await renderRound();
      expect(clocks).not.toHaveBeenCalled();
      resizeTo('mobile');
      expect(clocks).toHaveBeenCalledTimes(1);
      resizeTo('desktop');
      expect(stopTimer).toHaveBeenCalledWith(clocks.mock.calls[0]?.[1]);
      stopTimer.mockRestore();
    });
  });

  it('불합격 처리된 사람은 다음 면접과 확정 수에서 빼고, 일정표에는 배지와 함께 남긴다', async () => {
    await renderRound({
      members: [member(1, '박불합', { assignedSlotId: 1, applicationResult: 'REJECTED' }), member(2, '김서연', { assignedSlotId: 2 })],
    });
    expect(topCard()).toHaveTextContent(/1월 5일 화요일 17:30공학관 2201호 · 1명 확정$/);
    expect(timetableRows()).toEqual(['17:00박불합 20261불합격', '17:30김서연 20262']);
  });

  it('장소가 없으면 장소 미정이라 적는다', async () => {
    await renderRound({ location: null });
    expect(within(topCard()).getByText('장소 미정 · 4명 확정')).toBeInTheDocument();
  });

  it('모두 빠져 아무도 없으면 그렇다고 적고, 복사할 것이 없어 잠근다', async () => {
    await renderRound({ members: [excluded(1, '탈퇴한이', { assignedSlotId: 1 })] });
    expect(topCard()).toHaveTextContent('시간이 정해진 사람이 없습니다');
    expect(topCard()).not.toHaveTextContent('끝났습니다');
    expect(button('명단 복사')).toBeDisabled();
    tap(button('라운드 관리'));
    expect(button(/^안내문 복사/)).toBeDisabled();
    expect(button(/^면접 시간 추가/)).toBeEnabled();
  });
});

describe('면접 당일 모바일 — 날짜별 명단', () => {
  it('고른 날의 사람을 시간순으로 보이고, 빈 시간과 안내 띠는 없다', async () => {
    await renderRound();
    expect(texts(dateButtons())).toEqual(['5일 (화) 3', '7일 (목) 1']);
    expect(timetableRows()).toEqual(['17:00김서연 20262박가온 20263', '17:30최소율 20261']);
    expect(screen.getByRole('link', { name: '김서연 20262' })).toHaveAttribute('href', '/manage/clubs/1/recruitments/10/applicants/102');
    expect(screen.queryByText(/일정 변경 가능/)).not.toBeInTheDocument();
    tap(button('7일 (목) 1'));
    expect(timetableRows()).toEqual(['17:00한유나 20264']);
  });

  it('하루뿐이면 날짜 알약이 없다', async () => {
    await renderRound({ members: ASSIGNED.slice(0, 3) });
    expect(screen.queryByRole('group', { name: '면접 날짜' })).not.toBeInTheDocument();
    expect(timetableRows()).toHaveLength(2);
  });

  it('줄의 ⋯ 는 일정 변경이고, 다른 날로 옮기면 두 날의 명단이 따라 바뀐다', async () => {
    server.use(http.put('*/leader/interview-rounds/30/members/1/schedule', recorded(() => {
      round = roundOf('SCHEDULED', { members: [member(1, '최소율', { assignedSlotId: 4 }), ...MEMBERS.slice(1)] });
      return null;
    })));
    await renderRound();
    tap(button('최소율 20261 관리'));
    tap(button(/^일정 변경/));
    tap(screen.getByRole('radio', { name: /^1월 7일 17:00/ }));
    tap(button('배정'));
    await waitFor(() => expect(texts(dateButtons())).toEqual(['5일 (화) 2', '7일 (목) 2']));
    expect(timetableRows()).toEqual(['17:00김서연 20262박가온 20263']);
    // 그날의 줄이 사라졌으니 맨 위 카드가 받는다.
    await waitFor(() => expect(topCard()).toHaveFocus());
  });

  it('빠진 사람은 접어 두고 배지로 까닭을 가르며, 그 아래 슬롯을 그대로 관리한다', async () => {
    await renderRound();
    const fold = button('빠진 사람 2명');
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    tap(fold);
    expect(screen.getByRole('group', { name: /^빠진이/ })).toHaveTextContent('제외됨');
    expect(screen.getByRole('group', { name: /^박불합/ })).toHaveTextContent('불합격');
    const slotsTitle = screen.getByRole('heading', { name: '면접 슬롯' });
    expect(fold.compareDocumentPosition(slotsTitle)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(button('시간 추가')).toBeInTheDocument();
    tap(button('1월 6일 17:00 ~ 17:30 관리'));
    expect(screen.getByLabelText('정원 (명)')).toBeInTheDocument();
    expect(button(/^슬롯 삭제/)).toBeInTheDocument();
  });
});

describe('면접 당일 모바일 — 복사와 관리', () => {
  it('명단 복사는 고른 날의 명단을 미리 보여 주고 그대로 복사한다', async () => {
    await renderRound();
    expect(barButtons()).toEqual(['명단 복사']);
    tap(button('7일 (목) 1'));
    tap(button('명단 복사'));
    const sheet = screen.getByRole('dialog', { name: '명단 복사' });
    expect(sheet).toHaveAccessibleDescription('이름과 시간만 넣습니다. 학번과 연락처는 넣지 않습니다.');
    expect(await within(sheet).findByText(/^\[코드브루/)).toBeInTheDocument();
    tap(button('복사하기'));
    await screen.findByRole('button', { name: '복사됨' });
    expect(writeText).toHaveBeenCalledWith('[코드브루 1차 면접]\n1월 7일 (목) 공학관 2201호\n17:00 한유나');
  });

  it('그날 온 사람이 모두 불합격이면 복사할 글 대신 까닭을 적는다', async () => {
    await renderRound({ members: [member(1, '박불합', { assignedSlotId: 1, applicationResult: 'REJECTED' })] });
    expect(topCard()).toHaveTextContent('면접이 모두 끝났습니다');
    tap(button('명단 복사'));
    expect(screen.getByRole('dialog', { name: '명단 복사' })).toHaveAccessibleDescription(
      '이날 명단에 넣을 사람이 없습니다. 불합격한 사람은 넣지 않습니다.',
    );
    expect(screen.queryByRole('button', { name: '복사하기' })).not.toBeInTheDocument();
    tap(button('창 닫기'));
    await waitFor(() => expect(button('명단 복사')).toHaveFocus());
  });

  it('안내문 복사는 ⋯ 에서 열고, 닫으면 시트까지 닫혀 ⋯ 로 돌아온다', async () => {
    await renderRound();
    tap(button('라운드 관리'));
    const sheet = within(screen.getByRole('dialog', { name: '1차 면접 관리' }));
    expect(texts(sheet.getAllByRole('button')).filter(Boolean).map((text) => text?.slice(0, 6))).toEqual(['안내문 복사', '면접 시간 ']);
    tap(button(/^안내문 복사/));
    const notice = screen.getByRole('dialog', { name: '안내문 복사' });
    expect(notice).toHaveAccessibleDescription('이름은 넣지 않습니다.');
    expect((await within(notice).findByText(/^\[코드브루\] /)).textContent).toBe(
      '[코드브루] 1차 면접 일정이 정해졌습니다.\n1월 5일 (화) ~ 1월 7일 (목) · 공학관 2201호\n두잉에 로그인해 마이페이지 > 지원현황에서 내 시간을 확인해 주세요.',
    );
    tap(within(notice).getByRole('button', { name: '창 닫기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(button('라운드 관리')).toHaveFocus());
  });

  it('면접 시간 추가는 그만두면 시트로 돌아오고, 만들면 함께 닫히며 만들었다고 알린다', async () => {
    server.use(http.post('*/leader/interview-rounds/30/slots', recorded(() => {
      round = roundOf('SCHEDULED', { slots: [...SLOTS, slot(9, '2027-01-08T18:00', '2027-01-08T18:30')] });
      return { createdSlotIds: [9], reinvitedMemberCount: 0 };
    })));
    await renderRound();
    tap(button('라운드 관리'));
    tap(button(/^면접 시간 추가/));
    tap(within(screen.getByRole('dialog', { name: '시간 추가' })).getByRole('button', { name: '창 닫기' }));
    expect(screen.getByRole('dialog', { name: '1차 면접 관리' })).toBeInTheDocument();
    tap(button(/^면접 시간 추가/));
    const form = within(screen.getByRole('dialog', { name: '시간 추가' }));
    fireEvent.change(form.getByLabelText('시작 날짜'), { target: { value: '2027-01-08' } });
    fireEvent.change(form.getByLabelText('시작 시각'), { target: { value: '18:00' } });
    fireEvent.change(form.getByLabelText('종료 시각'), { target: { value: '18:30' } });
    tap(form.getByRole('button', { name: '슬롯 생성' }));
    expect(await screen.findByText('면접 시간을 추가했습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('1월 8일 18:00 ~ 18:30')).toBeInTheDocument();
    await waitFor(() => expect(button('라운드 관리')).toHaveFocus());
    expect(requests).toEqual(['POST /slots']);
  });
});

describe('면접 당일 모바일 — 확정 직후', () => {
  const REMAINING = [
    member(11, '강도윤', { status: 'NO_AVAILABLE_SLOT' }), member(12, '장유나', { status: 'INVITED' }),
    member(13, '이민준', { status: 'INVITED' }), member(14, '윤서연', { status: 'RESPONDED' }), member(15, '최도현', { status: 'RESPONDED' }),
  ];
  const responded = (members: InterviewRoundDetailMember[]) => members.map((each) => ({ ...each, status: 'RESPONDED' as const }));
  /** 배정 검토에서 확정까지 — 서버는 남은 사람이 있으면 한 번 거절하고, 이어진 확정에서 그들을 뺀다. */
  const confirmRound = async (remaining: InterviewRoundDetailMember[], assignedMemberCount = 4, beforeConfirm: () => void = () => {}) => {
    answerConfirm(remaining, assignedMemberCount);
    const queryClient = await renderRound({ members: [...responded(ASSIGNED), ...remaining] }, 'ASSIGNING');
    beforeConfirm();
    tap(button('확정'));
    tap(button('4명에게 알리기'));
    await screen.findByRole('button', { name: '면접 일정표 보기' });
    return queryClient;
  };
  const answerConfirm = (remaining: InterviewRoundDetailMember[], assignedMemberCount = 4) =>
    server.use(http.post('*/leader/interview-rounds/30/confirm', ({ request }) => recorded(() => {
      if (remaining.length > 0 && new URL(request.url).searchParams.get('force') === 'false') {
        return HttpResponse.json({
          ok: false, message: '미처리 지원자가 있습니다',
          data: {
            code: 'INTERVIEW_ROUND_HAS_UNRESOLVED_MEMBERS',
            unresponded: remaining.filter((each) => each.status !== 'RESPONDED')
              .map(({ applicationId, userName, status }) => ({ applicationId, applicantName: userName, memberStatus: status })),
            respondedUnassigned: remaining.filter((each) => each.status === 'RESPONDED')
              .map(({ applicationId, userName }) => ({ applicationId, applicantName: userName, selectedSlotIds: [] })),
          },
        }, { status: 409 });
      }
      round = roundOf('SCHEDULED', { members: [...ASSIGNED, ...remaining.map((each) => ({ ...each, status: 'EXCLUDED' as const }))] });
      return { assignedMemberCount, excludedMemberCount: remaining.length };
    })({ request })));

  it('서버가 알린 수를 적고, 못 정한 사람은 세 명까지 이름을 적어 새 라운드로 잇는다', async () => {
    await confirmRound(REMAINING, 3);
    expect(topCard()).toHaveTextContent(/^1차 면접 확정3명에게 알렸습니다1월 5일 \(화\) ~ 1월 7일 \(목\) · 공학관 2201호$/);
    // 같은 말의 토스트는 띄우지 않는다 — 알린 수가 적힌 제목이 포커스를 받아 읽힌다.
    await waitFor(() => expect(screen.getByRole('heading', { name: '3명에게 알렸습니다' })).toHaveFocus());
    expect(screen.queryByText(/확정 완료/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '시간을 못 정한 5명' })).toBeInTheDocument();
    expect(screen.getByText('강도윤, 장유나, 이민준 외 2명이 대기열로 돌아갔습니다. 이 사람들에게는 알림이 가지 않았습니다.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '이 5명으로 새 라운드 만들기' })).toHaveAttribute(
      'href', '/manage/clubs/1/recruitments/10/interview/rounds/new?applicationIds=111,112,113,114,115',
    );
    expect(barButtons()).toEqual(['면접 일정표 보기']);
    expect(screen.queryByRole('heading', { name: '면접 슬롯' })).not.toBeInTheDocument();
    expect(timetableRows()).toEqual([]);
  });

  it('못 정한 사람이 셋 이하면 이름만, 없으면 그 칸을 두지 않는다', async () => {
    await confirmRound(REMAINING.slice(0, 1));
    expect(screen.getByText('강도윤 님이 대기열로 돌아갔습니다. 이 사람에게는 알림이 가지 않았습니다.')).toBeInTheDocument();
    cleanup();
    await confirmRound([]);
    expect(topCard()).toHaveTextContent('4명에게 알렸습니다');
    expect(screen.queryByText(/시간을 못 정한/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /새 라운드 만들기/ })).not.toBeInTheDocument();
  });

  it('거절된 뒤 확정되기까지 자리를 얻은 사람은 못 정한 사람에 넣지 않는다', async () => {
    const queryClient = await confirmRound(REMAINING.slice(0, 2));
    round = { ...round, members: [...ASSIGNED, excluded(11, '강도윤'), member(12, '장유나', { assignedSlotId: 3 })] };
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByText(/^강도윤 님이 대기열로/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '이 1명으로 새 라운드 만들기' })).toHaveAttribute('href', expect.stringMatching(/applicationIds=111$/));
    round = { ...round, members: ASSIGNED };
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(screen.queryByText(/시간을 못 정한/)).not.toBeInTheDocument());
    expect(button('면접 일정표 보기')).toBeInTheDocument();
  });

  it('확정은 됐는데 상세를 다시 받지 못하면 카드가 뜨지 않으니 토스트로 알린다', async () => {
    answerConfirm([]);
    await renderRound({ members: responded(ASSIGNED) }, 'ASSIGNING');
    server.use(http.get('*/leader/interview-rounds/30', () => new HttpResponse(null, { status: 500 })));
    tap(button('확정'));
    tap(button('4명에게 알리기'));
    expect(await screen.findByText('확정 완료 — 4명 알림')).toBeInTheDocument();
  });

  it('데스크탑 폭에서 확정했으면 지금처럼 띠로 알리고, 폭을 줄여도 일정표를 보인다', async () => {
    isDesktop = true;
    answerConfirm(REMAINING);
    await renderRound({ members: [...responded(ASSIGNED), ...REMAINING] }, 'ASSIGNING');
    tap(button('확정'));
    tap(button('확정하기'));
    tap(await screen.findByRole('button', { name: '강제 확정 (미처리 5명 제외)' }));
    expect(await screen.findByText('확정 완료 — 4명 알림')).toBeInTheDocument();
    await screen.findByRole('group', { name: '확정 1차 면접' });
    resizeTo('mobile');
    expect(topCard()).toHaveTextContent('다음 면접');
    expect(barButtons()).toEqual(['명단 복사']);
  });

  it('안내문은 여기서 바로 열고, 닫으면 누른 버튼으로 돌아온다', async () => {
    await confirmRound([]);
    tap(button('안내문 복사'));
    expect(await within(screen.getByRole('dialog', { name: '안내문 복사' })).findByText(/^\[코드브루\] 1차 면접 일정이/)).toBeInTheDocument();
    tap(button('창 닫기'));
    await waitFor(() => expect(button('안내문 복사')).toHaveFocus());
  });

  it('일정표를 열면 맨 위 카드로 가고, 두 번 두드려도 그 자리에 온 명단 복사는 열리지 않는다', async () => {
    await confirmRound(REMAINING);
    tap(button('면접 일정표 보기'));
    fireEvent.click(button('명단 복사'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(topCard()).toHaveTextContent('다음 면접');
    expect(timetableRows()).toHaveLength(2);
    expect(button('빠진 사람 5명')).toBeInTheDocument();
    await waitFor(() => expect(topCard()).toHaveFocus());
  });

  it('배정 검토에서 다른 날을 보다 확정해도 일정표는 다음 면접 날부터 연다', async () => {
    await confirmRound([], 4, () => tap(button('7일 (목) 1')));
    tap(button('면접 일정표 보기'));
    expect(pressedDate()).toBe('5일 (화) 3');
  });

  it('다시 들어오면 일정표가 보이고, 데스크탑 폭에서는 지금 화면 그대로다', async () => {
    await confirmRound(REMAINING);
    resizeTo('desktop');
    expect(screen.queryByText(/알렸습니다/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '면접 대상 지원자' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '라운드 작업' })).not.toBeInTheDocument();
    cleanup();
    isDesktop = false;
    await renderRound({ members: round.members });
    expect(topCard()).toHaveTextContent('다음 면접');
    expect(barButtons()).toEqual(['명단 복사']);
  });
});
