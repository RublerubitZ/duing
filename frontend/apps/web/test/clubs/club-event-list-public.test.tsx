import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
        <MembershipProvider membership={membership(canPostEvent)}>{page}</MembershipProvider>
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

  it('상세를 받는 동안 수정을 한 번 더 눌러도 창이 열린다', async () => {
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
    renderPage(<ClubMemberEventsPage />);
    const rows = await screen.findAllByRole('listitem');
    await userEvent.dblClick(within(rows[0]!).getByRole('button', { name: '수정' }));
    releaseDetail();

    expect(await publicSwitch()).toBeChecked();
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
