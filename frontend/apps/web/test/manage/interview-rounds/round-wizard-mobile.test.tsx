import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { RoundWizard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/_components/RoundWizard';

/** 새 라운드 마법사의 모바일(768px 미만) 모양 — 단계 표시·묶음 순서·두 번 두드리기. 단계별 규칙은 round-wizard.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const candidate = (applicationId: number, userName: string, status: string) => ({
  applicationId, userId: applicationId, userName, studentId: `2026910${applicationId}`,
  college: 'IT_ENGINEERING', major: '컴퓨터정보공학부', grade: 'FRESHMAN', status, submittedAt: '2026-12-20T10:00:00',
});
const CANDIDATES = [candidate(1, '이준호', 'SUBMITTED'), candidate(2, '정하늘', 'INTERVIEW_PENDING'), candidate(3, '박지민', 'INTERVIEW_PENDING')];
const DRAFT = { roundId: 30, title: '1차 면접', status: 'DRAFT', availabilityDeadline: '2027-01-03T18:00:00', totalMemberCount: 2, respondedMemberCount: 0 };

let rounds: object[] = [];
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
  http.get('*/leader/interview-rounds/30', () =>
    json({
      ...DRAFT, location: '공학관 2201호', requestSequence: 0, deadlinePassed: false,
      counts: { totalMemberCount: 2, invitedCount: 2, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 0 },
      members: [],
      slots: [{ slotId: 1, startTime: '2027-01-05T18:00:00', endTime: '2027-01-05T18:30:00', capacity: 2, selectedCount: 0, assignedCount: 0 }],
    }),
  ),
  http.post('*/leader/recruitments/10/interview-rounds', recorded({ roundId: 30 })),
  http.post('*/leader/interview-rounds/30/request-availability', recorded({ notifiedMemberCount: 2 })),
  http.post('*/leader/interview-rounds/30/cancel', recorded(null)),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 단계가 막 바뀌었을 때의 누름은 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  rounds = [];
  requests = [];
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
const tap = (element: HTMLElement) => {
  passDoubleTapWindow();
  fireEvent.click(element);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const currentStep = () =>
  within(screen.getByRole('list', { name: '라운드 생성 진행 단계' }))
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step')?.textContent;

const renderWizard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <RoundWizard clubId={1} recruitmentId={10} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
const resumeDraft = async () => {
  rounds = [DRAFT];
  renderWizard();
  await screen.findByRole('dialog', { name: '작성 중인 라운드가 있습니다' });
  tap(button('이어하기'));
  await waitFor(() => expect(screen.getByLabelText('라운드 제목')).toHaveValue('1차 면접'));
};

describe('새 라운드 마법사 — 모바일', () => {
  it('단계는 한 줄과 막대로 보이고, 낭독기에는 네 단계 이름과 지금 단계가 남는다', async () => {
    renderWizard();
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: '라운드 생성 진행 단계' })).getAllByRole('listitem');
    expect(steps.map((item) => item.textContent)).toEqual(['1 대상 선정', '2 라운드 정보', '3 슬롯 등록', '4 검토·발송']);
    expect(currentStep()).toBe('1 대상 선정');
  });

  it('면접 대상 묶음을 미결정보다 먼저 둔다', async () => {
    renderWizard();
    await screen.findByRole('checkbox', { name: '정하늘 선택' });
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      '면접 대상',
      '미결정(지원 완료·보류)',
    ]);
  });

  it('미결정을 숨겨도 고른 사람은 남고, 라운드를 만들 때 함께 보낸다', async () => {
    renderWizard();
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
    expect(await screen.findByText('발송 완료')).toBeInTheDocument();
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
    renderWizard();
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
    await resumeDraft();
    tap(button('저장하고 다음'));
    await waitFor(() => expect(currentStep()).toBe('3 슬롯 등록'));
    fireEvent.change(screen.getByLabelText('시작 날짜'), { target: { value: '2027-01-06' } });
    fireEvent.change(screen.getByLabelText('시작 시각'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText('종료 시각'), { target: { value: '19:00' } });
    tap(button('슬롯 생성'));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 등록된 시간대입니다.');
    expect(currentStep()).toBe('3 슬롯 등록');
  });

  it('작성 중인 라운드 창이 막 떴을 때의 누름은 폐기로 받지 않는다', async () => {
    rounds = [DRAFT];
    renderWizard();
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
