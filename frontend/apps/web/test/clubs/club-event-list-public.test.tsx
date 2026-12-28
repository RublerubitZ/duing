import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubEventKeys } from '@duing/hooks';
import type { ClubEventCard, ClubEventDetail, MyClubMembership } from '@duing/types';

const navigation = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ clubId: '7', eventId: '1' }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/clubs/[clubId]/member/_components/MemberPageHeader', () => ({ MemberPageHeader: () => null }));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { MembershipProvider } from '@/app/clubs/[clubId]/member/_components/MembershipContext';
import { ClubMemberEventsPage } from '@/app/clubs/[clubId]/member/events/_pages/ClubMemberEventsPage';
import { ClubMemberEventDetailPage } from '@/app/clubs/[clubId]/member/events/[eventId]/_pages/ClubMemberEventDetailPage';

const card = (id: number, title: string, publicStatus: ClubEventCard['publicStatus']): ClubEventCard => ({
  id, title, startAt: '2027-03-10T18:00:00', endAt: '2027-03-10T20:00:00', location: '소극장', publicStatus,
});
const detail: ClubEventDetail = {
  id: 1, clubId: 7, title: '정기공연', description: '누구나 오세요',
  startAt: '2027-03-10T18:00:00', endAt: '2027-03-10T20:00:00', location: '소극장',
  createdBy: { id: 3, name: '김회장' }, createdAt: '2027-02-01T00:00:00Z', updatedAt: '2027-02-01T00:00:00Z',
  publicStatus: 'PUBLIC', posterImageUrl: 'https://files.duings.com/event/a.jpg', linkUrl: null,
  management: { isPublic: true, hiddenAt: null, hiddenReason: null, lastEditedAt: null, lastEditReason: null },
};
const envelope = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const server = setupServer(
  http.get('*/clubs/7', () => envelope({ id: 7, name: '두잉밴드' })),
  http.get('*/clubs/7/events', () => envelope([card(1, '정기공연', 'PUBLIC'), card(2, '내려간 공연', 'HIDDEN'), card(3, '부원 회의', 'PRIVATE')])),
  http.get('*/clubs/7/events/1', () => envelope(detail)),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  navigation.search = '';
  window.history.replaceState(null, '', '/clubs/7/member/events');
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const membership = (canPostEvent: boolean): MyClubMembership => ({
  role: canPostEvent ? 'LEADER' : 'MEMBER',
  joinedAt: '2026-03-01T00:00:00',
  permissions: {
    canPostNotice: canPostEvent, canEditNotice: canPostEvent, canDeleteNotice: canPostEvent,
    canPostEvent, canEditEvent: canPostEvent, canDeleteEvent: canPostEvent,
  },
});

const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderPage(page: React.ReactNode, canPostEvent = true, queryClient = createQueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <MembershipProvider membership={membership(canPostEvent)}>{page}</MembershipProvider>
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

const publicSwitch = () => screen.findByRole('switch', { name: '누구나 볼 수 있게 공개' });

describe('동아리 일정 목록 — 공개 상태', () => {
  it('공개한 일정과 총동연이 내린 일정에만 배지를 붙인다', async () => {
    renderPage(<ClubMemberEventsPage />);
    const rows = await screen.findAllByRole('listitem');

    expect(within(rows[0]!).getByText('공개')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('내림')).toBeInTheDocument();
    expect(within(rows[2]!).queryByText(/^(공개|내림)$/)).not.toBeInTheDocument();
  });

  it('공개 행사를 고치면 스위치와 포스터가 채워진 채 열린다', async () => {
    renderPage(<ClubMemberEventsPage />);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.click(within(rows[0]!).getByRole('button', { name: '수정' }));

    expect(await publicSwitch()).toBeChecked();
    expect(screen.getByRole('img', { name: '행사 포스터' })).toHaveAttribute('src', detail.posterImageUrl);
  });

  it('그사이 바뀐 행사는 캐시의 옛 상세가 아니라 새로 받은 값으로 수정 창을 연다', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData<ClubEventDetail>(clubEventKeys.detail(7, 1), {
      ...detail, title: '옛 제목', publicStatus: 'PRIVATE', posterImageUrl: null,
      management: { isPublic: false, hiddenAt: null, hiddenReason: null, lastEditedAt: null, lastEditReason: null },
    });
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.click(within(rows[0]!).getByRole('button', { name: '수정' }));

    expect(await publicSwitch()).toBeChecked();
    expect(screen.getByDisplayValue('정기공연')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('옛 제목')).not.toBeInTheDocument();
  });

  // 상세가 느리게 오는 동안을 만든다 — 돌려준 함수를 부르면 상세가 도착한다.
  const holdDetail = () => {
    let releaseDetail: () => void = () => {};
    const detailGate = new Promise<void>((resolve) => {
      releaseDetail = resolve;
    });
    server.use(
      http.get('*/clubs/7/events/1', async () => {
        await detailGate;
        return envelope(detail);
      }),
    );
    return releaseDetail;
  };

  it('상세를 받는 동안 수정을 한 번 더 눌러도 창이 열린다', async () => {
    const releaseDetail = holdDetail();
    renderPage(<ClubMemberEventsPage />);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.dblClick(within(rows[0]!).getByRole('button', { name: '수정' }));
    releaseDetail();

    expect(await publicSwitch()).toBeChecked();
  });

  const settle = async (queryClient: QueryClient) => {
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    // 조회 결과는 다음 타이머에 화면으로 온다 — 그려진 뒤를 본다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  };

  it('수정을 기다리는 동안 그 줄의 수정 버튼만 바쁨으로 알린다', async () => {
    const releaseDetail = holdDetail();
    renderPage(<ClubMemberEventsPage />);
    await screen.findAllByRole('listitem');
    const [firstEdit, secondEdit] = screen.getAllByRole('button', { name: '수정' });
    await userEvent.click(firstEdit!);

    expect(firstEdit).toHaveAttribute('aria-busy', 'true');
    expect(secondEdit).not.toHaveAttribute('aria-busy');
    releaseDetail();
    await publicSwitch();
    expect(firstEdit).not.toHaveAttribute('aria-busy');
  });

  it('수정을 기다리다 삭제를 누르면 지운 일정의 수정 창이 뜨지 않는다', async () => {
    const releaseDetail = holdDetail();
    let events = [card(1, '정기공연', 'PUBLIC'), card(2, '내려간 공연', 'HIDDEN')];
    server.use(
      http.get('*/clubs/7/events', () => envelope(events)),
      http.delete('*/clubs/7/events/1', () => {
        events = events.slice(1);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = createQueryClient();
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    const row = within((await screen.findAllByRole('listitem'))[0]!);
    await userEvent.click(row.getByRole('button', { name: '수정' }));
    await userEvent.click(row.getByRole('button', { name: '삭제' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: '일정을 삭제할까요?' })).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(screen.queryByText('정기공연')).not.toBeInTheDocument());
    releaseDetail();
    await settle(queryClient);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('수정을 기다리다 일정 추가를 누르면 작성 창만 뜬다', async () => {
    const releaseDetail = holdDetail();
    const queryClient = createQueryClient();
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.click(within(rows[0]!).getByRole('button', { name: '수정' }));
    await userEvent.click(screen.getByRole('button', { name: '일정 추가' }));
    releaseDetail();
    await settle(queryClient);

    expect(screen.getAllByRole('dialog').map((dialog) => dialog.getAttribute('aria-label'))).toEqual(['일정 추가']);
  });

  it.each([
    ['삭제', (row: HTMLElement) => within(row).getByRole('button', { name: '삭제' })],
    ['일정 추가', () => screen.getByRole('button', { name: '일정 추가' })],
    ['다른 일정의 수정', () => screen.getAllByRole('button', { name: '수정' })[1]!],
  ])('이미 열린 수정 창은 뒤의 %s 버튼이 키보드로 눌려도 적던 내용이 남는다', async (_label, findCoveredButton) => {
    const queryClient = createQueryClient();
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    const row = (await screen.findAllByRole('listitem'))[0]!;
    await userEvent.click(within(row).getByRole('button', { name: '수정' }));
    await userEvent.type(await screen.findByDisplayValue('정기공연'), ' 앙코르');
    act(() => findCoveredButton(row).focus());
    await userEvent.keyboard('{Enter}');
    await settle(queryClient);

    expect(screen.getByDisplayValue('정기공연 앙코르')).toBeInTheDocument();
  });

  it('상세를 받지 못하면 한 번 안내하고 목록을 다시 받으며, 다시 누르면 창이 열린다', async () => {
    let listRequests = 0;
    let detailRequests = 0;
    server.use(
      http.get('*/clubs/7/events', () => {
        listRequests += 1;
        return envelope([card(1, '정기공연', 'PUBLIC')]);
      }),
      http.get('*/clubs/7/events/1', () => {
        detailRequests += 1;
        return HttpResponse.json({ ok: false, message: '일정을 찾을 수 없습니다.', data: null }, { status: 404 });
      }),
    );
    const queryClient = createQueryClient();
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    await userEvent.click(await screen.findByRole('button', { name: '수정' }));

    expect(await screen.findAllByText('일정을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.')).toHaveLength(1);
    await waitFor(() => expect(listRequests).toBe(2));
    // 목록까지 다 받은 뒤에도 실패한 상세를 다시 부르지 않는다.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect({ listRequests, detailRequests }).toEqual({ listRequests: 2, detailRequests: 1 });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    server.use(http.get('*/clubs/7/events/1', () => envelope(detail)));
    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    expect(await publicSwitch()).toBeChecked();
  });

  it('수정 창이 열린 뒤 상세를 다시 받다 실패해도 적던 내용을 닫지 않는다', async () => {
    const queryClient = createQueryClient();
    renderPage(<ClubMemberEventsPage />, true, queryClient);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.click(within(rows[0]!).getByRole('button', { name: '수정' }));
    await userEvent.type(await screen.findByDisplayValue('정기공연'), ' 앙코르');

    server.use(http.get('*/clubs/7/events/1', () => new HttpResponse(null, { status: 404 })));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: clubEventKeys.detail(7, 1) });
      // 조회 결과는 다음 타이머에 화면으로 온다 — 실패가 그려진 뒤를 본다.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(queryClient.getQueryState(clubEventKeys.detail(7, 1))?.status).toBe('error');
    expect(screen.getByDisplayValue('정기공연 앙코르')).toBeInTheDocument();
  });

  it('?compose=public 으로 들어오면 공개가 켜진 작성 창을 열고 주소에서 그 값을 지운다', async () => {
    navigation.search = 'compose=public';
    window.history.replaceState(null, '', '/clubs/7/member/events?compose=public');
    renderPage(<ClubMemberEventsPage />);

    expect(await publicSwitch()).toBeChecked();
    expect(window.location.search).toBe('');
  });

  it('작성 권한이 없으면 그 주소로 들어와도 창을 열지 않는다', async () => {
    navigation.search = 'compose=public';
    window.history.replaceState(null, '', '/clubs/7/member/events?compose=public');
    renderPage(<ClubMemberEventsPage />, false);

    await screen.findAllByRole('listitem');
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('부원용 상세에서 공개 페이지로 갈 수 있다 — 포스터와 신청 링크는 거기에 있다', async () => {
    renderPage(<ClubMemberEventDetailPage />);
    expect(await screen.findByRole('link', { name: '공개 페이지에서 포스터·신청 링크 보기' })).toHaveAttribute('href', '/events/1');
  });
});
