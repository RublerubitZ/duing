import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';
import type { ManagedClub, RosterCheckStatus } from '@duing/types';

vi.mock('next/link', () => ({
  default: ({ children, ...linkProps }: React.ComponentPropsWithoutRef<'a'>) => <a {...linkProps}>{children}</a>,
}));

import { ActionItemsCard } from '@/app/manage/_components/dashboard/ActionItemsCard';

const CLUB_ID = 10;
const CLUB_URL = `*/clubs/${CLUB_ID}`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const ok = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const fail = (status: number, message: string) => HttpResponse.json({ ok: false, message, data: null }, { status });

const PENDING: RosterCheckStatus = { pending: true, semesterYear: 2027, semesterTerm: 1, endsOn: '2027-03-14' };
const CLOSED: RosterCheckStatus = { pending: false, semesterYear: null, semesterTerm: null, endsOn: null };

let myRole: ManagedClub['myRole'] = 'LEADER';
let rosterCheck: RosterCheckStatus = PENDING;
let sentBodies: unknown[] = [];
/** 기록 요청의 응답 — 서버 상태도 여기서 바꾼다. */
let respondToRecord: () => Response = () => new HttpResponse(null, { status: 204 });

const server = setupServer(
  http.get('*/leader/clubs/me/managed', () =>
    ok([{ clubId: CLUB_ID, clubName: '두잉 밴드', logoUrl: null, myRole, centralClub: true, activeRecruitmentCount: 0 }]),
  ),
  http.get(`${CLUB_URL}/recruitments`, () => ok([])),
  http.get(`${CLUB_URL}/join-requests`, () => ok([])),
  http.get(`*/leader/clubs/${CLUB_ID}/fee-bills/summary`, () =>
    ok({ totalBilled: 0, totalPaid: 0, outstanding: 0, collectionRate: 0, billCount: 0, pendingCount: 0, partialPaidCount: 0, overdueCount: 0, paidCount: 0 }),
  ),
  http.get(`*/leader/clubs/${CLUB_ID}/bank-matching`, () => ok({ enabled: false })),
  http.get(`${CLUB_URL}/facility-bookings`, () => ok([])),
  http.get(`${CLUB_URL}/roster-check`, () => ok(rosterCheck)),
  http.put(`${CLUB_URL}/roster-check`, async ({ request }) => {
    sentBodies.push(await request.json());
    return respondToRecord();
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  myRole = 'LEADER';
  rosterCheck = PENDING;
  sentBodies = [];
  respondToRecord = () => {
    rosterCheck = CLOSED;
    return new HttpResponse(null, { status: 204 });
  };
});
afterAll(() => server.close());

async function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ActionItemsCard clubId={CLUB_ID} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  const link = await screen.findByRole('link', { name: /부원 명단 점검/ });
  await waitFor(() => expect(queryClient.getQueryData(clubQueryKeys.managed())).toBeDefined());
  return { queryClient, link, user: userEvent.setup() };
}

async function openConfirm() {
  const card = await renderCard();
  const skipButton = await screen.findByRole('button', { name: '이번 학기 안 보기' });
  await card.user.click(skipButton);
  const dialog = await screen.findByRole('dialog', { name: '2027학년도 1학기 명단 점검을 안 볼까요?' });
  return { ...card, skipButton, dialog, confirmButton: within(dialog).getByRole('button', { name: '안 보기' }) };
}

const cardHeading = () => screen.getByRole('heading', { level: 2, name: '처리 필요 업무' });

