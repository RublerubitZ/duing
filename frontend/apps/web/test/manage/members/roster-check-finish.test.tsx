import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, NETWORK_ERROR_MESSAGE } from '@duing/api';
import { ApiClientProvider, clubQueryKeys, useManagedClubsQuery } from '@duing/hooks';
import type { ClubMember, ManagedClub } from '@duing/types';

const pushSpy = vi.fn();
vi.mock('@/app/_lib/useGuardedRouter', () => ({ useGuardedRouter: () => ({ push: pushSpy }) }));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ManageGuard } from '@/app/manage/_components/ManageGuard';
import RosterCheckPage from '@/app/manage/clubs/[clubId]/members/check/page';

const CLUB_ID = 7;
const HOME = `/manage/clubs/${CLUB_ID}`;
const MEMBERS_URL = `*/clubs/${CLUB_ID}/members`;
const MEMBER_URL = `${MEMBERS_URL}/:memberId`;
const CHECK_URL = `*/clubs/${CLUB_ID}/roster-check`;
const FINISH_NONE = '모두 맞아요, 점검 끝내기';
const DONE_TOAST = '명단 점검을 끝냈어요.';
const REFUSED = '탈퇴 처리하지 못했어요.';
const UNKNOWN = '처리됐는지 확인하지 못했어요. 연결을 확인하고 다시 눌러 주세요.';
const UNFINISHED_TOAST = '명단 점검을 끝내지 못했어요.';
const STOPPED_TOAST = '회장 권한이 없어져 탈퇴 처리를 멈췄어요.';
const NO_PERMISSION = '이 동아리의 운영 권한이 없습니다.';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const ok = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failWith = (status: number, message: string, code?: string) =>
  HttpResponse.json({ ok: false, message, data: null, code }, { status });
const noContent = () => new HttpResponse(null, { status: 204 });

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
const GRADUATE = member(4, '서유진', '21910238', { grade: 'GRADUATED', role: 'OFFICER' });
const ON_LEAVE = member(3, '오세린', '22240871', { grade: 'ON_LEAVE', feeStatus: 'UNPAID' });
const PLAIN = member(5, '정하늘', '22410142');

let myRole: ManagedClub['myRole'] | null = 'LEADER';
let roster: ClubMember[] = [];
/** 서버가 받은 순서대로 — 'DELETE 4', 'DONE'. */
let requests: string[] = [];
let recordBodies: unknown[] = [];

const removeFromRoster = (memberId: number) => {
  roster = roster.filter((each) => each.memberId !== memberId);
};

type Respond = () => Response | Promise<Response>;
/** 그 사람의 탈퇴 요청만 다르게 답한다. 나머지는 명단에서 빼고 204. */
const onRemove = (responses: Record<number, Respond>) =>
  server.use(
    http.delete(MEMBER_URL, async ({ params }) => {
      const memberId = Number(params.memberId);
      requests.push(`DELETE ${memberId}`);
      const respond = responses[memberId];
      if (respond) return respond();
      removeFromRoster(memberId);
      return noContent();
    }),
  );
const onRecord = (respond: Respond) =>
  server.use(
    http.put(CHECK_URL, async ({ request }) => {
      requests.push('DONE');
      recordBodies.push(await request.json());
      return respond();
    }),
  );

/** 풀어 줄 때까지 응답을 붙잡는다. */
function holdResponse() {
  let release = () => {};
  const isReleased = new Promise<void>((resolve) => { release = resolve; });
  return { isReleased, release: () => release() };
}

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  myRole = 'LEADER';
  roster = [LEADER, ON_LEAVE, GRADUATE, PLAIN];
  requests = [];
  recordBodies = [];
  pushSpy.mockReset();
  server.use(
    http.get('*/leader/clubs/me/managed', () =>
      ok([
        ...(myRole
          ? [{ clubId: CLUB_ID, clubName: '두잉 밴드', logoUrl: null, myRole, centralClub: true, activeRecruitmentCount: 0 }]
          : []),
        { clubId: 99, clubName: '다른 동아리', logoUrl: null, myRole: 'OFFICER', centralClub: true, activeRecruitmentCount: 0 },
      ]),
    ),
    http.get(MEMBERS_URL, () => ok(roster)),
    http.get(CHECK_URL, () => ok({ pending: true, semesterYear: 2027, semesterTerm: 1, endsOn: '2027-03-14' })),
  );
  onRemove({});
  onRecord(noContent);
});
afterEach(() => {
  vi.restoreAllMocks();
  server.resetHandlers();
});
afterAll(() => server.close());

