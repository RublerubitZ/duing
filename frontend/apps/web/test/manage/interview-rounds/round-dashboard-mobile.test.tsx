import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { InterviewRoundStatus } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { RoundDashboard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_components/RoundDashboard';

/** 라운드 상세의 모바일(768px 미만) 모양 — 요약 카드·⋯ 시트·아래 고정 바. 데스크탑과 창 안의 규칙은 round-dashboard.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const fail = (message: string, httpStatus = 409) => HttpResponse.json({ ok: false, message, data: null }, { status: httpStatus });

const member = (memberId: number, userName: string, status: string, overrides: object = {}) => ({
  memberId, applicationId: memberId, userName, studentId: `2026910${memberId}`, status, unresponded: false,
  alternativeAvailabilityText: null, selectedSlotCount: 0, assignedSlotId: null, applicationResult: null, ...overrides,
});
const slot = (slotId: number, hour: number, overrides: object = {}) => ({
  slotId, startTime: `2027-01-05T${hour}:00:00`, endTime: `2027-01-05T${hour}:30:00`,
  capacity: 2, selectedCount: 1, assignedCount: 0, ...overrides,
});
const MEMBERS = [
  member(1, '정하늘', 'ASSIGNED', { selectedSlotCount: 3, assignedSlotId: 1 }),
  member(2, '이준호', 'RESPONDED', { selectedSlotCount: 1 }),
  member(3, '김서연', 'INVITED', { unresponded: true }),
  member(4, '오지훈', 'NO_AVAILABLE_SLOT', { alternativeAvailabilityText: '평일 저녁 7시 이후만 가능합니다.' }),
];

const COUNTS = { totalMemberCount: 4, invitedCount: 1, respondedCount: 1, noAvailableSlotCount: 1, assignedCount: 1, excludedCount: 0, unrespondedCount: 0 };
let round: {
  status: InterviewRoundStatus; members: ReturnType<typeof member>[]; slots: ReturnType<typeof slot>[]; counts: typeof COUNTS; [key: string]: unknown;
};
let requests: { path: string; body: unknown }[] = [];
let failure: string | null = null;
let onSuccess: () => void = () => {};
let isDesktop = false;
const widthListeners = new Set<() => void>();

const recorded = (result: unknown = null) => async ({ request }: { request: Request }) => {
  const text = await request.text();
  requests.push({ path: `${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`, body: text ? JSON.parse(text) : null });
  if (failure) return fail(failure);
  onSuccess();
  return json(result);
};
const server = setupServer(
  http.get('*/leader/interview-rounds/30', () => json(round)),
  http.post('*/leader/interview-rounds/30/remind', recorded({ notifiedMemberCount: 1 })),
  http.post('*/leader/interview-rounds/30/cancel', recorded()),
  http.post('*/leader/interview-rounds/30/auto-assign', recorded({ assignedMemberCount: 1, unassignedMemberCount: 0 })),
  http.post('*/leader/interview-rounds/30/slots', recorded({ createdSlotCount: 1, reinvitedMemberCount: 1 })),
  http.post('*/leader/interview-rounds/30/members/:memberId/exclude', recorded()),
  http.put('*/leader/interview-rounds/30/members/:memberId/schedule', recorded()),
  http.patch('*/leader/interview-rounds/30', recorded()),
  http.patch('*/leader/interview-slots/:slotId', recorded()),
  http.delete('*/leader/interview-slots/:slotId', recorded()),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  requests = [];
  failure = null;
  onSuccess = () => {};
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  widthListeners.clear();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

// 서버는 확정할 때 비로소 배정된 사람을 ASSIGNED 로 바꾸고 센다 — 배정 검토 중에는 일정만 잡힌 응답자다.
const ASSIGNING_ROUND = {
  counts: { ...COUNTS, respondedCount: 2, assignedCount: 0 },
  members: MEMBERS.map((each) => (each.status === 'ASSIGNED' ? { ...each, status: 'RESPONDED' } : each)),
};

async function renderRound(status: InterviewRoundStatus, overrides: object = {}) {
  round = {
    roundId: 30, title: '1차 면접', status, availabilityDeadline: '2027-01-03T18:00:00', location: '공학관 2201호',
    requestSequence: 1, deadlinePassed: false,
    counts: COUNTS,
    members: MEMBERS, slots: [slot(1, 18, { assignedCount: 1 }), slot(2, 19)],
    ...(status === 'ASSIGNING' && ASSIGNING_ROUND), ...overrides,
  };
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
/** 실제 탭처럼 누른 버튼이 포커스를 갖게 하고 누른다. 두 번 두드리기로 보는 시간은 지난 것으로 둔다. */
const tap = (element: HTMLElement) => {
  passDoubleTapWindow();
  element.focus();
  fireEvent.click(element);
};
const widenToDesktop = () => {
  isDesktop = true;
  act(() => widthListeners.forEach((listener) => listener()));
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const sheetItems = () =>
  within(screen.getByRole('dialog')).getAllByRole('button').map((item) => item.textContent).filter(Boolean);
const bar = () => screen.queryByRole('region', { name: '라운드 작업' });
const actionPaths = () => requests.map((request) => request.path);

describe('라운드 상세 모바일 — 단계마다 할 수 있는 일', () => {
  it.each([
    ['DRAFT', ['이어서 작성'], ['라운드 취소']],
    ['COLLECTING', ['1명에게 다시 알리기'], ['마감 연장', '응답 그만 받고 시간 정하기', '라운드 취소']],
    ['ASSIGNING', ['자동배정 다시', '확정'], ['라운드 취소']],
    ['SCHEDULED', ['명단 복사'], ['안내문 복사', '면접 시간 추가']],
  ] as const)('%s — 아래 바와 라운드 관리 시트', async (status, barActions, manageItems) => {
    await renderRound(status);
    const actions = [...within(bar()!).queryAllByRole('link'), ...within(bar()!).getAllByRole('button')];
    expect(actions.map((action) => action.textContent).filter(Boolean)).toEqual(barActions);
    tap(button('라운드 관리'));
    expect(screen.getByRole('dialog', { name: '1차 면접 관리' })).toBeInTheDocument();
    expect(sheetItems().map((text) => manageItems.find((label) => text?.startsWith(label)))).toEqual(manageItems);
  });

  it('취소된 라운드에는 바가 없다', async () => {
    await renderRound('CANCELLED');
    expect(bar()).not.toBeInTheDocument();
  });

  it.each([
    ['DRAFT', { 정하늘: ['제외'], 이준호: ['제외'], 김서연: ['제외'], 오지훈: ['제외'] }],
    ['ASSIGNING', { 정하늘: ['수동 배정', '제외'], 이준호: ['수동 배정', '제외'], 김서연: ['수동 배정', '제외'], 오지훈: ['수동 배정', '제외'] }],
    ['SCHEDULED', { 정하늘: ['일정 변경'], 이준호: [], 김서연: [], 오지훈: [] }],
    ['CANCELLED', { 정하늘: [], 이준호: [], 김서연: [], 오지훈: [] }],
  ] satisfies [InterviewRoundStatus, Record<string, string[]>][])('%s — 지원자마다 할 수 있는 일만 시트에 두고, 없으면 ⋯ 도 없다', async (status, expected) => {
    // 확정하면 자리가 없는 사람은 모두 제외된다.
    const members = MEMBERS.map((each) => (status === 'SCHEDULED' && each.status !== 'ASSIGNED' ? { ...each, status: 'EXCLUDED' } : each));
    await renderRound(status, { members });
    if (status === 'ASSIGNING') tap(button('전체 4'));
    if (status === 'SCHEDULED') tap(button('빠진 사람 3명'));
    for (const [name, labels] of Object.entries(expected)) {
      const row = screen.getByRole('group', { name: new RegExp(`^${name} `) });
      const more = within(row).queryByRole('button', { name: new RegExp(`^${name} \\d+ 관리$`) });
      if (labels.length === 0) {
        expect(more).not.toBeInTheDocument();
        continue;
      }
      tap(more!);
      expect(sheetItems().map((text) => labels.find((label) => text?.startsWith(label)))).toEqual(labels);
      tap(button('창 닫기'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }
  });

  it('결과가 정해진 지원자는 배정 대신 까닭을 적고, 제외된 사람에게는 ⋯ 가 없다', async () => {
    await renderRound('ASSIGNING', {
      members: [
        member(1, '정하늘', 'RESPONDED', { applicationResult: 'ACCEPTED', selectedSlotCount: 1 }),
        member(2, '이준호', 'EXCLUDED', { applicationResult: 'REJECTED' }),
      ],
    });
    const decided = screen.getByRole('group', { name: /^정하늘/ });
    expect(within(decided).getByText('결과 확정 — 수동 배정 불가')).toBeInTheDocument();
    tap(within(decided).getByRole('button'));
    expect(sheetItems()).toHaveLength(1);
    expect(sheetItems()[0]).toMatch(/^제외/);
    tap(button('창 닫기'));
    tap(button('전체 1'));
    tap(button('빠진 사람 1명'));
    const excluded = screen.getByRole('group', { name: /^이준호/ });
    expect(within(excluded).getByText('불합격')).toBeInTheDocument();
    expect(within(excluded).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('라운드 상세 모바일 — 한눈에 보는 글', () => {
  it('요약 카드에 마감·장소와 숫자 넷을, 지원자 줄에 배지 하나와 배정 시간·고른 수를 적는다', async () => {
    await renderRound('CANCELLED');
    const summary = screen.getByRole('group', { name: '취소 1차 면접' });
    expect(within(summary).getByText('마감 2027.01.03 18:00 · 공학관 2201호')).toBeInTheDocument();
    expect(within(summary).getAllByRole('term').map((term) => term.textContent)).toEqual(['응답 완료', '응답 대기', '가능없음', '배정됨']);
    const text = (name: string) => screen.getByRole('group', { name: new RegExp(`^${name}`) }).textContent;
    expect(text('정하늘')).toBe('정하늘 202691011월 5일 18:00 ~ 18:30배정됨');
    expect(text('이준호')).toBe('이준호 20269102선택 1개응답 완료');
    expect(text('김서연')).toBe('김서연 20269103선택 0개미응답');
    expect(text('오지훈')).toBe('오지훈 20269104평일 저녁 7시 이후만 가능합니다.');
    expect(screen.getByText('정원 2명 · 선택 1 · 배정 1')).toBeInTheDocument();
  });

  it('배정하기 전 단계에서는 배정 없음이라 하지 않는다', async () => {
    await renderRound('COLLECTING', { members: [MEMBERS[1]] });
    tap(button('답한 사람 1명'));
    expect(screen.getByRole('group', { name: /^이준호/ })).toHaveTextContent('이준호 20269102선택 1개응답 완료');
  });
});

describe('라운드 상세 모바일 — 라운드 관리', () => {
  it.each([
    [
      '마감 연장', '연장하고 알리기', ['PATCH /leader/interview-rounds/30', 'POST /leader/interview-rounds/30/remind'],
      '마감 일시가 연장되었습니다. 재알림 발송 완료 — 1명',
    ],
    ['라운드 취소', '라운드 취소하기', ['POST /leader/interview-rounds/30/cancel'], '라운드가 취소되었습니다.'],
  ])('%s 은 취소하면 시트로 돌아오고, 성공하면 창과 시트가 함께 닫힌다', async (item, confirmLabel, paths, toast) => {
    await renderRound('COLLECTING');
    tap(button('라운드 관리'));
    tap(button(new RegExp(`^${item}`)));
    tap(within(screen.getByRole('dialog', { name: item })).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('dialog', { name: '1차 면접 관리' })).toBeInTheDocument();
    tap(button(new RegExp(`^${item}`)));
    tap(button(confirmLabel));
    expect(await screen.findByText(toast)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(actionPaths()).toEqual(paths);
  });

  it('라운드 취소에 성공해 바가 사라지면 포커스는 맨 위 카드로 간다', async () => {
    await renderRound('COLLECTING');
    onSuccess = () => { round = { ...round, status: 'CANCELLED' }; };
    tap(button('라운드 관리'));
    tap(button(/^라운드 취소/));
    tap(button('라운드 취소하기'));
    await waitFor(() => expect(screen.getByRole('group', { name: '취소 1차 면접' })).toHaveFocus());
  });

  it('시트를 연 사이 다른 운영진이 확정하면 시트를 내리고, 취소가 거절되면 창 안에 까닭이 남는다', async () => {
    const queryClient = await renderRound('COLLECTING');
    tap(button('라운드 관리'));
    round = { ...round, status: 'SCHEDULED' };
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    cleanup();

    failure = '현재 단계에서 허용되지 않는 라운드 상태 변경입니다.';
    await renderRound('COLLECTING');
    tap(button('라운드 관리'));
    tap(button(/^라운드 취소/));
    tap(button('라운드 취소하기'));
    expect(await within(screen.getByRole('dialog', { name: '라운드 취소' })).findByText(failure)).toBeInTheDocument();
  });
});

describe('라운드 상세 모바일 — 지원자', () => {
  /** 배정 검토에서 모두를 보는 화면. */
  const renderAssigning = async () => {
    const queryClient = await renderRound('ASSIGNING');
    tap(button('전체 4'));
    return queryClient;
  };
  const openMember = (name: string) => tap(button(new RegExp(`^${name} \\d+ 관리$`)));

  it('제외에 성공하면 둘 다 닫히고, 줄이 접힌 빠진 사람으로 옮겨 간 뒤 포커스는 맨 위 카드로 간다', async () => {
    await renderAssigning();
    onSuccess = () => {
      round = { ...round, members: round.members.map((each) => (each.memberId === 2 ? { ...each, status: 'EXCLUDED' } : each)) };
    };
    openMember('이준호');
    tap(button(/^제외/));
    expect(screen.getByRole('dialog', { name: '이준호 제외' })).toBeInTheDocument();
    tap(button('제외하기'));
    expect(await screen.findByText('이준호 님이 제외되었습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('group', { name: '배정 검토 중 1차 면접' })).toHaveFocus());
    expect(actionPaths()).toEqual(['POST /leader/interview-rounds/30/members/2/exclude']);
  });

  it('데스크탑에서는 돌아갈 줄이 없어져도 포커스를 맨 위로 옮기지 않는다', async () => {
    await renderAssigning();
    onSuccess = () => { round = { ...round, members: round.members.filter((each) => each.memberId !== 2) }; };
    openMember('이준호');
    tap(button(/^제외/));
    widenToDesktop();
    tap(button('제외하기'));
    await waitFor(() => expect(screen.queryByText('이준호')).not.toBeInTheDocument());
    await settle();
    expect(document.body).toHaveFocus();
  });

  it('제외를 취소하면 시트로 돌아오고, 막 열린 확인 창은 누름을 받지 않는다', async () => {
    await renderAssigning();
    openMember('이준호');
    tap(button(/^제외/));
    fireEvent.click(button('제외하기'));
    await settle();
    expect(requests).toEqual([]);
    tap(within(screen.getByRole('dialog', { name: '이준호 제외' })).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('dialog', { name: '이준호' })).toBeInTheDocument();
  });

  it('제외해도 알림이 가지 않는다는 안내는 모바일에만 있고, 데스크탑 문구는 그대로다', async () => {
    await renderAssigning();
    openMember('이준호');
    tap(button(/^제외/));
    const dialog = screen.getByRole('dialog', { name: '이준호 제외' });
    expect(dialog).toHaveAccessibleDescription('제외된 지원자는 대기열로 복귀합니다. 지원자에게 알림은 가지 않습니다. 계속하시겠습니까?');
    widenToDesktop();
    expect(dialog).toHaveAccessibleDescription('제외된 지원자는 대기열로 복귀합니다. 계속하시겠습니까?');
  });

  it('제외가 거절되면 창 안에 까닭이 남고, 다시 받은 상세에서 이미 빠진 사람이면 창을 닫을 때 맨 위 카드로 포커스가 간다', async () => {
    const queryClient = await renderAssigning();
    openMember('이준호');
    tap(button(/^제외/));
    failure = '이미 제외된 지원자입니다.';
    round = { ...round, members: round.members.map((each) => (each.memberId === 2 ? { ...each, status: 'EXCLUDED' } : each)) };
    tap(button('제외하기'));
    const dialog = screen.getByRole('dialog', { name: '이준호 제외' });
    expect(await within(dialog).findByText(failure)).toBeInTheDocument();
    await act(() => queryClient.invalidateQueries());
    tap(within(dialog).getByRole('button', { name: '취소' }));
    // 아래 있던 시트는 할 일이 없어져 함께 닫혔다.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('group', { name: '배정 검토 중 1차 면접' })).toHaveFocus());
  });

  it('수동 배정은 고른 슬롯과 지금 단계를 보내고, 성공하면 둘 다 닫힌다', async () => {
    await renderAssigning();
    openMember('이준호');
    tap(button(/^수동 배정/));
    tap(within(screen.getByRole('dialog', { name: '이준호 수동 배정' })).getByRole('radio', { name: /^1월 5일 19:00/ }));
    tap(button('배정'));
    expect(await screen.findByText('이준호 님에게 슬롯이 배정되었습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests).toEqual([{ path: 'PUT /leader/interview-rounds/30/members/2/schedule', body: { slotId: 2, expectedRoundStatus: 'ASSIGNING' } }]);
  });

  it('확정된 라운드의 일정 변경은 알림이 간다고 적고, 다른 슬롯을 골라야 보낸다', async () => {
    await renderRound('SCHEDULED');
    openMember('정하늘');
    expect(button(/^일정 변경/)).toHaveTextContent('알림');
    tap(button(/^일정 변경/));
    const dialog = within(screen.getByRole('dialog', { name: '정하늘 일정 변경' }));
    expect(dialog.getByRole('button', { name: '배정' })).toBeDisabled();
    tap(dialog.getByRole('radio', { name: /^1월 5일 19:00/ }));
    tap(dialog.getByRole('button', { name: '배정' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual([{ path: 'PUT /leader/interview-rounds/30/members/1/schedule', body: { slotId: 2, expectedRoundStatus: 'SCHEDULED' } }]);
  });

  it('시트를 연 사이 확정되면 항목도 일정 변경으로 바뀌고, 할 일이 없어진 사람의 시트는 내려간다', async () => {
    const queryClient = await renderAssigning();
    openMember('정하늘');
    round = { ...round, status: 'SCHEDULED', members: MEMBERS, counts: COUNTS };
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByRole('button', { name: /^일정 변경/ })).toBeInTheDocument();
    round = { ...round, status: 'CANCELLED' };
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('라운드 상세 모바일 — 면접 슬롯', () => {
  const openSlot = () => tap(button('1월 5일 19:00 ~ 19:30 관리'));

  it('정원은 지우고 다시 적을 수 있고, 1명 이상일 때만 저장된다', async () => {
    await renderRound('COLLECTING');
    openSlot();
    const capacity = screen.getByLabelText('정원 (명)');
    fireEvent.change(capacity, { target: { value: '' } });
    expect(capacity).toHaveValue(null);
    expect(button('저장')).toBeDisabled();
    fireEvent.change(capacity, { target: { value: '0' } });
    expect(button('저장')).toBeDisabled();
    fireEvent.change(capacity, { target: { value: '5' } });
    tap(button('저장'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual([{ path: 'PATCH /leader/interview-slots/2', body: { capacity: 5 } }]);
  });

  it('정원 저장이 거절되면 까닭을 시트 안에 적는다', async () => {
    await renderRound('COLLECTING');
    failure = '배정된 인원보다 적게 줄일 수 없습니다.';
    openSlot();
    fireEvent.change(screen.getByLabelText('정원 (명)'), { target: { value: '1' } });
    tap(button('저장'));
    expect(await within(screen.getByRole('dialog', { name: '1월 5일 19:00 ~ 19:30' })).findByRole('alert')).toHaveTextContent(failure);
  });

  it('삭제가 거절되면 시트가 남아 까닭을 적고, 시트를 닫으면 지운다', async () => {
    await renderRound('SCHEDULED');
    failure = '배정된 지원자가 있는 슬롯입니다.';
    openSlot();
    tap(button(/^슬롯 삭제/));
    tap(within(screen.getByRole('dialog', { name: '이 시간대를 삭제할까요?' })).getByRole('button', { name: '삭제' }));
    expect(await within(await screen.findByRole('dialog', { name: '1월 5일 19:00 ~ 19:30' })).findByRole('alert')).toHaveTextContent(failure);
    tap(button('창 닫기'));
    expect(screen.queryByText(failure)).not.toBeInTheDocument();
  });

  it('삭제에 성공하면 둘 다 닫히고, 줄이 사라진 뒤 포커스는 면접 시간 제목으로 간다', async () => {
    await renderRound('COLLECTING');
    onSuccess = () => { round = { ...round, slots: round.slots.slice(0, 1) }; };
    openSlot();
    tap(button(/^슬롯 삭제/));
    tap(within(screen.getByRole('dialog', { name: '이 시간대를 삭제할까요?' })).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { name: '어느 시간이 몰리나요' })).toHaveFocus());
    expect(actionPaths()).toEqual(['DELETE /leader/interview-slots/2']);
  });

  it('다른 운영진이 배정을 시작해 슬롯 추가가 거절되면, 시트가 닫혀도 까닭이 남는다. 확정된 뒤 다시 연 시트에는 없다', async () => {
    const addName = /^(슬롯|시간) 추가$/;
    const queryClient = await renderRound('COLLECTING');
    tap(screen.getByRole('button', { name: addName }));
    const sheet = screen.getByRole('dialog', { name: addName });
    failure = '현재 단계에서는 슬롯을 추가할 수 없습니다.';
    round = { ...round, status: 'ASSIGNING', ...ASSIGNING_ROUND };
    const fill = (label: string, value: string) => fireEvent.change(within(sheet).getByLabelText(label), { target: { value } });
    fill('시작 날짜', '2027-01-06');
    fill('시작 시각', '18:00');
    fill('종료 시각', '18:30');
    tap(within(sheet).getByRole('button', { name: '슬롯 생성' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('현재 단계에서는 슬롯을 추가할 수 없습니다.');

    round = { ...round, status: 'SCHEDULED' };
    await act(() => queryClient.invalidateQueries());
    await screen.findByRole('group', { name: '확정 1차 면접' });
    tap(screen.getByRole('button', { name: addName }));
    expect(within(screen.getByRole('dialog', { name: addName })).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('배정 검토 중에는 슬롯을 고칠 수 없다', async () => {
    await renderRound('ASSIGNING');
    expect(screen.queryByRole('button', { name: /~ .* 관리$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(슬롯|시간) 추가$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '추가 슬롯 생성' })).not.toBeInTheDocument();
  });

  it('슬롯 추가 시트를 연 사이 배정이 시작되면 시트를 닫고, 확정된 뒤에도 저절로 다시 뜨지 않는다', async () => {
    const queryClient = await renderRound('COLLECTING');
    tap(button('시간 추가'));
    for (const status of ['ASSIGNING', 'SCHEDULED'] as const) {
      round = { ...round, status };
      await act(() => queryClient.invalidateQueries());
      await screen.findByRole('group', { name: status === 'ASSIGNING' ? '배정 검토 중 1차 면접' : '확정 1차 면접' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }
    expect(button('시간 추가')).toBeInTheDocument();
  });

  it('가능없음 카드에서 연 슬롯 추가 시트는 실패하면 남고, 성공하면 닫히며 다시 초대한 수를 알린다', async () => {
    await renderRound('COLLECTING');
    failure = '겹치는 슬롯이 있습니다.';
    tap(button('추가 슬롯 생성'));
    const sheet = screen.getByRole('dialog', { name: '시간 추가' });
    const fill = (label: string, value: string) => fireEvent.change(within(sheet).getByLabelText(label), { target: { value } });
    fill('시작 날짜', '2027-01-06');
    fill('시작 시각', '18:00');
    fill('종료 시각', '18:30');
    tap(within(sheet).getByRole('button', { name: '슬롯 생성' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(failure);

    failure = null;
    // 다시 초대되면 가능없음 카드가 통째로 사라진다 — 연 버튼이 없어져 포커스는 면접 시간 제목이 받는다.
    onSuccess = () => {
      round = { ...round, counts: { ...round.counts, noAvailableSlotCount: 0 }, slots: [...round.slots, slot(3, 20)] };
    };
    tap(within(sheet).getByRole('button', { name: '슬롯 생성' }));
    expect(await screen.findByText('슬롯이 생성되었습니다. 1명에게 재초대가 발송되었습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '어느 시간이 몰리나요' })).toHaveFocus());
  });
});

describe('라운드 상세 모바일 — 아래 바', () => {
  it('시트와 창은 토스트가 비켜 뜨는 자리로 표시한다 — 앞사람을 처리한 토스트가 다음 사람의 항목을 덮지 않게', async () => {
    await renderRound('ASSIGNING');
    tap(button('전체 4'));
    tap(button('이준호 20269102 관리'));
    expect(screen.getByRole('dialog', { name: '이준호' })).toHaveAttribute('data-bottom-bar');
    tap(button(/^수동 배정/));
    expect(screen.getByRole('dialog', { name: '이준호 수동 배정' })).toHaveAttribute('data-bottom-bar');
    tap(button('취소'));
    tap(button(/^제외/));
    expect(screen.getByRole('dialog', { name: '이준호 제외' })).toHaveAttribute('data-bottom-bar');
  });

  it('확정은 확정 시트를 거치고, 막 열린 시트는 두 번 두드린 누름을 확정으로 받지 않는다', async () => {
    await renderRound('ASSIGNING');
    server.use(http.post('*/leader/interview-rounds/30/confirm', recorded({ assignedMemberCount: 1 })));
    tap(button('확정'));
    fireEvent.click(button('1명에게 알리기'));
    await settle();
    expect(requests).toEqual([]);
    round = { ...round, status: 'SCHEDULED' };
    tap(button('1명에게 알리기'));
    expect(await screen.findByRole('heading', { name: '1명에게 알렸습니다' })).toBeInTheDocument();
    expect(actionPaths()).toEqual(['POST /leader/interview-rounds/30/confirm']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('확정 시트는 열 때 상세를 다시 받아 인원을 맞추고, 정해진 사람이 없어졌으면 까닭을 적고 잠근다', async () => {
    await renderRound('ASSIGNING');
    round = { ...round, members: ASSIGNING_ROUND.members.map((each) => ({ ...each, assignedSlotId: null })) };
    tap(button('확정'));
    const sheet = screen.getByRole('dialog', { name: '면접 일정을 확정할까요?' });
    expect(sheet).not.toHaveTextContent('확정할 수 없습니다');
    await waitFor(() => expect(sheet).toHaveTextContent('시간이 정해진 사람이 없어 확정할 수 없습니다.'));
    expect(button('0명에게 알리기')).toBeDisabled();
  });

  it('확정 시트를 연 사이 다른 운영진이 먼저 확정했으면 시트 안에 까닭이 남고, 닫으면 맨 위 카드로 간다', async () => {
    const queryClient = await renderRound('ASSIGNING');
    server.use(http.post('*/leader/interview-rounds/30/confirm', recorded()));
    tap(button('확정'));
    round = { ...round, status: 'SCHEDULED' };
    await act(() => queryClient.invalidateQueries());
    failure = '현재 단계에서 허용되지 않는 라운드 상태 변경입니다.';
    tap(button('1명에게 알리기'));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(failure);
    tap(button('취소'));
    await waitFor(() => expect(screen.getByRole('group', { name: '확정 1차 면접' })).toHaveFocus());
  });

  it('확정이 거절돼 뜬 창은 두 번 두드린 누름을 강제 확정으로 받지 않고, 강제 확정 뒤 포커스는 결과 카드의 제목으로 간다', async () => {
    await renderRound('ASSIGNING');
    const forces: (string | null)[] = [];
    server.use(
      http.post('*/leader/interview-rounds/30/confirm', ({ request }) => {
        const force = new URL(request.url).searchParams.get('force');
        forces.push(force);
        if (force === 'true') {
          round = { ...round, status: 'SCHEDULED' };
          return json({ assignedMemberCount: 1 });
        }
        return HttpResponse.json(
          {
            ok: false, message: '미처리 지원자가 있습니다',
            data: { code: 'INTERVIEW_ROUND_HAS_UNRESOLVED_MEMBERS', unresponded: [{ applicationId: 3, applicantName: '김서연', memberStatus: 'INVITED' }], respondedUnassigned: [] },
          },
          { status: 409 },
        );
      }),
    );
    tap(button('확정'));
    tap(button('1명에게 알리기'));
    const force = await screen.findByRole('button', { name: '강제 확정 (미처리 1명 제외)' });
    fireEvent.click(force);
    await settle();
    expect(forces).toHaveLength(1);
    tap(force);
    await waitFor(() => expect(screen.getByRole('heading', { name: '1명에게 알렸습니다' })).toHaveFocus());
    expect(forces).toHaveLength(2);
  });

  it('자동배정은 확인 창을 거쳐 한 번 보낸다', async () => {
    await renderRound('ASSIGNING');
    tap(button('자동배정 다시'));
    tap(button('재실행'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actionPaths()).toEqual(['POST /leader/interview-rounds/30/auto-assign']);
  });

  it('폰을 돌려 데스크탑 폭이 돼도 연 시트와 적던 값이 남는다', async () => {
    await renderRound('COLLECTING');
    tap(button('1월 5일 19:00 ~ 19:30 관리'));
    fireEvent.change(screen.getByLabelText('정원 (명)'), { target: { value: '7' } });
    widenToDesktop();
    expect(screen.getByLabelText('정원 (명)')).toHaveValue(7);
    expect(bar()).not.toBeInTheDocument();
    cleanup();

    isDesktop = false;
    await renderRound('ASSIGNING');
    tap(button('확정'));
    tap(button('장소 고치기'));
    fireEvent.change(screen.getByLabelText('장소'), { target: { value: '학생회관 301호' } });
    widenToDesktop();
    expect(screen.getByLabelText('장소')).toHaveValue('학생회관 301호');
  });
});

describe('라운드 상세 모바일 — 사실대로 알리기', () => {
  it('배정 검토 중의 시간 정해짐은 자리를 가진 사람 수다', async () => {
    await renderRound('ASSIGNING', {
      counts: { ...COUNTS, assignedCount: 0 },
      members: [1, 2, 3].map((id) => member(id, `배정${id}`, 'RESPONDED', { assignedSlotId: 1 })).concat(member(4, '빠진이', 'EXCLUDED', { assignedSlotId: 1 })),
    });
    const figures = within(screen.getByRole('group', { name: '배정 검토 중 1차 면접' })).getAllByRole('listitem');
    expect(figures.map((figure) => figure.textContent)).toEqual(['3명 시간 정해짐', '0명 남음']);
  });

  const STOPS = '응답 받기가 끝나고 다시 열 수 없습니다 지원자는 시간을 고르거나 바꿀 수 없고, 확정하기 전까지 면접 시간도 더 만들 수 없습니다';
  const MANUAL = '한 명씩 직접 정해 줄 수는 있습니다';
  const WAIT = '기다리면 더 많은 사람을 배정할 수 있습니다';
  it.each([
    {
      why: '마감 전 — 답하지 않은 사람이 있음', open: ['라운드 관리', /^응답 그만 받고 시간 정하기/], now: '2027-01-01T12:00:00+09:00', counts: { invitedCount: 5, noAvailableSlotCount: 0 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '더 기다리기',
      notices: [STOPS, `아직 답하지 않은 5명은 빠집니다 ${MANUAL}`, `마감까지 2일 남았습니다 ${WAIT}`],
    },
    {
      why: '마감 당일 — 되는 시간 없는 사람도 있음', open: ['라운드 관리', /^응답 그만 받고 시간 정하기/], now: '2027-01-03T09:00:00+09:00', counts: { invitedCount: 5, noAvailableSlotCount: 3 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '더 기다리기',
      notices: [STOPS, `답하지 않은 5명과 되는 시간이 없는 3명은 빠집니다 ${MANUAL}`, `오늘 18:00 마감입니다 ${WAIT}`],
    },
    {
      why: '모두 답함 — 되는 시간 없는 사람만', open: ['시간 정하기'], now: '2027-01-01T12:00:00+09:00', counts: { invitedCount: 0, noAvailableSlotCount: 3 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '취소',
      notices: [STOPS, `되는 시간이 없는 3명은 빠집니다 ${MANUAL}`],
    },
    {
      why: '모두 답함 — 빠질 사람 없음', open: ['시간 정하기'], now: '2027-01-01T12:00:00+09:00', counts: { invitedCount: 0, noAvailableSlotCount: 0 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '취소', notices: [STOPS],
    },
    {
      why: '마감 뒤', open: ['시간 정하기'], now: '2027-01-04T12:00:00+09:00', deadlinePassed: true, counts: { invitedCount: 5, unrespondedCount: 5, noAvailableSlotCount: 0 },
      title: '시간을 정할까요?', wait: '취소', notices: [STOPS, `아직 답하지 않은 5명은 빠집니다 ${MANUAL}`],
    },
    {
      why: '당일 마감 전에 받은 상세 — 기기 시각은 마감을 넘김', open: ['라운드 관리', /^응답 그만 받고 시간 정하기/], now: '2027-01-03T19:00:00+09:00', counts: { invitedCount: 5, noAvailableSlotCount: 0 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '취소', notices: [STOPS, `아직 답하지 않은 5명은 빠집니다 ${MANUAL}`],
    },
    {
      why: '어제 받은 상세라 서버의 마감 지남이 아직 없음', open: ['라운드 관리', /^응답 그만 받고 시간 정하기/], now: '2027-01-04T12:00:00+09:00', counts: { invitedCount: 5, noAvailableSlotCount: 0 },
      title: '응답을 그만 받고 시간을 정할까요?', wait: '취소', notices: [STOPS, `아직 답하지 않은 5명은 빠집니다 ${MANUAL}`],
    },
  ])('자동배정 창 — $why', async ({ open, now, deadlinePassed = false, counts, title, wait, notices }) => {
    vi.setSystemTime(new Date(now));
    await renderRound('COLLECTING', { deadlinePassed, counts: { ...COUNTS, ...counts } });
    for (const name of open) tap(button(name));
    const dialog = screen.getByRole('dialog', { name: title });
    expect(dialog).toHaveAttribute('data-bottom-bar');
    expect(within(dialog).getAllByRole('listitem').map((notice) => notice.textContent)).toEqual(notices);
    expect(sheetItems()).toEqual([wait, '시간 정하기']);
    tap(button('시간 정하기'));
    await waitFor(() => expect(actionPaths()).toEqual(['POST /leader/interview-rounds/30/auto-assign']));
  });

  it('배정 검토 중의 재실행 창은 문구가 그대로다', async () => {
    await renderRound('ASSIGNING');
    tap(button('자동배정 다시'));
    expect(screen.getByRole('dialog', { name: '자동배정 재실행' })).toHaveAccessibleDescription(
      '기존 배정이 다시 계산됩니다. 수동으로 지정한 배정도 갈아엎을 수 있습니다.',
    );
    expect(sheetItems()).toEqual(['취소', '재실행']);
  });

  const DECIDED_AND_EXCLUDED = [member(5, '가합격', 'RESPONDED', { applicationResult: 'ACCEPTED' }), member(6, '빠진이', 'EXCLUDED')];
  it.each([
    ['COLLECTING', [...MEMBERS, ...DECIDED_AND_EXCLUDED], '4명에게 취소되었다는 알림이 가고, 모두 대기열로 돌아갑니다'],
    ['ASSIGNING', MEMBERS, '4명에게 취소되었다는 알림이 가고, 모두 대기열로 돌아갑니다'],
    ['COLLECTING', DECIDED_AND_EXCLUDED, '지원자는 모두 대기열로 돌아갑니다'],
    ['DRAFT', MEMBERS, '지원자는 모두 대기열로 돌아갑니다'],
  ] as const)('%s — 관리 시트의 라운드 취소는 알림이 가는 사람 수를 적는다 (%#)', async (status, members, result) => {
    await renderRound(status, { members });
    tap(button('라운드 관리'));
    expect(button(/^라운드 취소/)).toHaveTextContent(new RegExp(`^라운드 취소 ${result}$`));
  });
});
