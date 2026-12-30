import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';
import type { ClubDetail, ClubMember, ClubPhoto, RecruitmentSummary } from '@duing/types';

// 대시보드 카드·머리말은 각자 여러 API 를 부른다 — 이 파일은 준비 목록이 놓이는 자리만 본다.
vi.mock('@/app/manage/_components/dashboard/DashboardCardGrid', () => ({
  DashboardCardGrid: () => <div data-testid="dashboard-cards" />,
}));
vi.mock('@/app/manage/_components/dashboard/DashboardHeadline', () => ({ DashboardHeadline: () => null }));

import { ClubSetupCard } from '@/app/manage/_components/dashboard/ClubSetupCard';
import ClubManagePage from '@/app/manage/clubs/[clubId]/page';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { applyClubDetail } from '../apply/apply-club.data';

const CLUB_ID = 7;
const BASE_PATH = `/manage/clubs/${CLUB_ID}`;
const RECRUITMENTS_URL = `*/clubs/${CLUB_ID}/recruitments`;
const DETAIL_URL = `*/clubs/${CLUB_ID}`;
const PHOTOS_URL = `*/clubs/${CLUB_ID}/photos`;
const MEMBERS_URL = `*/clubs/${CLUB_ID}/members`;

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failure = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

const photo: ClubPhoto = { id: 1, storageKey: 'photos/1.jpg', caption: null, width: 100, height: 100, displayOrder: 0 };

function member(memberId: number): ClubMember {
  return {
    memberId,
    userId: memberId,
    name: `부원${memberId}`,
    studentId: `2020000${memberId}`,
    role: memberId === 1 ? 'LEADER' : 'MEMBER',
    joinedAt: '2026-03-02T00:00:00Z',
    major: '컴퓨터공학과',
    grade: 'JUNIOR',
    phoneMasked: null,
    generation: null,
    feeStatus: 'NONE',
  };
}

const closedRecruitment: RecruitmentSummary = {
  id: 42,
  clubId: CLUB_ID,
  clubName: '두잉',
  title: '2026 봄 모집',
  startDate: '2026-04-01',
  endDate: '2026-04-30',
  capacity: 10,
  status: 'CLOSED',
  displayStatus: 'CLOSED',
  effectivelyOpen: false,
  applicationMode: 'SELF',
  externalFormUrl: null,
  useInterview: false,
  targetRole: 'MEMBER',
  closedAt: '2026-04-30T00:00:00Z',
};

let detail: ClubDetail;
let photos: ClubPhoto[];
let members: ClubMember[];
let recruitments: RecruitmentSummary[];
/** 서버가 받은 요청의 경로 끝 — 부르지 않아야 할 조회를 세는 데 쓴다. */
let requestedPaths: string[] = [];
let resizeTo: (width: number) => void = () => {};

function stubWidth(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return width >= Number(/\(min-width: (\d+)px\)/.exec(query)?.[1]);
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  resizeTo = (nextWidth) => {
    width = nextWidth;
    listeners.forEach((listener) => listener());
  };
}

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  detail = { ...applyClubDetail, id: CLUB_ID, tagline: '매주 코딩하는 동아리', description: '<p>함께 만들어요</p>', logoUrl: 'https://cdn.test/logo.png' };
  photos = [];
  members = [member(1)];
  recruitments = [];
  requestedPaths = [];
  stubWidth(390);
  server.use(
    http.get(RECRUITMENTS_URL, () => json(recruitments)),
    http.get(DETAIL_URL, () => json(detail)),
    http.get(PHOTOS_URL, () => json(photos)),
    http.get(MEMBERS_URL, () => json(members)),
  );
  server.events.on('request:start', ({ request }) => {
    requestedPaths.push(new URL(request.url).pathname.replace('/api/v1', ''));
  });
});
afterEach(() => {
  server.events.removeAllListeners();
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </ApiClientProvider>,
  );
  return { container, queryClient };
}
const renderCard = () => renderWithProviders(<ClubSetupCard clubId={CLUB_ID} />);

const heading = () => screen.queryByRole('heading', { level: 2, name: '동아리 준비하기' });
const row = (name: string) => screen.getByRole('link', { name: new RegExp(name) });
const isDone = (name: string) => within(row(name)).queryByText('끝남') !== null;
const loadingRows = () => screen.queryByRole('status', { name: '동아리 준비 목록 불러오는 중' });

async function renderLoadedCard() {
  const rendered = renderCard();
  await screen.findByText(/^\d \/ 5$/);
  return rendered;
}