/** 콘솔 레이아웃처럼 운영 권한 가드 안에 화면을 둔다. */
function GuardedCheckPage() {
  const { data: managedClubs, isLoading, refetch } = useManagedClubsQuery();
  const paramsValue = { clubId: String(CLUB_ID) };
  // use(params) 가 동기적으로 값을 꺼내도록 태깅한 thenable 을 넘긴다(roster-check-page.test.tsx 와 같다).
  const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
  return (
    <ManageGuard managedClubs={managedClubs} currentClubId={CLUB_ID} isLoading={isLoading} isRetrying={false} onRetry={() => void refetch()}>
      <RosterCheckPage params={params} />
    </ManageGuard>
  );
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  const tree = (isOnPage: boolean) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{isOnPage ? <GuardedCheckPage /> : <p>다른 화면</p>}</ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>
  );
  const { rerender } = render(tree(true));
  return { user: userEvent.setup(), queryClient, leavePage: () => rerender(tree(false)) };
}

type User = ReturnType<typeof userEvent.setup>;
const checkboxOf = (target: ClubMember) => screen.findByRole('checkbox', { name: new RegExp(target.studentId) });
// 확인 창이 떠 있으면 뒤 화면의 버튼은 접근성 이름이 비므로 글자로 찾는다.
const finishButton = () =>
  screen.getByText(/^(모두 맞아요,|\d+명 탈퇴 처리하고) 점검 끝내기$/, { selector: 'button' });
const liveRegion = () => document.querySelector('[data-bottom-bar] [aria-live="polite"]');
const removeDialog = (count: number) => screen.findByRole('dialog', { name: `${count}명을 탈퇴 처리할까요?` });

async function openRemoveDialog(user: User, targets: ClubMember[]) {
  for (const target of targets) {
    const checkbox = await checkboxOf(target);
    if (!(checkbox instanceof HTMLInputElement && checkbox.checked)) await user.click(checkbox);
  }
  await user.click(finishButton());
  return removeDialog(targets.length);
}
async function removeAndFinish(user: User, targets: ClubMember[]) {
  const dialog = await openRemoveDialog(user, targets);
  await user.click(within(dialog).getByRole('button', { name: '탈퇴 처리' }));
}
// 잠긴 동안에도 누른 버튼의 초점이 남게 disabled 가 아니라 aria-disabled 로 잠근다.
const expectFinishLocked = () => {
  expect(finishButton()).toHaveAttribute('aria-disabled', 'true');
  expect(finishButton()).toBeEnabled();
};
const waitUntilSettled = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(finishButton()).not.toHaveAttribute('aria-disabled');
  });
const failureNotice = () => screen.findByRole('alert');

