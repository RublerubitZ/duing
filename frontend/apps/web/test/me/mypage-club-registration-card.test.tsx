import { act, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubRegistrationQueryKeys } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { MyClubRegistrationSummary, MyClubSummary, User } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/me',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  useSelectedLayoutSegment: () => null,
}));
// 화면 밖 관심(상단바·정보 확인 팝업·장식·대화상자) — 카드와 요청만 본다.
vi.mock('@/app/_components/HomeNav', () => ({ HomeNav: () => null }));
vi.mock('@/app/_components/ProfileCheckPrompt', () => ({ ProfileCheckPrompt: () => null }));
vi.mock('@/components/duing/Sparkle', () => ({ SparkleFull: () => null }));
vi.mock('@/app/_components/ProfileEditDialog', () => ({ ProfileEditDialog: () => null }));

import { ClubRegistrationCard } from '@/app/me/_components/ClubRegistrationCard';
import { MyPage } from '@/app/me/_pages/MyPage';

const BASE = 'http://localhost:8080/api/v1';
const REGISTRATION_PATH = '/api/v1/me/club-registration';
const PLACEHOLDER_TEST_ID = 'club-registration-card-placeholder';

const me: User = {
  id: 1,
  name: '이신청',
  studentId: '20240001',
  phone: '010-1234-5678',
  grade: 'FRESHMAN',
  role: 'STUDENT',
  college: 'IT_ENGINEERING',
  major: '컴퓨터정보공학부',
};

const joinedClub: MyClubSummary = {
  clubId: 1,
  clubName: '가입동아리1',
  logoUrl: null,
  status: 'ACTIVE',
  myRole: 'MEMBER',
  activeRecruitmentCount: 0,
  joinedAt: '2026-05-20T10:00:00Z',
};

function makeSummary(overrides: Partial<MyClubRegistrationSummary> = {}): MyClubRegistrationSummary {
  return {
    registrationId: 31,
    clubId: 77,
    clubName: '새싹코딩',
    centralClub: true,
    status: 'PENDING_APPROVAL',
    rejectionReason: null,
    submittedAt: '2026-12-28T01:00:00Z',
    reviewedAt: null,
    ...overrides,
  };
}

const ok = <T,>(data: T) => HttpResponse.json({ ok: true, data, message: null });
const emptyPage = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false };

/** 나간 API 경로 — 상세(명단 복호화) 조회를 부르지 않는지 본다. */
const requestedPaths: string[] = [];
const trackRequest = ({ request }: { request: Request }) => {
  requestedPaths.push(new URL(request.url).pathname);
};

