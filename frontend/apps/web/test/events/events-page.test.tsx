import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { GlobalEventCard, ManagedClub, PublicClubEventCard } from '@duing/types';

vi.mock('next/navigation', () => ({ usePathname: () => '/events', useSelectedLayoutSegment: () => null }));
const operator = vi.hoisted((): { managedClubs: unknown[] } => ({ managedClubs: [] }));
vi.mock('@/app/calendar/_lib/useOperatorAccess', () => ({ useOperatorAccess: () => operator }));

import { EventsPage } from '@/app/events/_pages/EventsPage';

const BASE = 'http://localhost:8080/api/v1';
const publicEvent = (id: number, title: string, startAt: string, endAt: string): PublicClubEventCard => ({
  id, clubId: 7, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title, startAt, endAt,
  location: '학생회관 소극장', posterImageUrl: `https://files.duings.com/event/${id}.jpg`,
});
const pastEvents = Array.from({ length: 8 }, (_, index) =>
  publicEvent(100 + index, `지난 공연 ${index + 1}`, `2027-02-0${8 - index}T18:00:00`, `2027-02-0${8 - index}T20:00:00`),
);
const fair: GlobalEventCard = {
  id: 1, title: '동아리 박람회', startAt: '2027-03-20T10:00:00', endAt: '2027-03-20T17:00:00', location: '중앙광장', category: 'FAIR', coverImageUrl: null,
};
const managedClub = (clubId: number, clubName: string): ManagedClub => ({
  clubId, clubName, logoUrl: null, myRole: 'LEADER', centralClub: false, activeRecruitmentCount: 0,
});

