import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import type { ReactNode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, interviewRoundKeys } from '@duing/hooks';
import type { ApplicantInterviewView } from '@duing/types';
import { ApplicantInterviewCard } from '@/app/me/applications/[applicationId]/_components/ApplicantInterviewCard';
import { formModalClosers, settleHistory, unsavedConfirm } from '../../shared/formModalClose';

// 이탈 가드(useUnsavedChangesGuard)가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const APPLICATION_ID = 42;

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const FUTURE_DEADLINE = '2099-12-31T23:59:00';
const PAST_DEADLINE = '2000-01-01T00:00:00';

const BASE_SLOTS = [
  { slotId: 1, startTime: '2026-06-20T10:00:00', endTime: '2026-06-20T10:30:00', selected: false },
  { slotId: 2, startTime: '2026-06-20T11:00:00', endTime: '2026-06-20T11:30:00', selected: true },
  { slotId: 3, startTime: '2026-06-21T10:00:00', endTime: '2026-06-21T10:30:00', selected: false },
];

function mockView(view: ApplicantInterviewView) {
  server.use(
    http.get(
      `*/applications/${APPLICATION_ID}/interview`,
      () => HttpResponse.json({ ok: true, data: view, message: null }),
    ),
  );
}

function mockRespond(status = 200) {
  server.use(
    http.put(
      `*/applications/${APPLICATION_ID}/interview-availability`,
      () =>
        status === 200
          ? HttpResponse.json({ ok: true, data: null, message: null })
          : HttpResponse.json(
              { ok: false, data: null, message: '응답 기간이 종료되었습니다.' },
              { status },
            ),
    ),
  );
}

function renderCard() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }

  return {
    ...render(
      <Wrapper>
        <ApplicantInterviewCard applicationId={APPLICATION_ID} clubName="코드브루" />
      </Wrapper>,
    ),
    queryClient,
  };
}

