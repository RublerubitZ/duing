import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';
import type { ClubMember, ManagedClub, RosterCheckStatus } from '@duing/types';

vi.mock('@/app/_lib/useGuardedRouter', () => ({ useGuardedRouter: () => ({ push: vi.fn() }) }));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import RosterCheckPage from '@/app/manage/clubs/[clubId]/members/check/page';

const CLUB_ID = 7;
const MEMBERS_URL = `*/clubs/${CLUB_ID}/members`;
const STATUS_URL = `*/clubs/${CLUB_ID}/roster-check`;
const LOAD_FAILURE = '부원 명단을 불러오지 못했어요.';
const FINISH_NONE = '모두 맞아요, 점검 끝내기';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const ok = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const serverError = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

const PENDING: RosterCheckStatus = { pending: true, semesterYear: 2027, semesterTerm: 1, endsOn: '2027-03-14' };
const CLOSED: RosterCheckStatus = { pending: false, semesterYear: null, semesterTerm: null, endsOn: null };

const member = (memberId: number, name: string, studentId: string, overrides: Partial<ClubMember> = {}): ClubMember => ({
  memberId,
  userId: memberId + 100,
  name,
  studentId,
  role: 'MEMBER',
  joinedAt: '2025-03-10T03:00:00Z',
  major: '사회복지학과',
  grade: 'SOPHOMORE',
  phoneMasked: '010-****-5519',
  generation: null,
  feeStatus: 'NONE',
  ...overrides,
});

const LEADER = member(1, '김회장', '22000001', { role: 'LEADER' });
const OFFICER = member(2, '한지유', '22350218', { role: 'OFFICER', major: '실용음악과', grade: 'JUNIOR' });
const ON_LEAVE = member(3, '오세린', '22240871', { grade: 'ON_LEAVE', feeStatus: 'UNPAID', phoneMasked: '010-****-3380' });
const GRADUATE = member(4, '서유진', '21910238', { grade: 'GRADUATED', major: '경영학과', phoneMasked: '010-****-4471' });
const SAME_NAME_A = member(5, '정하늘', '22410142');
const SAME_NAME_B = member(6, '정하늘', '22410377', { phoneMasked: '010-****-8264' });
const NO_PHONE = member(7, '최나은', '22610284', { phoneMasked: null, grade: 'FRESHMAN' });

let myRole: ManagedClub['myRole'] = 'LEADER';
let roster: ClubMember[] = [];
let rosterCheck: RosterCheckStatus = PENDING;

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  myRole = 'LEADER';
  roster = [LEADER, OFFICER, ON_LEAVE, GRADUATE, SAME_NAME_A, SAME_NAME_B, NO_PHONE];
  rosterCheck = PENDING;
  server.use(
    http.get('*/leader/clubs/me/managed', () =>
      ok([{ clubId: CLUB_ID, clubName: '두잉 밴드', logoUrl: null, myRole, centralClub: true, activeRecruitmentCount: 0 }]),
    ),
    http.get(MEMBERS_URL, () => ok(roster)),
    http.get(STATUS_URL, () => ok(rosterCheck)),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

// 상태 조회는 훅이 재시도를 직접 정해(한 번) retry: false 가 닿지 않는다 — 기다리는 시간만 없앤다.
const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });

/** 부원 관리를 보고 온 것처럼 옛 명단과 점검 상태가 캐시에 있다. */
function clientWithOldRoster(queryClient = newQueryClient()) {
  queryClient.setQueryData(clubQueryKeys.members(CLUB_ID), roster);
  queryClient.setQueryData(clubQueryKeys.rosterCheck(CLUB_ID), PENDING);
  return queryClient;
}

function renderPage(queryClient = newQueryClient()) {
  // use(params) 가 동기적으로 값을 꺼내도록 태깅한 thenable 을 넘긴다(members-page.test.tsx 와 같다).
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RosterCheckPage params={params} />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return { queryClient, user: userEvent.setup() };
}

const group = (name: RegExp) => screen.findByRole('region', { name });
const rowsOf = (region: HTMLElement) => within(region).getAllByRole('listitem');
const checkboxOf = (studentId: string) => screen.findByRole('checkbox', { name: new RegExp(studentId) });
const finishButton = () => screen.queryByRole('button', { name: /점검 끝내기$/ });