describe('부원 명단 점검 끝내기 — 고른 부원 탈퇴 처리', () => {
  it('2명을 고르면 확인 창에 이름·학번·표시가 나오고, 확인하면 DELETE 2번 뒤 DONE, 홈으로 간다', async () => {
    const { user } = renderPage();

    const dialog = await openRemoveDialog(user, [ON_LEAVE, GRADUATE]);
    const [graduateRow, onLeaveRow, ...otherRows] = within(dialog).getAllByRole('listitem');
    expect(graduateRow).toHaveTextContent(/서유진.*21910238.*임원.*졸업생/);
    expect(onLeaveRow).toHaveTextContent(/오세린.*22240871.*휴학생.*회비 미납/);
    expect(otherRows).toEqual([]);
    expect(dialog).toHaveAccessibleDescription(
      '되돌릴 수 없어요. 다시 들어오려면 새로 가입해야 해요. 미납 회비 청구는 그대로 남아요.',
    );
    expect(requests).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: '탈퇴 처리' }));

    expect(await screen.findByText('명단 점검을 끝냈어요. 2명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3', 'DONE']);
    expect(recordBodies).toEqual([{ semesterYear: 2027, semesterTerm: 1, result: 'DONE' }]);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('확인 창에서 취소하면 아무도 처리하지 않고 고른 사람이 그대로 남는다', async () => {
    const { user } = renderPage();

    const dialog = await openRemoveDialog(user, [GRADUATE]);
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    await waitUntilSettled();
    expect(requests).toEqual([]);
    expect(await checkboxOf(GRADUATE)).toBeChecked();
    expect(finishButton()).toHaveFocus();
  });

  it('한 명이 500 이면 DONE 을 보내지 않고 그 사람만 체크된 채 이름·학번·이유가 보인다', async () => {
    onRemove({ [GRADUATE.memberId]: () => failWith(500, '잠시 후 다시 시도해주세요.') });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    const notice = await failureNotice();
    expect(within(notice).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      '서유진 21910238 · 잠시 후 다시 시도해주세요.',
    ]);
    await waitUntilSettled();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3']);
    expect(screen.getAllByRole('checkbox', { checked: true })).toEqual([await checkboxOf(GRADUATE)]);
    expect(screen.queryByText(ON_LEAVE.name)).not.toBeInTheDocument();
    expect(finishButton()).toHaveAccessibleName('1명 탈퇴 처리하고 점검 끝내기');
    // 안내가 목록 위에 있어 아래 버튼을 누른 사람에게 보이도록 초점을 옮긴다.
    await waitFor(() => expect(notice).toHaveFocus());
    expect(pushSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(new RegExp(DONE_TOAST))).not.toBeInTheDocument();
    // 화면 안내로 충분하다 — 토스트는 화면을 떠났을 때만.
    expect(screen.queryByText(new RegExp(UNFINISHED_TOAST))).not.toBeInTheDocument();
  });

  it('404 는 성공으로 세고 명단을 다시 받는다', async () => {
    let rosterRequestCount = 0;
    server.use(
      http.get(MEMBERS_URL, () => {
        rosterRequestCount += 1;
        return ok(roster);
      }),
    );
    onRemove({ [GRADUATE.memberId]: () => failWith(404, '동아리 멤버를 찾을 수 없습니다.') });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(rosterRequestCount).toBe(2);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('응답만 끊겼고 다시 받은 명단에 그 사람이 없으면 처리된 것으로 세고 실패 안내 없이 끝난다', async () => {
    onRemove({
      [GRADUATE.memberId]: () => {
        removeFromRoster(GRADUATE.memberId);
        return HttpResponse.error();
      },
    });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 2명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3', 'DONE']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('응답이 끊기고 명단 재조회도 실패하면 남아 있다가, 다시 누르면 404 를 성공으로 보고 끝난다', async () => {
    onRemove({ [GRADUATE.memberId]: () => HttpResponse.error() });
    const { user } = renderPage();
    await checkboxOf(GRADUATE);
    server.use(http.get(MEMBERS_URL, () => failWith(500, '서버 오류')));

    await removeAndFinish(user, [GRADUATE]);

    // 탈퇴됐는지 알 수 없다 — 못 했다고 단정하지 않는다.
    expect((await failureNotice()).textContent).toBe(`1명은 ${UNKNOWN}서유진 21910238 · ${NETWORK_ERROR_MESSAGE}`);
    await waitUntilSettled();
    expect(await checkboxOf(GRADUATE)).toBeChecked();
    expect(requests).toEqual(['DELETE 4']);

    removeFromRoster(GRADUATE.memberId);
    server.use(http.get(MEMBERS_URL, () => ok(roster)));
    onRemove({ [GRADUATE.memberId]: () => failWith(404, '동아리 멤버를 찾을 수 없습니다.') });
    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DELETE 4', 'DONE']);
  });

  it('서버가 거절한 사람은 명단 재조회가 실패해도 처리하지 못했다고 한다', async () => {
    onRemove({ [GRADUATE.memberId]: () => failWith(409, '지금은 탈퇴 처리할 수 없습니다.') });
    const { user } = renderPage();
    await checkboxOf(GRADUATE);
    server.use(http.get(MEMBERS_URL, () => failWith(500, '서버 오류')));

    await removeAndFinish(user, [GRADUATE]);

    expect((await failureNotice()).textContent).toBe(`1명을 ${REFUSED}서유진 21910238 · 지금은 탈퇴 처리할 수 없습니다.`);
  });

  it('거절한 사람과 결과를 모르는 사람(연결 끊김·5xx)이 섞이면 한 안내에 나눠 적는다', async () => {
    onRemove({
      [GRADUATE.memberId]: () => HttpResponse.error(),
      [ON_LEAVE.memberId]: () => failWith(409, '지금은 탈퇴 처리할 수 없습니다.'),
      [PLAIN.memberId]: () => failWith(502, '잠시 후 다시 시도해주세요.'),
    });
    const { user } = renderPage();
    await checkboxOf(GRADUATE);
    server.use(http.get(MEMBERS_URL, () => HttpResponse.error()));

    await removeAndFinish(user, [GRADUATE, ON_LEAVE, PLAIN]);

    expect((await failureNotice()).textContent).toBe(
      `1명을 ${REFUSED}오세린 22240871 · 지금은 탈퇴 처리할 수 없습니다.` +
        `2명은 ${UNKNOWN}서유진 21910238 · ${NETWORK_ERROR_MESSAGE}정하늘 22410142 · 잠시 후 다시 시도해주세요.`,
    );
    await waitUntilSettled();
    expect(finishButton()).toHaveAccessibleName('3명 탈퇴 처리하고 점검 끝내기');
  });

  it('응답이 끊겨도 다시 받은 명단에 그 사람이 남아 있으면 처리하지 못했다고 한다', async () => {
    onRemove({ [GRADUATE.memberId]: () => HttpResponse.error() });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect((await failureNotice()).textContent).toBe(`1명을 ${REFUSED}서유진 21910238 · ${NETWORK_ERROR_MESSAGE}`);
  });

  it('한 명이 실패한 뒤 다시 눌러 끝내면 완료 문구의 인원은 두 번을 합한 값이다', async () => {
    onRemove({ [GRADUATE.memberId]: () => failWith(500, '서버 오류') });
    const { user } = renderPage();
    await removeAndFinish(user, [GRADUATE, ON_LEAVE, PLAIN]);
    await failureNotice();
    await waitUntilSettled();

    onRemove({});
    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 3명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3', 'DELETE 5', 'DELETE 4', 'DONE']);
  });

  it('명단을 다시 받지 못해도 처리된 사람(204·404)은 명단에서 빠지고, 결과를 모르는 사람은 고른 채 남는다', async () => {
    onRemove({
      [ON_LEAVE.memberId]: () => HttpResponse.error(),
      [PLAIN.memberId]: () => failWith(404, '동아리 멤버를 찾을 수 없습니다.'),
    });
    const { user, queryClient } = renderPage();
    await checkboxOf(GRADUATE);
    server.use(http.get(MEMBERS_URL, () => failWith(500, '서버 오류')));

    await removeAndFinish(user, [GRADUATE, ON_LEAVE, PLAIN]);

    expect(within(await failureNotice()).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      `오세린 22240871 · ${NETWORK_ERROR_MESSAGE}`,
    ]);
    await waitUntilSettled();
    expect(screen.queryByText(GRADUATE.name)).not.toBeInTheDocument();
    expect(screen.queryByText(PLAIN.name)).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { checked: true })).toEqual([await checkboxOf(ON_LEAVE)]);
    // 직접 고친 명단이다 — 부원 관리로 옮겨 가면 다시 받게 둔다.
    expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.isInvalidated).toBe(true);

    server.use(http.get(MEMBERS_URL, () => ok(roster)));
    onRemove({});
    await removeAndFinish(user, [ON_LEAVE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 3명을 탈퇴 처리했어요.')).toBeInTheDocument();
  });

  it('모두 처리된 뒤 명단 재조회와 DONE 이 함께 실패하면 처리된 사람은 빠지고 처리한 인원을 말한다', async () => {
    onRecord(() => HttpResponse.error());
    const { user } = renderPage();
    await checkboxOf(GRADUATE);
    server.use(http.get(MEMBERS_URL, () => HttpResponse.error()));

    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    expect((await failureNotice()).textContent).toBe(
      `2명은 탈퇴 처리됐어요. 점검을 끝내지 못했어요. ${NETWORK_ERROR_MESSAGE}`,
    );
    await waitUntilSettled();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3', 'DONE']);
    expect(screen.queryByText(GRADUATE.name)).not.toBeInTheDocument();
    expect(screen.queryByText(ON_LEAVE.name)).not.toBeInTheDocument();
    expect(screen.getByText(PLAIN.name)).toBeInTheDocument();
  });

  it('처리 중 명단이 줄어도 확인 창의 이름과 인원은 그대로다', async () => {
    const hold = holdResponse();
    onRemove({
      [ON_LEAVE.memberId]: async () => {
        await hold.isReleased;
        removeFromRoster(ON_LEAVE.memberId);
        return noContent();
      },
    });
    const { user } = renderPage();
    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    // 첫 사람이 뒤 명단에서 빠질 때까지 기다린다 — 창에만 남는다.
    await waitFor(() => expect(screen.getAllByText(GRADUATE.name)).toHaveLength(1));
    const dialog = await removeDialog(2);
    expect(within(dialog).getByText(GRADUATE.name)).toBeInTheDocument();
    expect(within(dialog).getByText(ON_LEAVE.name)).toBeInTheDocument();
    // 창이 떠 있어도 뒤의 알림 영역은 읽힌다 — 줄어드는 인원을 '1명 선택'으로 알리지 않는다.
    expect(liveRegion()).toBeEmptyDOMElement();

    hold.release();
    expect(await screen.findByText('명단 점검을 끝냈어요. 2명을 탈퇴 처리했어요.')).toBeInTheDocument();
  });

  it('처리 중에는 버튼·체크박스가 잠기고 두 번 눌러도 한 번만 처리된다', async () => {
    const hold = holdResponse();
    onRemove({
      [GRADUATE.memberId]: async () => {
        await hold.isReleased;
        removeFromRoster(GRADUATE.memberId);
        return noContent();
      },
    });
    const { user } = renderPage();
    const dialog = await openRemoveDialog(user, [GRADUATE]);
    const confirmButton = within(dialog).getByRole('button', { name: '탈퇴 처리' });

    await user.dblClick(confirmButton);

    expect(confirmButton).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeDisabled();
    expectFinishLocked();
    for (const checkbox of screen.getAllByRole('checkbox', { hidden: true })) expect(checkbox).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();

    hold.release();
    await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.');
    // 홈으로 옮겨 가는 동안에도 다시 누를 수 없다.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expectFinishLocked();
    await user.click(finishButton());
    expect(requests).toEqual(['DELETE 4', 'DONE']);
  });

  it('처리 중 화면을 떠나면 끝난 뒤 이동하지 않는다', async () => {
    const hold = holdResponse();
    onRemove({
      [GRADUATE.memberId]: async () => {
        await hold.isReleased;
        removeFromRoster(GRADUATE.memberId);
        return noContent();
      },
    });
    const { user, leavePage } = renderPage();
    await removeAndFinish(user, [GRADUATE]);
    await waitFor(() => expect(requests).toEqual(['DELETE 4']));

    leavePage();
    hold.release();

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DONE']);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['일부가 실패하면', { onRemoveLast: () => failWith(500, '서버 오류'), onDone: noContent, count: 1 }],
    ['DONE 만 실패하면', { onRemoveLast: noContent, onDone: () => failWith(500, '서버 오류'), count: 2 }],
  ])('처리 중 화면을 떠난 뒤 %s 처리한 인원을 토스트로 한 번 알린다', async (_case, { onRemoveLast, onDone, count }) => {
    const hold = holdResponse();
    onRemove({
      [ON_LEAVE.memberId]: async () => {
        await hold.isReleased;
        const response = onRemoveLast();
        if (response.ok) removeFromRoster(ON_LEAVE.memberId);
        return response;
      },
    });
    onRecord(onDone);
    const { user, leavePage } = renderPage();
    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);
    await waitFor(() => expect(requests).toEqual(['DELETE 4', 'DELETE 3']));

    leavePage();
    hold.release();

    expect(await screen.findAllByText(`${UNFINISHED_TOAST} ${count}명은 탈퇴 처리됐어요.`)).toHaveLength(1);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('처리 중 화면을 떠난 뒤 아무도 처리하지 못했으면 토스트를 띄우지 않는다', async () => {
    const hold = holdResponse();
    let rosterRequestCount = 0;
    server.use(
      http.get(MEMBERS_URL, () => {
        rosterRequestCount += 1;
        return ok(roster);
      }),
    );
    onRemove({
      [GRADUATE.memberId]: async () => {
        await hold.isReleased;
        return failWith(500, '서버 오류');
      },
    });
    const { user, queryClient, leavePage } = renderPage();
    await removeAndFinish(user, [GRADUATE]);
    await waitFor(() => expect(requests).toEqual(['DELETE 4']));

    leavePage();
    hold.release();

    await waitFor(() => expect(rosterRequestCount).toBe(2));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByText(new RegExp(UNFINISHED_TOAST))).not.toBeInTheDocument();
  });
});