let publicEvents: PublicClubEventCard[] = [];
let globalEvents: GlobalEventCard[] = [];
let requestedWindows: string[] = [];
const envelope = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const server = setupServer(
  http.get(`${BASE}/public-events`, ({ request }) => {
    requestedWindows.push(new URL(request.url).search);
    return envelope(publicEvents);
  }),
  http.get(`${BASE}/global-events`, ({ request }) => {
    requestedWindows.push(new URL(request.url).search);
    return envelope(globalEvents);
  }),
  http.get(`${BASE}/global-events/1`, () => envelope({ ...fair, description: '부스 40곳이 열려요', linkUrl: null })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-10T12:00:00+09:00') });
  publicEvents = [
    publicEvent(5, '정기공연', '2027-03-13T18:00:00', '2027-03-13T20:00:00'),
    publicEvent(6, '봄 사진전', '2027-03-09T10:00:00', '2027-03-12T18:00:00'),
    ...pastEvents,
  ];
  globalEvents = [fair, { ...fair, id: 2, title: '축제 부스 신청 마감', category: 'APPLICATION' }];
  requestedWindows = [];
  operator.managedClubs = [];
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={createApiClient({ baseUrl: BASE })}>
        <EventsPage />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

const section = async (name: string) => {
  const heading = await screen.findByRole('heading', { level: 2, name });
  const element = heading.closest('section');
  if (!element) throw new Error(`${name} 칸이 없다`);
  return within(element);
};

describe('/events — 행사 목록', () => {
  it('동아리 행사와 총동연 행사를 한 줄로 섞고, 신청 마감은 뺀다', async () => {
    renderPage();
    const upcoming = await section('다가오는 행사');

    expect(upcoming.getAllByRole('listitem').map((card) => card.textContent)).toEqual([
      expect.stringMatching(/^진행 중봄 사진전소리터/),
      expect.stringMatching(/^D-3정기공연소리터/),
      expect.stringMatching(/^총동연D-10동아리 박람회총동연/),
    ]);
    expect(upcoming.getByRole('link', { name: /정기공연/ })).toHaveAttribute('href', '/events/5');
    expect(screen.queryByText('축제 부스 신청 마감')).not.toBeInTheDocument();
  });

  it('두 조회에 같은 기간을 보낸다 — 총동연 쪽 기본값은 30일이라 지난 행사가 빠진다', async () => {
    renderPage();
    await section('다가오는 행사');
    expect(requestedWindows).toEqual(['?from=2026-09-11&to=2027-09-06', '?from=2026-09-11&to=2027-09-06']);
  });

  it('지난 행사는 6개만 보이고 더 보기로 이어진다', async () => {
    renderPage();
    const past = await section('지난 행사');
    expect(past.getAllByRole('listitem')).toHaveLength(6);

    await userEvent.click(past.getByRole('button', { name: '더 보기' }));

    expect(past.getAllByRole('listitem')).toHaveLength(8);
    expect(past.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it('다가오는 행사가 없으면 알리고 지난 행사를 이어서 보여 준다', async () => {
    publicEvents = pastEvents;
    globalEvents = [];
    renderPage();

    expect(await screen.findByText('지금 예정된 행사가 없어요')).toBeInTheDocument();
    expect((await section('지난 행사')).getAllByRole('listitem')).toHaveLength(6);
  });

  it('총동연 행사를 누르면 상세 창이 열린다', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /동아리 박람회/ }));

    expect(await screen.findByRole('dialog', { name: '동아리 박람회' })).toBeInTheDocument();
    expect(await screen.findByText('부스 40곳이 열려요')).toBeInTheDocument();
  });

  it('동아리 행사 조회만 실패했고 받은 행사가 없으면, 없다고 말하지 않고 다시 시도를 준다', async () => {
    server.use(http.get(`${BASE}/public-events`, () => new HttpResponse(null, { status: 400 })));
    globalEvents = [];
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('행사를 모두 불러오지 못했어요');
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByText('지금 예정된 행사가 없어요')).not.toBeInTheDocument();
  });

  it('다시 받는 동안 받은 행사와 누른 버튼이 남고, 성공하면 제목이 초점을 받는다', async () => {
    globalEvents = [fair];
    let publicRequestCount = 0;
    let finishRetry = () => {};
    const retryHeld = new Promise<void>((resolve) => {
      finishRetry = resolve;
    });
    server.use(
      http.get(`${BASE}/public-events`, async () => {
        publicRequestCount += 1;
        if (publicRequestCount === 1) return new HttpResponse(null, { status: 400 });
        await retryHeld;
        return envelope(publicEvents);
      }),
    );
    renderPage();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    expect(screen.getByRole('button', { name: /동아리 박람회/ })).toBeInTheDocument();

    await userEvent.click(retryButton);
    await waitFor(() => expect(publicRequestCount).toBe(2));

    expect(screen.getByRole('button', { name: /동아리 박람회/ })).toBeInTheDocument();
    const busyButton = screen.getByRole('button', { name: '다시 불러오는 중' });
    expect(busyButton).toHaveFocus();
    expect(busyButton).toHaveAttribute('aria-disabled', 'true');

    finishRetry();

    expect(await screen.findByRole('link', { name: /정기공연/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '행사' })).toHaveFocus();
  });
});

describe('/events — 행사 올리기', () => {
  it('운영하는 동아리가 없으면 보이지 않는다', async () => {
    renderPage();
    await section('다가오는 행사');
    expect(screen.queryByText('행사 올리기')).not.toBeInTheDocument();
  });

  it('하나면 바로 그 동아리의 작성 창으로 간다', () => {
    operator.managedClubs = [managedClub(7, '소리터')];
    renderPage();
    expect(screen.getByRole('link', { name: '행사 올리기' })).toHaveAttribute('href', '/clubs/7/member/events?compose=public');
  });

  it('여럿이면 동아리를 고른다', async () => {
    operator.managedClubs = [managedClub(7, '소리터'), managedClub(8, '빛모음')];
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: '행사 올리기' }));

    const dialog = within(await screen.findByRole('dialog', { name: '어느 동아리 행사인가요?' }));
    expect(dialog.getByRole('link', { name: '빛모음' })).toHaveAttribute('href', '/clubs/8/member/events?compose=public');
  });
});