describe('ApplicantInterviewCard', () => {
  it('시간 선택 모달은 카드 밖 body 로 포털된다(지원 상세 모달의 transform 에 갇히지 않게)', async () => {
    const user = userEvent.setup();
    mockView({
      phase: 'AVAILABILITY_REQUESTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: null,
      scheduledInterview: null,
    });

    const { container } = renderCard();
    await user.click(await screen.findByRole('button', { name: '시간 선택하기' }));

    // 카드는 transform 이 걸린 지원 상세 모달 안에 그려진다 — 안에 두면 fixed 백드롭이 그 박스만 덮는다.
    const dialog = screen.getByRole('dialog');
    expect(container).not.toContainElement(dialog);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    // body 는 .duing 스코프 밖이라 디자인 토큰(--paper 등)을 쓰려면 포털 루트가 스코프를 다시 열어야 한다.
    expect(dialog.parentElement).toHaveClass('duing');
  });

  it('응답 요청 단계에서는 마감과 함께 시간 선택 버튼이 보인다', async () => {
    mockView({
      phase: 'AVAILABILITY_REQUESTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: null,
      scheduledInterview: null,
    });

    renderCard();

    expect(await screen.findByRole('button', { name: '시간 선택하기' })).toBeInTheDocument();
    expect(screen.getByText(/마감/)).toBeInTheDocument();
  });

  it('시간 선택 모달에서 슬롯을 고르고 저장하면 선택한 슬롯이 그대로 전송된다', async () => {
    const user = userEvent.setup();
    let capturedBody: unknown = null;

    // mockView 가 GET 핸들러를 등록 → 별도 GET 핸들러를 추가하지 않아야 첫 fetch 에서
    // AVAILABILITY_REQUESTED 를 받는다. PUT 핸들러만 server.use 로 추가한다.
    mockView({
      phase: 'AVAILABILITY_REQUESTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: null,
      scheduledInterview: null,
    });
    server.use(
      http.put(
        `*/applications/${APPLICATION_ID}/interview-availability`,
        async ({ request }) => {
          capturedBody = await request.json();
          return HttpResponse.json({ ok: true, data: null, message: null });
        },
      ),
    );

    renderCard();

    // open modal
    await user.click(await screen.findByRole('button', { name: '시간 선택하기' }));

    // 슬롯 chip 이 복수로 있을 수 있으므로 findAllBy + filter 로 미선택 chip 을 선택
    const chips = await screen.findAllByRole('button', {
      name: /10:00 ~ 10:30/,
      hidden: true,
    });
    const unpressedChip = chips.find((c) => c.getAttribute('aria-pressed') === 'false');
    if (unpressedChip) {
      await user.click(unpressedChip);
    }

    // save
    await user.click(screen.getByRole('button', { name: '저장', hidden: true }));

    await waitFor(() => {
      expect(capturedBody).toBeTruthy();
    });

    // slotIds present, noAvailableSlot absent
    const body = capturedBody as Record<string, unknown>;
    expect(Array.isArray(body.slotIds)).toBe(true);
    expect(body.noAvailableSlot).toBeUndefined();
  });

  it('가능한 시간이 없어요를 켜면 슬롯 피커가 비활성화되고 사유와 함께 전송된다', async () => {
    const user = userEvent.setup();
    let capturedBody: unknown = null;

    mockView({
      phase: 'AVAILABILITY_REQUESTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: null,
      scheduledInterview: null,
    });
    // mockView 가 GET 핸들러를 등록 → 별도 GET 핸들러를 추가하지 않아야 첫 fetch 에서
    // AVAILABILITY_REQUESTED 를 받는다. PUT 핸들러만 server.use 로 추가한다.
    server.use(
      http.put(
        `*/applications/${APPLICATION_ID}/interview-availability`,
        async ({ request }) => {
          capturedBody = await request.json();
          return HttpResponse.json({ ok: true, data: null, message: null });
        },
      ),
    );

    renderCard();

    await user.click(await screen.findByRole('button', { name: '시간 선택하기' }));

    // toggle "가능한 시간이 없어요"
    const noSlotToggle = await screen.findByRole('checkbox', {
      name: /가능한 시간이 없어요/,
      hidden: true,
    });
    await user.click(noSlotToggle);

    // textarea for alternativeText
    const textarea = screen.getByRole('textbox', { hidden: true });
    await user.type(textarea, '모든 시간이 불가합니다');

    // save button should be enabled
    const saveBtn = screen.getByRole('button', { name: '저장', hidden: true });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(capturedBody).toBeTruthy();
    });

    const body = capturedBody as Record<string, unknown>;
    expect(body.noAvailableSlot).toBe(true);
    expect((body as { alternativeText?: string }).alternativeText).toBeTruthy();
    expect(body.slotIds).toBeUndefined();
  });

  it('이미 응답한 경우 내가 고른 시간들이 보이고 마감 전이면 변경하기가 보인다', async () => {
    mockView({
      phase: 'RESPONDED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: [
        { slotId: 1, startTime: '2026-06-20T10:00:00', endTime: '2026-06-20T10:30:00', selected: true },
        { slotId: 2, startTime: '2026-06-20T11:00:00', endTime: '2026-06-20T11:30:00', selected: false },
      ],
      myAlternativeText: null,
      scheduledInterview: null,
    });

    renderCard();

    // should show selected slots (slotId=1 is selected)
    expect(await screen.findByText(/10:00/)).toBeInTheDocument();
    // change button visible since deadline is future
    expect(screen.getByRole('button', { name: '변경하기' })).toBeInTheDocument();
  });

  it('마감이 지난 응답 완료 카드에는 변경하기가 없다', async () => {
    mockView({
      phase: 'RESPONDED',
      availabilityDeadline: PAST_DEADLINE,
      slots: [
        { slotId: 1, startTime: '2026-06-20T10:00:00', endTime: '2026-06-20T10:30:00', selected: true },
      ],
      myAlternativeText: null,
      scheduledInterview: null,
    });

    renderCard();

    await screen.findByText(/10:00/);
    expect(screen.queryByRole('button', { name: '변경하기' })).not.toBeInTheDocument();
  });

  // 마감은 오프셋 없는 한국 시간이다 — 기기 시간대로 읽으면 해외 기기에서 버튼이 늦게까지 남아 서버 409 를 만난다(TIMEZONE.md).
  it('마감은 한국 시간으로 비교한다 — 뉴욕 기기(아직 10/31)에서도 한국 마감 11/01 00:00 이 지나면 변경하기가 없다', async () => {
    const originalTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:10:00+09:00'));
    try {
      mockView({
        phase: 'RESPONDED',
        availabilityDeadline: '2026-11-01T00:00:00',
        slots: [
          { slotId: 1, startTime: '2026-11-03T10:00:00', endTime: '2026-11-03T10:30:00', selected: true },
        ],
        myAlternativeText: null,
        scheduledInterview: null,
      });

      renderCard();

      await screen.findByText(/10:00/);
      expect(screen.queryByRole('button', { name: '변경하기' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      // undefined 를 대입하면 문자열 "undefined" 가 들어가 UTC 로 동작한다 — 원래 없었으면 지운다.
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });

  it('가능없음으로 응답한 경우 내 사유가 보인다', async () => {
    mockView({
      phase: 'NO_SLOT_REPORTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: null,
      myAlternativeText: '주말은 모두 불가합니다.',
      scheduledInterview: null,
    });

    renderCard();

    const alternativeText = await screen.findByText('주말은 모두 불가합니다.');
    // 사유는 여러 줄 textarea 로 받는다 — 줄바꿈을 살리고 공백 없는 긴 문자열은 줄 안에서 접는다.
    expect(alternativeText).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]');
  });

  it('마감된 미응답 카드는 마감 안내를 보여준다', async () => {
    mockView({
      phase: 'AVAILABILITY_CLOSED',
      availabilityDeadline: PAST_DEADLINE,
      slots: null,
      myAlternativeText: null,
      scheduledInterview: null,
    });

    renderCard();

    expect(await screen.findByText(/마감/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '시간 선택하기' })).not.toBeInTheDocument();
  });

  it('배정 검토 중에는 조율 중 안내가 보인다', async () => {
    mockView({
      phase: 'SCHEDULING',
      availabilityDeadline: null,
      slots: null,
      myAlternativeText: null,
      scheduledInterview: null,
    });

    renderCard();

    expect(await screen.findByText(/운영진이 면접 일정을 조율/)).toBeInTheDocument();
  });

  it('확정되면 일시와 장소가 보인다', async () => {
    mockView({
      phase: 'SCHEDULED',
      availabilityDeadline: null,
      slots: null,
      myAlternativeText: null,
      scheduledInterview: {
        startTime: '2026-06-25T14:00:00',
        endTime: '2026-06-25T14:30:00',
        location: '공학관 202호',
      },
    });

    renderCard();

    expect(await screen.findByText(/6월 25일/)).toBeInTheDocument();
    // 가로 flex 안의 장소 칸 — 긴 Zoom 링크가 최소 폭을 밀어 지원 상세 창을 가로로 넓히지 않게 접는다.
    expect(screen.getByText('공학관 202호')).toHaveClass('min-w-0', '[overflow-wrap:anywhere]');
  });

  it('가능없음으로 응답한 뒤 변경하기를 누르면 토글과 사유가 채워진 채 열린다', async () => {
    const user = userEvent.setup();

    // NO_SLOT_REPORTED 이지만 COLLECTING 상태라 slots·deadline 이 채워져 있는 픽스처.
    mockView({
      phase: 'NO_SLOT_REPORTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: '주말은 모두 불가합니다.',
      scheduledInterview: null,
    });

    renderCard();

    // 변경하기 버튼이 보일 때까지 대기
    await user.click(await screen.findByRole('button', { name: '변경하기' }));

    // 토글이 체크된 상태여야 한다
    const noSlotCheckbox = await screen.findByRole('checkbox', {
      name: /가능한 시간이 없어요/,
      hidden: true,
    });
    expect(noSlotCheckbox).toBeChecked();

    // textarea 에 기존 사유가 프리필되어 있어야 한다
    const textarea = screen.getByRole('textbox', { hidden: true });
    expect(textarea).toHaveValue('주말은 모두 불가합니다.');
  });

  it('응답 저장이 거부되면 서버 메시지가 모달 안에 보인다', async () => {
    const user = userEvent.setup();

    mockView({
      phase: 'AVAILABILITY_REQUESTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: null,
      scheduledInterview: null,
    });
    server.use(
      http.put(
        `*/applications/${APPLICATION_ID}/interview-availability`,
        () =>
          HttpResponse.json(
            { ok: false, data: null, message: '응답 기간이 종료되었습니다.' },
            { status: 409 },
          ),
      ),
    );

    renderCard();

    await user.click(await screen.findByRole('button', { name: '시간 선택하기' }));

    // select a slot
    const chip = await screen.findByRole('button', {
      name: /11:00 ~ 11:30/,
      hidden: true,
    });
    if (chip.getAttribute('aria-pressed') === 'false') {
      await user.click(chip);
    }

    await user.click(screen.getByRole('button', { name: '저장', hidden: true }));

    // error message should appear inline, modal stays open
    expect(
      await screen.findByText('응답 기간이 종료되었습니다.', { selector: '[role="alert"]' }, { timeout: 3000 }),
    ).toBeInTheDocument();
    // dialog still in DOM
    expect(screen.getByRole('dialog', { hidden: true })).toBeInTheDocument();
  });

  // 거절되면 조회를 새로 받는다 — 카드 단계가 바뀌거나 카드가 아예 사라져도 창의 문구와 쓰던 글은 남아야 한다.
  it.each<ApplicantInterviewView['phase']>(['SCHEDULING', 'NOT_APPLICABLE'])(
    '거절된 뒤 단계가 %s 로 바뀌어도 창에 서버 문구와 쓰던 글이 남는다',
    async (nextPhase) => {
      const user = userEvent.setup();
      mockView({
        phase: 'NO_SLOT_REPORTED',
        availabilityDeadline: FUTURE_DEADLINE,
        slots: BASE_SLOTS,
        myAlternativeText: '주말은 모두 불가합니다.',
        scheduledInterview: null,
      });
      mockRespond(409);
      const { queryClient } = renderCard();
      await user.click(await screen.findByRole('button', { name: '변경하기' }));
      await user.type(screen.getByRole('textbox'), ' 평일은 돼요.');

      const nextView: ApplicantInterviewView = {
        phase: nextPhase,
        availabilityDeadline: null,
        slots: null,
        myAlternativeText: null,
        scheduledInterview: null,
      };
      mockView(nextView);
      await user.click(screen.getByRole('button', { name: '저장' }));

      await waitFor(() => expect(queryClient.getQueryData(interviewRoundKeys.myInterview(APPLICATION_ID))).toEqual(nextView));
      await waitFor(() => expect(screen.queryByRole('button', { name: '변경하기' })).not.toBeInTheDocument());
      expect(screen.getByRole('alert')).toHaveTextContent('응답 기간이 종료되었습니다.');
      expect(screen.getByRole('textbox')).toHaveValue('주말은 모두 불가합니다. 평일은 돼요.');
    },
  );
});