describe('RosterCheckTaskRow', () => {
  it('회장에게 학기·마감과 함께 점검 화면으로 가는 링크 하나와 안 보기 버튼을 보인다', async () => {
    const { link } = await renderCard();

    expect(await screen.findByRole('button', { name: '이번 학기 안 보기' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toEqual([link]);
    expect(link).toHaveAttribute('href', `/manage/clubs/${CLUB_ID}/members/check`);
    expect(within(link).getByText('2027학년도 1학기 · 3월 14일까지')).toBeInTheDocument();
    // 링크의 누르는 영역이 줄 전체를 덮어야 어디를 눌러도 열린다.
    expect(link).toHaveClass('after:absolute', 'after:inset-0');
    expect(link.closest('li')).toHaveClass('relative');
  });

  it('링크 이름에 점검하기가 들어가고, 보이는 점검하기는 따로 읽히지 않는다', async () => {
    const { link } = await renderCard();

    expect(link).toHaveAccessibleName(/부원 명단 점검.*점검하기/);
    const visibleAction = screen.getByText('점검하기', { ignore: '.sr-only' });
    expect(visibleAction.closest('a')).toBeNull();
    expect(visibleAction).toHaveAttribute('aria-hidden', 'true');
  });

  it('임원에게는 안 보기 버튼이 없다', async () => {
    myRole = 'OFFICER';
    await renderCard();

    expect(screen.getByText('점검하기', { ignore: '.sr-only' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '이번 학기 안 보기' })).not.toBeInTheDocument();
  });

  it('안 보기 버튼이 링크 안에 있지 않고, 줄 전체를 덮는 링크 위에 있다', async () => {
    await renderCard();

    const skipButton = await screen.findByRole('button', { name: '이번 학기 안 보기' });
    expect(skipButton.closest('a')).toBeNull();
    expect(skipButton).toHaveClass('relative', 'z-10', 'min-h-11');
  });

  it('임원에게도 안 보인다고 알리고, 취소하면 보내지 않고 누른 버튼으로 돌아온다', async () => {
    const { user, dialog, confirmButton, skipButton } = await openConfirm();

    expect(dialog).toHaveAccessibleDescription(
      '임원에게도 안 보여요. 2학기 점검 때 다시 알려 드려요. 부원 정리는 부원 관리에서 언제든 할 수 있어요.',
    );
    expect(confirmButton).toHaveClass('btn-primary');

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(skipButton).toHaveFocus());
    expect(sentBodies).toEqual([]);
  });

  it('2학기 점검이면 확인 창이 1학기 점검 때 다시 알린다고 한다', async () => {
    rosterCheck = { pending: true, semesterYear: 2027, semesterTerm: 2, endsOn: '2027-09-14' };
    const { user } = await renderCard();

    await user.click(await screen.findByRole('button', { name: '이번 학기 안 보기' }));

    expect(await screen.findByRole('dialog', { name: '2027학년도 2학기 명단 점검을 안 볼까요?' })).toHaveAccessibleDescription(
      /1학기 점검 때 다시 알려 드려요\./,
    );
  });

  it('확인하면 SKIPPED 를 보내고 줄이 사라지며, 초점은 카드 제목으로 간다', async () => {
    const { user, dialog, link, confirmButton } = await openConfirm();

    await user.click(confirmButton);

    await waitFor(() => expect(link).not.toBeInTheDocument());
    expect(sentBodies).toEqual([{ semesterYear: 2027, semesterTerm: 1, result: 'SKIPPED' }]);
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByText('처리할 업무가 없어요')).toBeInTheDocument();
    await waitFor(() => expect(cardHeading()).toHaveFocus());
  });

  it('실패하면 창에 오류가 남고, 또 실패하면 새로 알리며, 다시 열면 지워져 있다', async () => {
    respondToRecord = () => fail(500, '일시적인 오류가 발생했습니다.');
    const { user, dialog, link, confirmButton, skipButton } = await openConfirm();

    await user.click(confirmButton);
    const firstAlert = await within(dialog).findByRole('alert');
    expect(firstAlert).toHaveTextContent('일시적인 오류가 발생했습니다.');
    expect(link).toBeInTheDocument();

    await user.click(confirmButton);
    await waitFor(() => expect(sentBodies).toHaveLength(2));
    await waitFor(() => expect(firstAlert).not.toBeInTheDocument());
    await within(dialog).findByRole('alert');

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(skipButton).toHaveFocus());
    await user.click(skipButton);
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('회장이 아니게 돼 403 이면 까닭은 창에 남고 안 보기 버튼이 사라지며, 닫으면 초점이 카드 제목으로 간다', async () => {
    respondToRecord = () => {
      myRole = 'OFFICER';
      return fail(403, '회장만 할 수 있습니다.');
    };
    const { user, dialog, link, confirmButton, skipButton } = await openConfirm();

    await user.click(confirmButton);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('회장만 할 수 있습니다.');
    await waitFor(() => expect(skipButton).not.toBeInTheDocument());
    expect(link).toBeInTheDocument();
    expect(confirmButton).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(cardHeading()).toHaveFocus());
  });

  it('창을 연 사이 다른 운영진이 점검을 끝내 줄이 사라져도 초점이 카드 제목으로 간다', async () => {
    const { queryClient, dialog, link } = await openConfirm();

    rosterCheck = CLOSED;
    await act(() => queryClient.invalidateQueries({ queryKey: clubQueryKeys.rosterCheck(CLUB_ID) }));

    await waitFor(() => expect(link).not.toBeInTheDocument());
    expect(dialog).not.toBeInTheDocument();
    await waitFor(() => expect(cardHeading()).toHaveFocus());
  });
});