describe('부원 명단 점검 끝내기 — 도중에 회장이 아니게 될 때', () => {
  const FORBIDDEN = '해당 동아리의 회장만 가능한 작업입니다.';

  it('두 번째에서 403 이고 임원이 됐으면 세 번째 요청을 보내지 않고, 토스트가 한 번 뜨며 임원 화면이 된다', async () => {
    onRemove({
      [ON_LEAVE.memberId]: () => {
        myRole = 'OFFICER';
        return failWith(403, FORBIDDEN);
      },
    });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE, ON_LEAVE, PLAIN]);

    expect(await screen.findAllByText(`${STOPPED_TOAST} 1명은 처리됐어요.`)).toHaveLength(1);
    await waitUntilSettled();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3']);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
    expect(screen.queryByText(new RegExp(FORBIDDEN))).not.toBeInTheDocument();
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('회장이 아니게 됐다가 다시 회장이 돼도 고른 사람이 되살아나지 않는다', async () => {
    onRemove({
      [GRADUATE.memberId]: () => {
        myRole = 'OFFICER';
        return failWith(403, FORBIDDEN);
      },
    });
    const { user } = renderPage();
    await removeAndFinish(user, [GRADUATE]);
    // 한 명도 처리하지 못했으면 인원 문장은 뺀다.
    await screen.findByText(STOPPED_TOAST);
    await waitUntilSettled();

    // 임원으로 끝내려다 받은 403 뒤에 다시 회장으로 돌아온다.
    myRole = 'LEADER';
    onRecord(() => failWith(403, FORBIDDEN));
    await user.click(finishButton());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '점검 끝내기' }));

    expect(await screen.findAllByRole('checkbox', { hidden: true })).toHaveLength(3);
    expect(screen.queryAllByRole('checkbox', { checked: true, hidden: true })).toEqual([]);
  });

  it('운영진이 아니게 됐으면 권한 안내로 바뀌어도 토스트가 남는다', async () => {
    onRemove({
      [ON_LEAVE.memberId]: () => {
        myRole = null;
        server.use(http.get(MEMBERS_URL, () => failWith(403, FORBIDDEN)));
        return failWith(403, FORBIDDEN);
      },
    });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    expect(await screen.findByText(NO_PERMISSION)).toBeInTheDocument();
    expect(await screen.findByText(`${STOPPED_TOAST} 1명은 처리됐어요.`)).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DELETE 3']);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('처리 중 화면을 떠난 뒤 회장이 아니게 됐으면 멈췄다는 토스트만 뜬다', async () => {
    const hold = holdResponse();
    onRemove({
      [ON_LEAVE.memberId]: async () => {
        await hold.isReleased;
        myRole = 'OFFICER';
        return failWith(403, FORBIDDEN);
      },
    });
    const { user, leavePage } = renderPage();
    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);
    await waitFor(() => expect(requests).toEqual(['DELETE 4', 'DELETE 3']));

    leavePage();
    hold.release();

    expect(await screen.findByText(`${STOPPED_TOAST} 1명은 처리됐어요.`)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(UNFINISHED_TOAST))).not.toBeInTheDocument();
  });

  it('DONE 의 403 도 같다', async () => {
    onRecord(() => {
      myRole = null;
      return failWith(403, FORBIDDEN);
    });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText(NO_PERMISSION)).toBeInTheDocument();
    expect(await screen.findByText(`${STOPPED_TOAST} 1명은 처리됐어요.`)).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DONE']);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['여전히 회장인 403 은', () => {}],
    ['운영 동아리 목록을 다시 받지 못한 403 은 회장 권한이 없어졌다고 하지 않고', () =>
      server.use(http.get('*/leader/clubs/me/managed', () => failWith(500, '서버 오류')))],
  ])('%s 서버 문구를 보이고 남은 사람은 보내지 않는다', async (_case, prepare) => {
    onRemove({
      [GRADUATE.memberId]: () => {
        prepare();
        return failWith(403, '운영 종료된 동아리입니다.');
      },
    });
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE, ON_LEAVE]);

    const rows = within(await failureNotice()).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      '서유진 21910238 · 운영 종료된 동아리입니다.',
      '오세린 22240871 · 운영 종료된 동아리입니다.',
    ]);
    await waitUntilSettled();
    expect(requests).toEqual(['DELETE 4']);
    expect(finishButton()).toHaveAccessibleName('2명 탈퇴 처리하고 점검 끝내기');
    expect(screen.queryByText(new RegExp(STOPPED_TOAST))).not.toBeInTheDocument();
  });

  it('여전히 회장인데 DONE 이 403 이면 서버 문구를 보인다', async () => {
    onRecord(() => failWith(403, '운영 종료된 동아리입니다.'));
    const { user } = renderPage();
    await checkboxOf(GRADUATE);

    await user.click(finishButton());

    expect(await failureNotice()).toHaveTextContent('운영 종료된 동아리입니다.');
    expect(screen.queryByText(new RegExp(STOPPED_TOAST))).not.toBeInTheDocument();
    await waitUntilSettled();
  });
});