/** 모집 목록 말고는 아무 조회도 나가지 않았는지 본다. */
function expectNoSetupRequests() {
  expect(requestedPaths.filter((path) => path !== `/clubs/${CLUB_ID}/recruitments`)).toEqual([]);
}

describe('동아리 준비 목록 — 모바일, 모집 0개', () => {
  it('다섯 줄과 끝난 수를 보이고, 줄마다 그 일을 하는 화면으로 간다', async () => {
    await renderLoadedCard();

    expect(heading()).toBeInTheDocument();
    expect(screen.getByText('2 / 5')).toBeInTheDocument();
    expect(screen.getByText('2 / 5')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('5개 중 2개 끝남')).toBeInTheDocument();
    expect(screen.getByText('모집을 만들면 이 카드는 사라집니다')).toBeInTheDocument();

    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `${BASE_PATH}/info`,
      `${BASE_PATH}/info`,
      `${BASE_PATH}/photos`,
      `${BASE_PATH}/members`,
      `${BASE_PATH}/recruitments/new`,
    ]);
    // 줄 전체가 링크이고 44px 보다 낮아지지 않는다.
    links.forEach((link) => expect(link).toHaveClass('min-h-[60px]'));

    expect(row('동아리 소개 쓰기')).toHaveTextContent('동아리 목록과 상세에 보입니다');
    expect(row('로고 올리기')).toHaveTextContent('목록에서 눈에 띄게 합니다');
    expect(row('활동 사진 올리기')).toHaveTextContent('지원자가 가장 먼저 봅니다');
    expect(row('부원 초대하기')).toHaveTextContent('링크를 단체방에 보내면 됩니다');
    expect(row('모집 만들기')).toHaveTextContent('지원서와 면접까지 두잉에서 받습니다');

    expect(isDone('동아리 소개 쓰기')).toBe(true);
    expect(isDone('로고 올리기')).toBe(true);
    expect(isDone('활동 사진 올리기')).toBe(false);
    expect(isDone('부원 초대하기')).toBe(false);
    expect(isDone('모집 만들기')).toBe(false);
  });

  it('로고가 없으면 끝나지 않았다', async () => {
    detail = { ...detail, logoUrl: null };
    await renderLoadedCard();
    expect(isDone('로고 올리기')).toBe(false);
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
  });

  it('활동 사진은 상세가 아니라 활동 사진 조회로 판정한다', async () => {
    detail = { ...detail, photos: [] };
    photos = [photo];
    await renderLoadedCard();
    expect(isDone('활동 사진 올리기')).toBe(true);
  });

  it.each([
    [1, false],
    [2, true],
  ])('부원 명단이 회장을 넣어 %s명이면 부원 초대 끝남 = %s', async (memberCount, expected) => {
    members = Array.from({ length: memberCount }, (_, index) => member(index + 1));
    await renderLoadedCard();
    expect(isDone('부원 초대하기')).toBe(expected);
  });

  it.each([
    ['소개 글만 있음', null, '<p>함께 만들어요</p>', '한 줄 소개가 아직 없습니다'],
    ['한 줄 소개가 공백뿐', '   ', '<p>함께 만들어요</p>', '한 줄 소개가 아직 없습니다'],
    ['한 줄 소개만 있음', '매주 코딩하는 동아리', null, '소개 글이 아직 없습니다'],
    ['소개 글이 공백뿐', '매주 코딩하는 동아리', ' \n ', '소개 글이 아직 없습니다'],
    // 소개 글은 에디터가 HTML 로 저장한다 — 글자 앞뒤만 자르면 빈 문단이 '있음'이 된다.
    ['소개 글이 빈 문단뿐', '매주 코딩하는 동아리', '<p> &nbsp;</p>', '소개 글이 아직 없습니다'],
    ['둘 다 없음', null, null, '동아리 목록과 상세에 보입니다'],
  ])('%s → 소개 쓰기는 안 끝났고 무엇이 없는지 알린다', async (_case, tagline, description, expectedText) => {
    detail = { ...detail, tagline, description };
    await renderLoadedCard();
    expect(isDone('동아리 소개 쓰기')).toBe(false);
    expect(row('동아리 소개 쓰기')).toHaveTextContent(expectedText);
  });

  it('상세·사진·명단을 받는 동안 제목과 자리표시를 먼저 보인다', async () => {
    let releaseMembers = () => {};
    const membersHeld = new Promise<void>((resolve) => {
      releaseMembers = resolve;
    });
    server.use(
      http.get(MEMBERS_URL, async () => {
        await membersHeld;
        return json(members);
      }),
    );
    renderCard();

    expect(await screen.findByRole('heading', { level: 2, name: '동아리 준비하기' })).toBeInTheDocument();
    expect(loadingRows()?.children).toHaveLength(5);
    expect(screen.queryByText(/\/ 5/)).not.toBeInTheDocument();
    // 높이를 맞추려고 깔아 둔 줄은 눈·낭독·누름 어디에도 나오지 않는다(visibility: hidden).
    expect(screen.getByRole('list')).toHaveClass('invisible');

    releaseMembers();
    expect(await screen.findByText('2 / 5')).toBeInTheDocument();
    expect(screen.getByRole('list')).not.toHaveClass('invisible');
    expect(loadingRows()).not.toBeInTheDocument();
  });

  it('대시보드에서 카드 묶음보다 앞에 놓인다', async () => {
    server.use(
      http.get('*/leader/clubs/me/managed', () => json([])),
      http.get(`*/clubs/${CLUB_ID}/promotion-requests/latest`, () => json(null)),
    );
    const paramsValue = { clubId: String(CLUB_ID) };
    const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
    renderWithProviders(
      <ToastProvider>
        <ClubManagePage params={params} />
      </ToastProvider>,
    );

    const setupHeading = await screen.findByRole('heading', { level: 2, name: '동아리 준비하기' });
    const cards = screen.getByTestId('dashboard-cards');
    expect(setupHeading.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('동아리 준비 목록 — 보이지 않을 때', () => {
  it('모집이 하나라도 있으면(닫힌 것 포함) 없고, 상세·사진·명단을 부르지 않는다', async () => {
    recruitments = [closedRecruitment];
    const { container, queryClient } = renderCard();
    await waitFor(() =>
      expect(queryClient.getQueryState(clubQueryKeys.recruitments(CLUB_ID))?.status).toBe('success'),
    );
    expect(container).toBeEmptyDOMElement();
    expectNoSetupRequests();
  });

  it('PC 폭이면 없고, 아무것도 부르지 않는다', async () => {
    stubWidth(768);
    const { container } = renderCard();
    await act(async () => {
      await delay(20);
    });
    expect(container).toBeEmptyDOMElement();
    expect(requestedPaths).toEqual([]);
  });

  it('폰을 돌려 폭이 768px 을 넘으면 사라지고, 되돌리면 다시 나온다', async () => {
    const { container } = await renderLoadedCard();
    act(() => resizeTo(844));
    expect(container).toBeEmptyDOMElement();
    act(() => resizeTo(390));
    expect(heading()).toBeInTheDocument();
  });

  it('모집 목록을 받는 동안에는 없다', async () => {
    server.use(
      http.get(RECRUITMENTS_URL, async () => {
        await delay('infinite');
        return json([]);
      }),
    );
    const { container } = renderCard();
    await waitFor(() => expect(requestedPaths).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
    expectNoSetupRequests();
  });

  it('모집 목록을 받지 못하면 없다', async () => {
    server.use(http.get(RECRUITMENTS_URL, failure));
    const { container, queryClient } = renderCard();
    await waitFor(() =>
      expect(queryClient.getQueryState(clubQueryKeys.recruitments(CLUB_ID))?.status).toBe('error'),
    );
    expect(container).toBeEmptyDOMElement();
    expectNoSetupRequests();
  });

  it.each([
    ['동아리 상세', DETAIL_URL],
    ['활동 사진', PHOTOS_URL],
    ['부원 명단', MEMBERS_URL],
  ])('%s 조회가 실패하면 카드를 걷고, 다시 받는 동안에도 자리표시로 돌아오지 않는다', async (_name, url) => {
    server.use(http.get(url, failure));
    const { container, queryClient } = renderCard();
    await screen.findByRole('heading', { level: 2, name: '동아리 준비하기' });
    await waitFor(() => expect(container).toBeEmptyDOMElement());

    // 아래 카드의 '다시 시도'나 창 전환으로 실패한 조회가 다시 나간다 — 그때마다 카드가 끼어들면 아래가 밀린다.
    let releaseRetry = () => {};
    const retryHeld = new Promise<void>((resolve) => {
      releaseRetry = resolve;
    });
    const requestCountBeforeRetry = requestedPaths.length;
    server.use(
      http.get(url, async () => {
        await retryHeld;
        return failure();
      }),
    );
    let refetching: Promise<void> = Promise.resolve();
    act(() => {
      refetching = queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.status === 'error' });
    });
    await waitFor(() => expect(requestedPaths.length).toBeGreaterThan(requestCountBeforeRetry));
    expect(container).toBeEmptyDOMElement();

    await act(async () => {
      releaseRetry();
      await refetching;
    });
    expect(container).toBeEmptyDOMElement();
  });
});