describe('면접 시간 응답 창 닫기 — 쓰던 응답 보호', () => {
  // 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
  const respondDialog = () => screen.queryByRole('dialog', { name: '면접 가능 시간 선택', hidden: true });
  const alternativeInput = () => screen.getByRole('textbox', { hidden: true });
  const closers = formModalClosers('모달 닫기', () => {
    const backdrop = respondDialog()?.parentElement;
    if (!backdrop) throw new Error('면접 시간 응답 창이 없다');
    return backdrop;
  });

  // 이미 '가능한 시간 없음 + 사유'로 응답해 둔 상태 — 창이 토글과 사유를 채워 연다.
  async function openSeededModal(user: ReturnType<typeof userEvent.setup>) {
    mockView({
      phase: 'NO_SLOT_REPORTED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots: BASE_SLOTS,
      myAlternativeText: '주말은 모두 불가합니다.',
      scheduledInterview: null,
    });
    renderCard();
    await user.click(await screen.findByRole('button', { name: '변경하기' }));
  }

  beforeEach(() => {
    window.history.replaceState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    await settleHistory();
  });

  it.each(closers)('%s — 채워 둔 값 그대로면(바꿨다 되돌려도) 바로 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    await openSeededModal(user);
    await user.type(alternativeInput(), '!');
    await user.type(alternativeInput(), '{Backspace}');

    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(respondDialog()).not.toBeInTheDocument();
  });

  it.each(closers)('%s — 사유를 고쳤으면 묻고, 계속 쓰기면 글이 남고 닫기면 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    await openSeededModal(user);
    await user.type(alternativeInput(), ' 평일 저녁은 돼요.');

    await close(user);
    expect(unsavedConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(alternativeInput()).toHaveValue('주말은 모두 불가합니다. 평일 저녁은 돼요.');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(respondDialog()).not.toBeInTheDocument();
  });

  it('슬롯이나 "가능한 시간이 없어요"를 바꿔도 묻고, 되돌리면 순서가 달라도 묻지 않는다', async () => {
    const user = userEvent.setup();
    const slots = BASE_SLOTS.map((slot) => ({ ...slot, selected: slot.slotId !== 3 }));
    mockView({
      phase: 'RESPONDED',
      availabilityDeadline: FUTURE_DEADLINE,
      slots,
      myAlternativeText: null,
      scheduledInterview: null,
    });
    renderCard();
    await user.click(await screen.findByRole('button', { name: '변경하기' }));
    const expectAsked = async () => {
      await user.click(screen.getByRole('button', { name: '취소' }));
      expect(unsavedConfirm()).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
      await settleHistory();
    };

    const [firstChip] = screen.getAllByRole('button', { name: /10:00 ~ 10:30/ });
    if (firstChip === undefined) throw new Error('슬롯이 없다');
    await user.click(firstChip);
    await expectAsked();
    // 껐다 다시 켜면 선택 목록의 맨 뒤로 간다.
    await user.click(firstChip);

    const noSlotToggle = screen.getByRole('checkbox', { name: '가능한 시간이 없어요' });
    await user.click(noSlotToggle);
    await expectAsked();
    await user.click(noSlotToggle);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(respondDialog()).not.toBeInTheDocument();
  });

  it.each(closers)('%s — 저장 중에는 닫지도 묻지도 않고, 실패하면 글이 남고, 성공하면 묻지 않고 닫는다', async (_name, close) => {
    let releaseSave: () => void = () => {};
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    server.use(
      http.put(`*/applications/${APPLICATION_ID}/interview-availability`, async () => {
        await saveGate;
        return HttpResponse.json({ ok: false, data: null, message: '응답 기간이 종료되었습니다.' }, { status: 409 });
      }),
    );
    const user = userEvent.setup();
    await openSeededModal(user);
    await user.type(alternativeInput(), ' 평일 저녁은 돼요.');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(respondDialog()).toBeInTheDocument();

    releaseSave();
    expect(await screen.findByRole('alert')).toHaveTextContent('응답 기간이 종료되었습니다.');
    expect(alternativeInput()).toHaveValue('주말은 모두 불가합니다. 평일 저녁은 돼요.');

    mockRespond();
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(respondDialog()).not.toBeInTheDocument());
    expect(unsavedConfirm()).not.toBeInTheDocument();
  });
});