describe('부원 명단 점검 끝내기 — 기록', () => {
  it('탈퇴 뒤 DONE 만 실패하면 화면에 남고, 다시 누르면 처리한 인원을 말하며 끝난다', async () => {
    onRecord(() => failWith(500, '서버 오류'));
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect(await failureNotice()).toHaveTextContent('1명은 탈퇴 처리됐어요. 점검을 끝내지 못했어요. 서버 오류');
    await waitUntilSettled();
    expect(finishButton()).toHaveAccessibleName(FINISH_NONE);
    expect(finishButton()).toHaveAccessibleDescription('1명은 탈퇴 처리됐어요. 점검을 끝내지 못했어요. 서버 오류');
    expect(screen.queryByText(GRADUATE.name)).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(DONE_TOAST))).not.toBeInTheDocument();
    expect(pushSpy).not.toHaveBeenCalled();

    onRecord(noContent);
    await user.click(finishButton());

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DELETE 4', 'DONE', 'DONE']);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('회장이 0명으로 끝내다 실패하면 이유만 보이고, 누른 버튼에 초점이 남아 바로 다시 누를 수 있다', async () => {
    const hold = holdResponse();
    onRecord(async () => {
      await hold.isReleased;
      return failWith(500, '서버 오류');
    });
    const { user } = renderPage();
    await checkboxOf(GRADUATE);
    finishButton().focus();

    await user.keyboard('{Enter}');
    expectFinishLocked();
    hold.release();

    expect((await failureNotice()).textContent).toBe('점검을 끝내지 못했어요. 서버 오류');
    expect(finishButton()).toHaveFocus();
    onRecord(noContent);
    await user.keyboard('{Enter}');
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
    expect(requests).toEqual(['DONE', 'DONE']);
  });

  it.each([
    ['회장', 'LEADER'],
    ['임원', 'OFFICER'],
  ] as const)('%s이 끝낸 직후 연결이 끊겨 홈으로 못 가면 버튼이 풀리고, 다시 누르면 기록 없이 이동만 한다', async (_name, role) => {
    myRole = role;
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    onRecord(() => {
      onLine.mockReturnValue(false);
      return noContent();
    });
    const { user } = renderPage();
    await screen.findByText(GRADUATE.name);

    await user.click(finishButton());
    if (role === 'OFFICER') {
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '점검 끝내기' }));
    }

    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
    await waitUntilSettled();
    // 아직 오프라인이면 다시 눌러도 잠기지 않는다.
    await user.click(finishButton());
    await waitUntilSettled();

    onLine.mockReturnValue(true);
    pushSpy.mockReset();
    await user.click(finishButton());
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
    expectFinishLocked();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests).toEqual(['DONE']);
    expect(screen.getAllByText(DONE_TOAST)).toHaveLength(1);
  });

  it('끝낸 뒤 홈으로 못 간 채 사람을 더 골라 처리하면 끝냄을 다시 기록하지 않는다', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    onRecord(() => {
      onLine.mockReturnValue(false);
      return noContent();
    });
    const { user } = renderPage();
    await screen.findByText(GRADUATE.name);
    await user.click(finishButton());
    await screen.findByText(DONE_TOAST);
    await waitUntilSettled();
    onLine.mockReturnValue(true);
    pushSpy.mockReset();

    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(requests).toEqual(['DONE', 'DELETE 4']);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('점검 기간이 끝났다는 409(ROSTER_CHECK_CLOSED)면 홈으로 간다', async () => {
    onRecord(() => failWith(409, '지금은 명단을 점검하는 기간이 아닙니다.', 'ROSTER_CHECK_CLOSED'));
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect(await screen.findByText('명단 점검을 끝냈어요. 1명을 탈퇴 처리했어요.')).toBeInTheDocument();
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('다른 이유의 409 는 기록 실패로 알리고 화면에 남는다', async () => {
    onRecord(() => failWith(409, '다른 요청과 겹쳤습니다. 다시 시도해주세요.'));
    const { user } = renderPage();

    await removeAndFinish(user, [GRADUATE]);

    expect(await failureNotice()).toHaveTextContent('점검을 끝내지 못했어요. 다른 요청과 겹쳤습니다. 다시 시도해주세요.');
    expect(screen.queryByText(new RegExp(DONE_TOAST))).not.toBeInTheDocument();
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('회장 0명은 확인 창 없이 바로 끝나고, 처리 중에는 잠겨 두 번 눌러도 한 번만 기록한다', async () => {
    const hold = holdResponse();
    onRecord(async () => {
      await hold.isReleased;
      return noContent();
    });
    const { user } = renderPage();
    await checkboxOf(GRADUATE);

    await user.dblClick(finishButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expectFinishLocked();
    for (const checkbox of screen.getAllByRole('checkbox')) expect(checkbox).toBeDisabled();

    hold.release();
    // 처리한 사람이 없으면 앞 문장만 보인다.
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
    expect(requests).toEqual(['DONE']);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('임원이 끝내면 확인 창을 거친다', async () => {
    myRole = 'OFFICER';
    const { user } = renderPage();
    await screen.findByText(GRADUATE.name);

    await user.click(finishButton());

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleDescription(
      '회장의 할 일에서도 사라져요. 그만둔 부원이 있으면 끝내지 말고 회장에게 알려 주세요.',
    );
    expect(requests).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: '점검 끝내기' }));

    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
    expect(requests).toEqual(['DONE']);
    expect(pushSpy).toHaveBeenCalledExactlyOnceWith(HOME);
  });

  it('임원의 기록이 실패하면 확인 창이 열린 채 이유를 보이고 다시 누를 수 있다', async () => {
    myRole = 'OFFICER';
    onRecord(() => failWith(500, '서버 오류'));
    const { user } = renderPage();
    await screen.findByText(GRADUATE.name);

    await user.click(finishButton());
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '점검 끝내기' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('서버 오류');
    expect(screen.getAllByText(/서버 오류/)).toHaveLength(1);
    expect(pushSpy).not.toHaveBeenCalled();

    onRecord(noContent);
    await user.click(within(dialog).getByRole('button', { name: '점검 끝내기' }));
    expect(await screen.findByText(DONE_TOAST)).toBeInTheDocument();
  });
});