describe('부원 명단 점검 화면', () => {
  it('졸업생·휴학생이 먼저 묶음에 오고 회장은 없다', async () => {
    renderPage();

    const [graduateRow, onLeaveRow, ...restOfFirst] = rowsOf(await group(/^먼저 확인해 보세요 2$/));
    expect(graduateRow).toHaveTextContent(/서유진.*졸업생/);
    expect(onLeaveRow).toHaveTextContent(/오세린.*휴학생.*회비 미납/);
    expect(restOfFirst).toEqual([]);

    const otherRows = rowsOf(await group(/^나머지 부원 4$/));
    expect(otherRows.map((row) => within(row).getByText(/^\d{8}$/).textContent)).toEqual([
      OFFICER.studentId, SAME_NAME_A.studentId, SAME_NAME_B.studentId, NO_PHONE.studentId,
    ]);
    expect(otherRows[0]).toHaveTextContent(/한지유.*임원.*실용음악과 · 3학년/);
    expect(screen.queryByText(LEADER.name)).not.toBeInTheDocument();
    expect(screen.getByText('2027학년도 1학기')).toBeInTheDocument();
  });

  it('먼저 묶음이 비면 제목도 없다', async () => {
    roster = [LEADER, SAME_NAME_A];
    renderPage();

    await group(/^나머지 부원 1$/);
    expect(screen.queryByText(/먼저 확인해 보세요/)).not.toBeInTheDocument();
    expect(screen.queryByText('졸업생·휴학생')).not.toBeInTheDocument();
  });

  it('이름·학과가 같은 두 사람 중 하나만 체크된다', async () => {
    const { user } = renderPage();

    await user.click(await checkboxOf(SAME_NAME_B.studentId));

    expect(await checkboxOf(SAME_NAME_B.studentId)).toBeChecked();
    expect(await checkboxOf(SAME_NAME_A.studentId)).not.toBeChecked();
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(1);
  });

  it('줄 어디를 눌러도 그 사람이 골라지고, 버튼은 고른 인원을 말한다', async () => {
    const { user } = renderPage();
    await checkboxOf(GRADUATE.studentId);
    // 미리 골라 두지 않는다 — 휴학 중에도 활동할 수 있다.
    expect(screen.queryAllByRole('checkbox', { checked: true })).toEqual([]);
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);

    await user.click(screen.getByText(GRADUATE.name));
    await user.click(screen.getByText(ON_LEAVE.studentId));
    expect(finishButton()).toHaveAccessibleName('2명 탈퇴 처리하고 점검 끝내기');

    await user.click(screen.getByText(GRADUATE.name));
    await user.click(screen.getByText(ON_LEAVE.studentId));
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
  });

  it('학번과 가린 전화번호가 보인다', async () => {
    renderPage();

    const [graduateRow] = rowsOf(await group(/^먼저 확인해 보세요/));
    expect(graduateRow).toHaveTextContent('경영학과 · 21910238');
    expect(graduateRow).toHaveTextContent('010-****-4471 · 2025.03.10 가입');
  });

  it('전화번호가 없으면 그 칸을 비우고 가입일만 보인다', async () => {
    roster = [LEADER, NO_PHONE];
    renderPage();

    const [noPhoneRow] = rowsOf(await group(/^나머지 부원/));
    expect(noPhoneRow).toHaveTextContent(/22610284 2025\.03\.10 가입$/);
  });

  it('모바일에서는 가입일의 날짜를 감춘다', async () => {
    roster = [LEADER, SAME_NAME_A];
    renderPage();

    await group(/^나머지 부원/);
    expect(screen.getByText('.10')).toHaveClass('max-md:hidden');
  });

  it('임원 화면에는 체크박스가 없고 안내 문구가 있다', async () => {
    myRole = 'OFFICER';
    const { queryClient } = renderPage();

    expect(
      await screen.findByText('그만둔 부원이 있으면 회장에게 알려 주세요. 탈퇴 처리는 회장만 할 수 있어요.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryClient.getQueryData(clubQueryKeys.managed())).toBeDefined());
    expect(rowsOf(await group(/^나머지 부원/))).toHaveLength(4);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
  });

  it('고르던 중 회장이 아니게 되면 고른 것이 없는 것으로 본다', async () => {
    const { queryClient, user } = renderPage();
    await user.click(await checkboxOf(GRADUATE.studentId));

    myRole = 'OFFICER';
    await act(() => queryClient.invalidateQueries({ queryKey: clubQueryKeys.managed() }));

    await waitFor(() => expect(screen.queryByRole('checkbox')).not.toBeInTheDocument());
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
  });

  it('고른 사람이 명단에서 빠지면 버튼의 인원에서도 빠진다', async () => {
    const { queryClient, user } = renderPage();
    await user.click(await checkboxOf(GRADUATE.studentId));
    await user.click(await checkboxOf(ON_LEAVE.studentId));

    roster = roster.filter((each) => each.memberId !== GRADUATE.memberId);
    await act(() => queryClient.invalidateQueries({ queryKey: clubQueryKeys.members(CLUB_ID) }));

    await waitFor(() => expect(finishButton()).toHaveAccessibleName('1명 탈퇴 처리하고 점검 끝내기'));
  });

  it.each([
    ['명단', MEMBERS_URL],
    ['상태', STATUS_URL],
  ])('%s 500 이면 다시 시도만 있고 끝내기 버튼이 없다가, 다시 받으면 명단을 보인다', async (_target, failingUrl) => {
    server.use(http.get(failingUrl, serverError));
    const { user } = renderPage();

    expect(await screen.findByText(LOAD_FAILURE)).toBeInTheDocument();
    expect(finishButton()).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText('지금은 점검할 것이 없어요.')).not.toBeInTheDocument();

    server.use(http.get(MEMBERS_URL, () => ok(roster)), http.get(STATUS_URL, () => ok(rosterCheck)));
    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(await checkboxOf(GRADUATE.studentId)).toBeInTheDocument();
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
    expect(screen.queryByText(LOAD_FAILURE)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '부원 명단 점검' })).toHaveFocus());
  });

  it('둘 다 실패해도 안내는 하나고, 한 번 누르면 둘 다 다시 받는다', async () => {
    server.use(http.get(MEMBERS_URL, serverError), http.get(STATUS_URL, serverError));
    const { queryClient, user } = renderPage();
    await waitFor(() => {
      expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.status).toBe('error');
      expect(queryClient.getQueryState(clubQueryKeys.rosterCheck(CLUB_ID))?.status).toBe('error');
    });

    server.use(http.get(MEMBERS_URL, () => ok(roster)), http.get(STATUS_URL, () => ok(rosterCheck)));
    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(await checkboxOf(GRADUATE.studentId)).toBeInTheDocument();
  });

  it('pending=false 면 "지금은 점검할 것이 없어요."와 부원 관리 링크', async () => {
    rosterCheck = CLOSED;
    renderPage();

    expect(await screen.findByText('지금은 점검할 것이 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '부원 관리' })).toHaveAttribute('href', `/manage/clubs/${CLUB_ID}/members`);
    expect(finishButton()).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('옛 캐시가 pending=false 여도 다시 받은 값이 true 면 명단을 보인다', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubQueryKeys.rosterCheck(CLUB_ID), CLOSED);
    renderPage(queryClient);
    expect(screen.getByText('지금은 점검할 것이 없어요.')).toBeInTheDocument();

    expect(await checkboxOf(GRADUATE.studentId)).toBeInTheDocument();
    expect(screen.queryByText('지금은 점검할 것이 없어요.')).not.toBeInTheDocument();
  });

  it('옛 캐시가 pending=false 인데 다시 받지 못하면 점검할 것이 없다고 하지 않는다', async () => {
    server.use(http.get(STATUS_URL, serverError));
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubQueryKeys.rosterCheck(CLUB_ID), CLOSED);
    renderPage(queryClient);

    expect(await screen.findByText(LOAD_FAILURE)).toBeInTheDocument();
    expect(screen.queryByText('지금은 점검할 것이 없어요.')).not.toBeInTheDocument();
  });

  it.each([
    ['상태가 pending=false 로 바뀌어도', () => ok(CLOSED)],
    ['상태를 다시 받지 못해도', serverError],
  ])('고르는 중 %s 선택이 남는다', async (_change, respond) => {
    const { queryClient, user } = renderPage();
    await user.click(await checkboxOf(GRADUATE.studentId));

    server.use(http.get(STATUS_URL, respond));
    await act(() => queryClient.refetchQueries({ queryKey: clubQueryKeys.rosterCheck(CLUB_ID) }));

    expect(await checkboxOf(GRADUATE.studentId)).toBeChecked();
    expect(finishButton()).toHaveAccessibleName('1명 탈퇴 처리하고 점검 끝내기');
    expect(screen.getByText('2027학년도 1학기')).toBeInTheDocument();
  });

  it('옛 명단이 캐시에 있어도 다시 받은 명단으로만 연다', async () => {
    const queryClient = clientWithOldRoster();
    let sendRoster = () => {};
    const isRosterReady = new Promise<void>((resolve) => { sendRoster = resolve; });
    server.use(
      http.get(MEMBERS_URL, async () => {
        await isRosterReady;
        return ok([LEADER, SAME_NAME_A]);
      }),
    );
    renderPage(queryClient);

    expect(await screen.findByRole('status', { name: '부원 명단 불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(finishButton()).not.toBeInTheDocument();

    sendRoster();
    expect(await checkboxOf(SAME_NAME_A.studentId)).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('옛 명단이 캐시에 있는데 다시 받지 못하면 열지 않고, 다시 시도해 받으면 연다', async () => {
    server.use(http.get(MEMBERS_URL, serverError));
    const { user } = renderPage(clientWithOldRoster());

    expect(await screen.findByText(LOAD_FAILURE)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(finishButton()).not.toBeInTheDocument();

    server.use(http.get(MEMBERS_URL, () => ok(roster)));
    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(await checkboxOf(GRADUATE.studentId)).toBeInTheDocument();
    expect(screen.queryByText(LOAD_FAILURE)).not.toBeInTheDocument();
  });

  it('탭이 가려져 다시 받기가 멈춰 있는 동안에도 옛 명단을 열지 않는다', async () => {
    server.use(http.get(MEMBERS_URL, serverError));
    const queryClient = clientWithOldRoster(
      new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0 } } }),
    );
    focusManager.setFocused(false);
    try {
      renderPage(queryClient);
      await waitFor(() =>
        expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.fetchStatus).toBe('paused'),
      );
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(finishButton()).not.toBeInTheDocument();
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it('방금 받은 명단이 캐시에 있으면 기다리지 않고 바로 연다', () => {
    renderPage(clientWithOldRoster(new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })));

    expect(screen.getByText(GRADUATE.name)).toBeInTheDocument();
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
  });

  it('연 뒤에는 명단을 다시 받지 못해도 명단과 선택이 남는다', async () => {
    const { queryClient, user } = renderPage();
    await user.click(await checkboxOf(GRADUATE.studentId));

    server.use(http.get(MEMBERS_URL, serverError));
    await act(() => queryClient.refetchQueries({ queryKey: clubQueryKeys.members(CLUB_ID) }));

    expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.status).toBe('error');
    expect(await checkboxOf(GRADUATE.studentId)).toBeChecked();
    expect(finishButton()).toHaveAccessibleName('1명 탈퇴 처리하고 점검 끝내기');
    expect(screen.queryByText(LOAD_FAILURE)).not.toBeInTheDocument();
  });

  it('연 뒤 명단이 캐시에서 지워지고 다시 받지 못하면 빈 명단으로 끝낼 수 없다', async () => {
    const { queryClient } = renderPage();
    await checkboxOf(GRADUATE.studentId);

    server.use(http.get(MEMBERS_URL, serverError));
    await act(() => queryClient.resetQueries({ queryKey: clubQueryKeys.members(CLUB_ID) }));

    expect(await screen.findByText(LOAD_FAILURE)).toBeInTheDocument();
    expect(finishButton()).not.toBeInTheDocument();
  });

  it('고른 인원을 화면 낭독기에 알리고, 보이는 문구는 겹쳐 읽지 않게 한다', async () => {
    const { user } = renderPage();
    await checkboxOf(GRADUATE.studentId);
    const liveRegion = screen.getByRole('region', { name: '명단 점검 작업' }).querySelector('[aria-live="polite"]');
    expect(liveRegion).toBeEmptyDOMElement();

    await user.click(await checkboxOf(GRADUATE.studentId));
    await user.click(await checkboxOf(ON_LEAVE.studentId));

    expect(liveRegion).toHaveTextContent(/^2명 선택$/);
    expect(screen.getAllByText('2명 선택').filter((text) => text !== liveRegion)).toEqual([
      expect.objectContaining({ ariaHidden: 'true' }),
    ]);
  });
});