const server = setupServer(
  http.get(`${BASE}/users/me`, () => ok(me)),
  http.get(`${BASE}/users/me/profile-check`, () => ok({ pending: false })),
  http.get(`${BASE}/users/me/applications`, () => ok([])),
  http.get(`${BASE}/me/clubs`, () => ok([joinedClub])),
  http.get(`${BASE}/me/favorites`, () => ok(emptyPage)),
  http.get(`${BASE}/me/federation-inquiries`, () => ok({ ...emptyPage, size: 3 })),
  http.get(`${BASE}/me/club-registration`, () => ok(makeSummary())),
);
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  server.events.on('request:start', trackRequest);
});
beforeEach(() => {
  act(() => useAuthStore.setState({ status: 'authenticated' }));
});
afterEach(() => {
  server.resetHandlers();
  requestedPaths.length = 0;
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => {
  server.events.removeListener('request:start', trackRequest);
  server.close();
});

function renderMyPage() {
  // 요약 훅은 자기 retry(5xx 1회 재시도)를 쓴다 — 기본 1초 대기 없이 바로 다시 묻게 해 실패가 끝난 상태까지 기다릴 수 있게 한다.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <MyPage />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('MyPage — 동아리 등록 신청 카드', () => {
  it('심사 중 요약이면 카드 링크 둘째 줄에 동아리 이름·상태를 그리고, 상세(명단 복호화) 조회는 부르지 않는다', async () => {
    renderMyPage();

    // 둘째 줄은 상태 색이다(시안) — 심사 중은 총동연 '승인 대기' 배지와 같은 warm-deep.
    expect(await screen.findByText('새싹코딩 · 심사 중')).toHaveClass('text-warm-deep');
    expect(screen.getByRole('link', { name: /동아리 등록 신청/ })).toHaveAttribute('href', '/me/club-registration');
    expect(requestedPaths).toContain(REGISTRATION_PATH);
    expect(requestedPaths).not.toContain(`${REGISTRATION_PATH}/details`);
  });

  it('요약 조회가 실패하면 카드만 빠지고 나머지 마이페이지는 그대로다', async () => {
    server.use(
      http.get(`${BASE}/me/club-registration`, () =>
        HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 }),
      ),
    );
    const queryClient = renderMyPage();

    expect(await screen.findByRole('link', { name: '가입동아리1 회비' })).toBeInTheDocument();
    // 재시도까지 끝나 조회가 실패로 굳은 뒤에 본다 — 대기 중(pending)에 보면 실패 때 카드를 그리는 회귀를 못 잡는다.
    await waitFor(() =>
      expect(queryClient.getQueryState(clubRegistrationQueryKeys.mine)?.status).toBe('error'),
    );
    expect(requestedPaths.filter((path) => path === REGISTRATION_PATH)).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /동아리 등록 신청/ })).not.toBeInTheDocument();
    // 첫 조회 실패면 자리 잡기도 지운다 — 빈 회색 상자가 남지 않는다.
    expect(screen.queryByTestId(PLACEHOLDER_TEST_ID)).not.toBeInTheDocument();
    expect(requestedPaths).not.toContain(`${REGISTRATION_PATH}/details`);
  });

  it('요약을 받는 동안에는 보조기기에 숨긴 빈 자리를 두고, 받으면 그 자리를 카드로 바꾼다', async () => {
    let releaseSummary: () => void = () => {};
    const summaryReleased = new Promise<void>((resolve) => {
      releaseSummary = resolve;
    });
    server.use(
      http.get(`${BASE}/me/club-registration`, async () => {
        await summaryReleased;
        return ok(makeSummary());
      }),
    );
    renderMyPage();

    // 다른 목록이 다 그려진 뒤에도 요약은 아직 오지 않았다.
    expect(await screen.findByRole('link', { name: '가입동아리1 회비' })).toBeInTheDocument();
    const placeholder = screen.getByTestId(PLACEHOLDER_TEST_ID);
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
    expect(placeholder).toHaveTextContent(/^\s*$/);
    expect(within(placeholder).queryAllByRole('link', { hidden: true })).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /동아리 등록 신청/ })).not.toBeInTheDocument();

    releaseSummary();
    expect(await screen.findByText('새싹코딩 · 심사 중')).toBeInTheDocument();
    expect(screen.queryByTestId(PLACEHOLDER_TEST_ID)).not.toBeInTheDocument();
    expect(requestedPaths).not.toContain(`${REGISTRATION_PATH}/details`);
  });
});

describe('ClubRegistrationCard', () => {
  it('아직 모르면(undefined) 아무것도 그리지 않는다', () => {
    const { container } = render(<ClubRegistrationCard summary={undefined} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('신청이 없으면 같은 카드 모양에 안내 문구를 담는다', () => {
    render(<ClubRegistrationCard summary={null} />);

    expect(screen.getByRole('link', { name: /동아리 등록 신청/ })).toHaveAttribute('href', '/me/club-registration');
    // 안내 문구는 상태가 아니라 회색이다.
    expect(screen.getByText('우리 동아리를 두잉에 올리고 싶다면')).toHaveClass('text-charcoal-2');
    expect(screen.queryByText(/심사 중/)).not.toBeInTheDocument();
  });

  it.each(['ACTIVE', 'INACTIVE'] as const)('승인된(%s) 신청은 동아리 이름·상태 없이 안내 문구만 둔다', (status) => {
    render(<ClubRegistrationCard summary={makeSummary({ status })} />);

    expect(screen.getByRole('link', { name: /동아리 등록 신청/ })).toHaveAttribute('href', '/me/club-registration');
    expect(screen.getByText('우리 동아리를 두잉에 올리고 싶다면')).toHaveClass('text-charcoal-2');
    expect(screen.queryByText(/새싹코딩/)).not.toBeInTheDocument();
  });

  it('반려된 신청은 둘째 줄에 동아리 이름과 반려를 적고, 카드 전체가 링크 하나다', () => {
    render(<ClubRegistrationCard summary={makeSummary({ status: 'REJECTED', rejectionReason: '회칙 보완' })} />);

    // 신청 현황 화면의 상태 라벨('반려')과 같은 말을 쓴다.
    expect(screen.getByText('새싹코딩 · 반려')).toHaveClass('text-coral-deep');
    // 링크 안에 버튼·링크를 겹쳐 두지 않는다.
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /동아리 등록 신청/ })).toHaveAttribute('href', '/me/club-registration');
  });
});
