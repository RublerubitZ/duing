import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys, interviewRoundKeys } from '@duing/hooks';
import type { RecruitmentDetail } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/manage/clubs/1',
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(),
}));
// 동아리 정보 폼의 무거운 입력 — 이 파일은 불러오기 실패·다시 시도만 본다(club-info-form.test.tsx 와 같은 목).
vi.mock('@/app/_components/ImageUploader', () => ({ ImageUploader: () => null }));
vi.mock('@/app/_components/NoticeRichEditorLazy', () => ({ NoticeRichEditorLazy: () => null }));

import { BankReviewQueue } from '@/app/manage/clubs/[clubId]/fees/_components/BankReviewQueue';
import { ClubFeesPage } from '@/app/manage/clubs/[clubId]/fees/_pages/ClubFeesPage';
import { BookingDetailModal } from '@/app/manage/clubs/[clubId]/facility-bookings/_components/BookingDetailModal';
import ClubInfoPage from '@/app/manage/clubs/[clubId]/info/page';
import { ClubInviteDialog } from '@/app/manage/clubs/[clubId]/members/_components/ClubInviteDialog';
import JoinRequestsPage from '@/app/manage/clubs/[clubId]/members/requests/page';
import { JoinRequestDetailPanel } from '@/app/manage/clubs/[clubId]/members/requests/_components/JoinRequestDetailPanel';
import { ExternalRecruitmentActions } from '@/app/manage/clubs/[clubId]/recruitments/_components/ExternalRecruitmentActions';
import { MemberEnrollmentSection } from '@/app/manage/clubs/[clubId]/recruitments/_components/MemberEnrollmentSection';
import { PendingApplicantsPreview } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/_components/PendingApplicantsPreview';
import { RecruitmentTodoCard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/_components/RecruitmentTodoCard';
import { InterviewRoundsLanding } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/_pages/InterviewRoundsLanding';
import { RoundDashboard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_components/RoundDashboard';
import { RoundWizard } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/_components/RoundWizard';
import { StatsClient } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/stats/_components/StatsClient';

/**
 * 운영진 화면의 불러오기 실패 — 문구만 있던 곳에 '다시 시도'를 둔다.
 * 다시 받는 동안 같은 문구·잠긴 같은 버튼이 남고, 또 실패하면 버튼이 풀리고, 성공하면 그 구역 제목으로 초점이 간다.
 */
const CLUB_ID = 1;
const RECRUITMENT_ID = 10;
const ROUND_ID = 42;
const SERVER_MESSAGE = '일시적인 오류가 발생했습니다.';

const ok = (data: unknown) => HttpResponse.json({ ok: true, data, message: null });
const fail = () => HttpResponse.json({ ok: false, data: null, message: SERVER_MESSAGE }, { status: 500 });

const RECRUITMENT: RecruitmentDetail = {
  id: RECRUITMENT_ID, clubId: CLUB_ID, clubName: '두잉', title: '신입 부원 모집',
  startDate: '2026-01-01', endDate: '2099-12-31', capacity: 20,
  status: 'OPEN', displayStatus: 'OPEN', effectivelyOpen: true,
  applicationMode: 'SELF', externalFormUrl: null, useInterview: true, targetRole: 'MEMBER', closedAt: null,
  content: null, questions: [], interviewStartDate: null, interviewEndDate: null,
  showApplicantCount: false, applicantCount: null,
};
const CLOSED_RECRUITMENT: RecruitmentDetail = { ...RECRUITMENT, status: 'CLOSED', displayStatus: 'CLOSED', effectivelyOpen: false };
const CLUB = {
  id: CLUB_ID, name: '두잉', category: 'ACADEMIC', division: '학술', college: null, department: null, logoUrl: null, status: 'ACTIVE',
  tags: [], tagline: null, centralClub: true, activeRecruitment: null, description: null, coverUrl: null, snsLinks: [], faqs: [],
  leaderId: 10, leaderName: '회장', photos: [], foundedYear: null, cohortNumber: null, location: null, contactPhone: null,
  contactVisibility: 'PUBLIC', activityFrequency: null, activeDays: [], membershipFeeAmount: null, feeCycle: 'NONE', feeNote: null,
  highlights: [], projects: [], useGeneration: false,
};
const STATS = { total: 9, submitted: 9, onHold: 0, interviewPending: 0, accepted: 0, rejected: 0, capacity: 20, ratio: 0 };
const JOIN_REQUEST = {
  joinRequestId: 3, userName: '홍길동', studentId: '20200001', major: '컴퓨터공학과', code: 'ABCD1234', generation: 12,
  status: 'PENDING', requestedAt: '2026-08-01T02:00:00Z', autoApproved: false,
};
const person = (applicationId: number, userName: string, status: string) => ({
  applicationId, userId: applicationId, userName, studentId: `2026910${applicationId}`, college: 'IT_ENGINEERING',
  major: '컴퓨터정보공학부', grade: 'FRESHMAN', status, submittedAt: '2026-12-20T10:00:00', interviewStartAt: null, myScore: null,
});
const DEPOSIT = {
  id: 1, transactionAt: '2026-07-01T00:00:00', amount: 30000, counterparty: null, transactionType: 'DEPOSIT', matchStatus: 'PENDING',
  matchedFeeBillId: null, candidates: [], matchedMemberName: null, matchedBillingPeriod: null,
};
const BOOKING = {
  bookingId: 31, facilityId: 1, roomName: '커뮤니티룸', date: '2026-07-20', startTime: '18:00', endTime: '20:00', status: 'PENDING',
  purpose: '정기 합주', contactPhone: null, history: [],
};
const ROUND = {
  roundId: ROUND_ID, title: '1차 면접', status: 'COLLECTING', availabilityDeadline: '2099-07-10T18:00:00', location: '공학관', requestSequence: 1,
  deadlinePassed: false, members: [], slots: [],
  counts: { totalMemberCount: 5, invitedCount: 2, respondedCount: 3, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 2 },
};
const pageOf = (content: unknown[]) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, hasNext: false });

const URL_OF = {
  club: '*/api/v1/clubs/1',
  bankMatching: '*/leader/clubs/1/bank-matching',
  bankTransactions: '*/leader/clubs/1/bank-transactions',
  feeAccount: '*/leader/clubs/1/fee-account',
  booking: '*/clubs/1/facility-bookings/31',
  inviteCode: '*/clubs/1/join-codes/active',
  recruitmentCode: '*/clubs/1/recruitments/10/join-codes/active',
  joinRequests: '*/clubs/1/join-requests',
  joinRequest: '*/clubs/1/join-requests/3',
  recruitment: '*/api/v1/recruitments/10',
  summary: '*/leader/recruitments/10/stats/summary',
  daily: '*/leader/recruitments/10/stats/daily',
  funnel: '*/leader/recruitments/10/stats/funnel',
  rounds: '*/leader/recruitments/10/interview-rounds',
  candidates: '*/leader/recruitments/10/interview-round-candidates',
  applications: '*/leader/recruitments/10/applications',
  round: '*/leader/interview-rounds/42',
} as const;
type Endpoint = keyof typeof URL_OF;

/** 모든 조회의 정상 답 — 시험마다 실패할 조회 하나만 바꾼다. */
const LOADED: Record<Endpoint, unknown> = {
  club: CLUB,
  bankMatching: { enabled: true },
  bankTransactions: pageOf([DEPOSIT]),
  feeAccount: { bank: 'SHINHAN', accountNumber: '110-123-456789', accountHolder: '홍길동' },
  booking: BOOKING,
  inviteCode: null,
  recruitmentCode: null,
  joinRequests: [JOIN_REQUEST],
  joinRequest: { ...JOIN_REQUEST, phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null },
  recruitment: RECRUITMENT,
  summary: STATS,
  daily: [],
  funnel: { submitted: 9, interviewEntered: null, accepted: 0 },
  rounds: [{ ...ROUND, respondedMemberCount: 3, totalMemberCount: 5 }],
  candidates: [person(1, '이준호', 'SUBMITTED'), person(2, '정하늘', 'INTERVIEW_PENDING')],
  applications: [person(1, '이준호', 'SUBMITTED')],
  round: ROUND,
};
const ENDPOINTS = Object.keys(URL_OF).filter((key): key is Endpoint => key in URL_OF);

const server = setupServer(...ENDPOINTS.map((endpoint) => http.get(URL_OF[endpoint], () => ok(LOADED[endpoint]))));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  // 모바일의 두 번 두드리기 막기가 다음 시험의 첫 누름까지 삼키지 않게 때를 넘긴 누름으로 뗀다.
  vi.setSystemTime(Date.now() + 400);
  fireEvent.click(document.body);
  vi.useRealTimers();
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

/**
 * 첫 조회는 500 으로 바로 답하고, 그다음부터는 시험이 답할 때까지 붙잡는다 —
 * 바로 답하면 조회 시작·결과 알림이 한 번에 합쳐져 '다시 받는 중'이 한 번도 그려지지 않는다.
 */
function failFirstThenHold(endpoint: Endpoint, isTarget: (query: URLSearchParams) => boolean = () => true, autoRetries = 0) {
  const held: ((response: Response) => void)[] = [];
  let requestCount = 0;
  server.use(
    http.get(URL_OF[endpoint], ({ request }) => {
      if (!isTarget(new URL(request.url).searchParams)) return ok(LOADED[endpoint]);
      requestCount += 1;
      return requestCount <= 1 + autoRetries ? fail() : new Promise<Response>((resolve) => held.push(resolve));
    }),
  );
  return {
    requestCount: () => requestCount,
    answer: async (response: Response) => {
      await waitFor(() => expect(held).toHaveLength(1));
      held.shift()!(response);
    },
  };
}

const taggedParams = <Value,>(value: Value) =>
  // React 19 use(thenable) 가 바로 값을 꺼내게 미리 태깅한다(join-requests-page.test.tsx 와 같다).
  Object.assign(Promise.resolve(value), { status: 'fulfilled' as const, value });

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const createTestQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, refetchOnWindowFocus: false } } });
function renderScreen(ui: ReactElement, queryClient = createTestQueryClient()) {
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{ui}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

const retryButtonFor = (failureText: string) => screen.findByRole('button', { name: '다시 시도', description: failureText });
const heading = (name: string | RegExp) => () => screen.getByRole('heading', { name });

type ScreenCase = {
  name: string;
  endpoint: Endpoint;
  /** 같은 주소를 여러 구역이 조건만 달리해 부르면 실패할 하나를 고른다. */
  isTarget?: (query: URLSearchParams) => boolean;
  /** 조회 훅이 스스로 한 번 더 받는 횟수(은행 조회는 500 이면 1회) — 이만큼 더 실패해야 실패로 보인다. */
  autoRetries?: number;
  /** 768px 미만으로 본다. */
  isMobile?: boolean;
  ui: () => ReactElement;
  /** 실패한 조회가 나가게 화면을 여는 누름. */
  open?: () => Promise<void>;
  failureText: string;
  loadedText: string | RegExp;
  /** 성공해 버튼이 사라지면 초점을 받는 곳. */
  focusTarget: () => HTMLElement;
};

const STATS_UI = () => <StatsClient params={taggedParams({ clubId: '1', recruitmentId: '10' })} />;
const TODO_UI = (recruitment: RecruitmentDetail) => () => <RecruitmentTodoCard clubId={CLUB_ID} recruitment={recruitment} />;

const SCREENS: ScreenCase[] = [
  {
    name: '회비 — 자동매칭 상태',
    endpoint: 'bankMatching',
    autoRetries: 1,
    ui: () => <ClubFeesPage clubId={CLUB_ID} initialTab="bank" />,
    failureText: 'BANK 자동매칭 사용 가능 여부를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
    loadedText: '거래내역 동기화',
    focusTarget: heading('회비 관리'),
  },
  {
    name: '회비 — 거래 검토 대기',
    endpoint: 'bankTransactions',
    autoRetries: 1,
    isTarget: (query) => query.get('status') === 'PENDING',
    ui: () => <BankReviewQueue clubId={CLUB_ID} />,
    failureText: '거래를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',
    loadedText: '부원 선택 후 매칭',
    focusTarget: heading('검토 대기'),
  },
  {
    name: '회비 — 계좌',
    endpoint: 'feeAccount',
    ui: () => <ClubFeesPage clubId={CLUB_ID} initialTab="account" />,
    failureText: SERVER_MESSAGE,
    loadedText: '예금주 홍길동',
    focusTarget: heading('회비 관리'),
  },
  {
    name: '동아리 정보',
    endpoint: 'club',
    ui: () => <ClubInfoPage params={taggedParams({ clubId: '1' })} />,
    failureText: '동아리 정보를 불러올 수 없습니다.',
    loadedText: '로고 · 커버 이미지',
    focusTarget: heading('동아리 정보'),
  },
  {
    name: '시설 예약 상세 창',
    endpoint: 'booking',
    ui: () => <BookingDetailModal clubId={CLUB_ID} bookingId={31} onClose={vi.fn()} />,
    failureText: '상세 정보를 불러오지 못했어요. 잠시 후 다시 시도해주세요.',
    loadedText: '정기 합주',
    focusTarget: heading('예약 신청 상세'),
  },
  {
    name: '부원 초대 창',
    endpoint: 'inviteCode',
    ui: () => <ClubInviteDialog clubId={CLUB_ID} useGeneration={false} />,
    open: () => userEvent.click(screen.getByRole('button', { name: '부원 초대' })),
    failureText: SERVER_MESSAGE,
    loadedText: '최대 인원',
    focusTarget: heading('부원 초대'),
  },
  {
    name: '가입 요청 목록',
    endpoint: 'joinRequests',
    ui: () => <JoinRequestsPage params={taggedParams({ clubId: '1' })} />,
    failureText: SERVER_MESSAGE,
    loadedText: '홍길동',
    focusTarget: heading('가입 요청'),
  },
  {
    name: '가입 요청 상세',
    endpoint: 'joinRequest',
    ui: () => <JoinRequestDetailPanel clubId={CLUB_ID} joinRequestId={3} onClose={vi.fn()} onDecided={vi.fn()} onFocusList={vi.fn()} />,
    failureText: SERVER_MESSAGE,
    loadedText: '010-****-5678',
    focusTarget: heading('홍길동'),
  },
  {
    name: '가입 요청 상세 — 모바일 시트',
    endpoint: 'joinRequest',
    isMobile: true,
    ui: () => <JoinRequestDetailPanel clubId={CLUB_ID} joinRequestId={3} onClose={vi.fn()} onDecided={vi.fn()} onFocusList={vi.fn()} />,
    failureText: SERVER_MESSAGE,
    loadedText: '010-****-5678',
    focusTarget: heading('홍길동'),
  },
  {
    name: '모집 상세의 할 일',
    endpoint: 'summary',
    ui: TODO_UI({ ...RECRUITMENT, useInterview: false }),
    failureText: '할 일을 불러오지 못했어요.',
    loadedText: /검토 대기 지원자 9명/,
    focusTarget: heading('이 모집에서 할 일'),
  },
  {
    name: '마감한 모집의 할 일',
    endpoint: 'summary',
    ui: TODO_UI(CLOSED_RECRUITMENT),
    failureText: '할 일을 불러오지 못했어요.',
    loadedText: /마감 모집 결과 미확정 9명/,
    focusTarget: heading('이 모집에서 할 일'),
  },
  {
    name: '모집 상세의 할 일 — 일부만 실패',
    endpoint: 'rounds',
    ui: TODO_UI(RECRUITMENT),
    failureText: '일부 할 일을 불러오지 못했어요.',
    loadedText: '면접 응답 미수집 2명',
    focusTarget: heading('이 모집에서 할 일'),
  },
  {
    name: '먼저 볼 지원서',
    endpoint: 'applications',
    ui: () => <PendingApplicantsPreview clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} submittedCount={9} now={new Date('2026-12-30T10:00:00+09:00')} />,
    failureText: '지원서를 불러오지 못했어요.',
    loadedText: '이준호',
    focusTarget: heading('먼저 볼 지원서'),
  },
  {
    name: '면접 라운드 목록',
    endpoint: 'rounds',
    ui: () => <InterviewRoundsLanding clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />,
    failureText: SERVER_MESSAGE,
    loadedText: '1차 면접',
    focusTarget: heading('면접 관리'),
  },
  {
    name: '면접 대기열',
    endpoint: 'candidates',
    ui: () => <InterviewRoundsLanding clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />,
    failureText: '대기열을 불러오지 못했습니다.',
    loadedText: '정하늘',
    focusTarget: heading(/^면접 대기열/),
  },
  {
    name: '면접 라운드 현황',
    endpoint: 'round',
    ui: () => <RoundDashboard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} roundId={ROUND_ID} />,
    failureText: SERVER_MESSAGE,
    loadedText: '1차 면접',
    // PC 화면에는 제목 요소가 없다 — 단계와 제목으로 읽히는 상태 배너가 제목 자리다.
    focusTarget: () => screen.getByRole('group', { name: /1차 면접/ }),
  },
  {
    name: '면접 라운드 현황 — 모바일',
    endpoint: 'round',
    isMobile: true,
    ui: () => <RoundDashboard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} roundId={ROUND_ID} />,
    failureText: SERVER_MESSAGE,
    loadedText: '1차 면접',
    focusTarget: () => screen.getByRole('group', { name: /1차 면접/ }),
  },
  {
    name: '새 면접 라운드 — 라운드 목록',
    endpoint: 'rounds',
    ui: () => <RoundWizard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />,
    failureText: SERVER_MESSAGE,
    loadedText: '후보를 선택하세요',
    focusTarget: heading('새 면접 라운드 만들기'),
  },
  {
    name: '새 면접 라운드 — 후보',
    endpoint: 'candidates',
    ui: () => <RoundWizard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />,
    failureText: '후보 목록을 불러오지 못했습니다.',
    loadedText: '이준호',
    focusTarget: heading('대상 선정'),
  },
  {
    name: '통계 — 지원 현황',
    endpoint: 'summary',
    ui: STATS_UI,
    failureText: '지원 현황 데이터를 불러올 수 없습니다.',
    loadedText: '전체',
    focusTarget: heading('지원 현황'),
  },
  {
    name: '통계 — 일자별 추이',
    endpoint: 'daily',
    ui: STATS_UI,
    failureText: '일자별 데이터를 불러올 수 없습니다.',
    loadedText: '일자별 데이터가 없습니다.',
    focusTarget: heading('일자별 지원 추이'),
  },
  {
    name: '통계 — 전형 단계',
    endpoint: 'funnel',
    ui: STATS_UI,
    failureText: '전형 데이터를 불러올 수 없습니다.',
    loadedText: /면접/,
    focusTarget: heading('전형 단계별 현황'),
  },
  {
    name: '모집 상세의 가입 링크',
    endpoint: 'recruitmentCode',
    ui: () => <MemberEnrollmentSection clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} clubName="두잉" canCreate={false} />,
    failureText: SERVER_MESSAGE,
    loadedText: '모집이 진행 중일 때만 가입 링크를 만들 수 있습니다.',
    focusTarget: heading('회원 등록'),
  },
  {
    name: '모집 목록의 가입 링크 창',
    endpoint: 'recruitmentCode',
    ui: () => <ExternalRecruitmentActions clubId={CLUB_ID} recruitment={CLOSED_RECRUITMENT} />,
    open: () => userEvent.click(screen.getByRole('button', { name: '가입 링크' })),
    failureText: SERVER_MESSAGE,
    loadedText: '모집이 진행 중일 때만 가입 링크를 만들 수 있습니다.',
    focusTarget: heading('가입 링크'),
  },
];

describe('운영진 화면 — 불러오기 실패와 다시 시도', () => {
  it.each(SCREENS)('$name', async ({ endpoint, isTarget, autoRetries = 0, isMobile, ui, open, failureText, loadedText, focusTarget }) => {
    if (isMobile) vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const { answer, requestCount } = failFirstThenHold(endpoint, isTarget, autoRetries);
    const attemptsPerLoad = 1 + autoRetries;
    renderScreen(ui());
    await open?.();

    const retryButton = await retryButtonFor(failureText);
    expect(retryButton).toHaveClass('tap-44');
    await userEvent.click(retryButton);

    // 다시 받는 동안 — 같은 문구, 잠긴 같은 버튼, 초점
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryButton).toHaveAccessibleDescription(failureText);
    expect(retryButton).toHaveFocus();
    await userEvent.click(retryButton);
    expect(requestCount()).toBe(attemptsPerLoad + 1);

    // 또 실패 — 버튼이 풀리고 초점도 남으며, 스크린리더에 한 번 알린다
    expect(screen.queryByText('다시 불러오지 못했어요.')).not.toBeInTheDocument();
    for (let attempt = 0; attempt < attemptsPerLoad; attempt += 1) await answer(fail());
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 시도'));
    expect(screen.getByText('다시 불러오지 못했어요.')).toHaveAttribute('aria-live', 'polite');
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveAccessibleDescription(failureText);
    expect(retryButton).toHaveFocus();

    // 성공 — 정상 화면으로 바뀌고 초점은 구역 제목으로
    await userEvent.click(retryButton);
    await answer(ok(LOADED[endpoint]));
    await waitFor(() => expect(retryButton).not.toBeInTheDocument());
    expect((await screen.findAllByText(loadedText)).length).toBeGreaterThan(0);
    expect(screen.queryByText(failureText)).not.toBeInTheDocument();
    await waitFor(() => expect(focusTarget()).toHaveFocus());
    expect(requestCount()).toBe(attemptsPerLoad * 2 + 1);
  });
});

describe('운영진 화면 — 다시 시도가 건드리지 않는 것', () => {
  it('통계는 실패한 칸만 다시 받는다', async () => {
    const requested: string[] = [];
    const record = ({ request }: { request: Request }) => void requested.push(new URL(request.url).pathname.split('/').at(-1) ?? '');
    server.events.on('request:start', record);
    const { answer } = failFirstThenHold('daily');
    renderScreen(STATS_UI());
    const retryButton = await retryButtonFor('일자별 데이터를 불러올 수 없습니다.');
    // 나머지 두 칸은 받은 그대로이고 버튼도 없다.
    expect(screen.getByText('전체')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toEqual([retryButton]);
    requested.length = 0;

    await userEvent.click(retryButton);
    await answer(ok([]));

    expect(await screen.findByText('일자별 데이터가 없습니다.')).toBeInTheDocument();
    expect(requested).toEqual(['daily']);
    server.events.removeListener('request:start', record);
  });

  it('할 일 카드는 일부만 실패하면 다시 받는 동안에도 받은 할 일을 두고 묶음 건수만 숨긴다', async () => {
    const { answer } = failFirstThenHold('rounds');
    renderScreen(TODO_UI(RECRUITMENT)());
    const retryButton = await retryButtonFor('일부 할 일을 불러오지 못했어요.');

    await userEvent.click(retryButton);

    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expect(screen.getByText('검토 대기 지원자 9명')).toBeInTheDocument();
    const groupHeading = screen.getByRole('heading', { name: /^처리 대기/ });
    expect(groupHeading.textContent).toBe('처리 대기');

    await answer(ok(LOADED.rounds));
    await waitFor(() => expect(groupHeading.textContent).toMatch(/^처리 대기 \d+$/));
  });

  it('새 라운드 1단계 — 후보를 다시 받아도 단계와 고른 사람이 남는다', async () => {
    const { answer } = failFirstThenHold('candidates', (query) => query.get('includeUndecided') === 'false');
    renderScreen(<RoundWizard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: '이준호 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '정하늘 선택' }));
    // 미결정을 숨긴 목록은 처음 받는 것이라 실패하면 화면에 아무 후보도 없다.
    await userEvent.click(screen.getByRole('checkbox', { name: '미결정 포함' }));

    await userEvent.click(await retryButtonFor('후보 목록을 불러오지 못했습니다.'));
    await answer(ok([person(2, '정하늘', 'INTERVIEW_PENDING')]));

    expect(await screen.findByRole('checkbox', { name: '정하늘 선택' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '미결정 포함' })).not.toBeChecked();
    expect(screen.getByText('2명 선택')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이준호 선택 해제' })).toBeInTheDocument();
  });

  it('새 라운드 — 캐시에 초안이 있어도 목록을 다시 받는 동안 1단계도 초안 창도 그리지 않는다', async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(interviewRoundKeys.list(RECRUITMENT_ID), [{ ...ROUND, status: 'DRAFT', totalMemberCount: 5, respondedMemberCount: 0 }]);
    const { answer } = failFirstThenHold('rounds');
    renderScreen(<RoundWizard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />, queryClient);

    const retryButton = await retryButtonFor(SERVER_MESSAGE);
    await userEvent.click(retryButton);

    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expect(retryButton).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '대상 선정' })).not.toBeInTheDocument();

    // 그사이 초안이 발송됐다 — 초안 창 없이 1단계가 열린다.
    await answer(ok([ROUND]));
    expect(await screen.findByRole('heading', { name: '대상 선정' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // 재시도 대기 중 탭이 가려지면 TanStack 이 멈춘다(fetchStatus 'paused') — 아직 실패가 아니다.
  it('새 라운드 — 첫 목록 조회가 탭이 가려져 멈춰 있으면 실패 안내도 1단계도 아닌 로딩이다', async () => {
    server.use(http.get(URL_OF.rounds, () => fail()));
    focusManager.setFocused(false);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0, networkMode: 'always' } } });
    renderScreen(<RoundWizard clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} />, queryClient);

    await waitFor(() => expect(queryClient.getQueryState(interviewRoundKeys.list(RECRUITMENT_ID))?.fetchStatus).toBe('paused'));
    // 멈춤 알림은 setTimeout 0 뒤에 묶여 온다 — 화면까지 닿게 한 바퀴 흘린다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByRole('status', { name: '면접 라운드 불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '대상 선정' })).not.toBeInTheDocument();
  });

  it('받아 둔 것이 있어도 다시 받기가 실패하면 지금처럼 옛 값 대신 실패를 알리고, 다시 시도로 새 값을 받는다', async () => {
    const queryClient = renderScreen(<ClubFeesPage clubId={CLUB_ID} initialTab="account" />);
    await screen.findByText('예금주 홍길동');
    const { answer } = failFirstThenHold('feeAccount');
    void queryClient.refetchQueries({ type: 'active' });

    const retryButton = await retryButtonFor(SERVER_MESSAGE);
    expect(screen.queryByText('예금주 홍길동')).not.toBeInTheDocument();
    await userEvent.click(retryButton);
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expect(retryButton).toHaveFocus();

    await answer(ok({ bank: 'KB', accountNumber: '1', accountHolder: '김새로' }));
    expect(await screen.findByText('예금주 김새로')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '회비 관리' })).toHaveFocus());
  });

  it('옛 값을 숨긴 실패 화면을 떠났다 돌아와 다시 받는 동안에도 버튼이 잠겨 요청이 늘지 않는다', async () => {
    const queryClient = renderScreen(<ClubFeesPage clubId={CLUB_ID} initialTab="account" />);
    await screen.findByText('예금주 홍길동');
    const { requestCount, answer } = failFirstThenHold('feeAccount');
    void queryClient.refetchQueries({ type: 'active' });
    await retryButtonFor(SERVER_MESSAGE);

    await userEvent.click(screen.getByRole('tab', { name: '거래' }));
    await userEvent.click(screen.getByRole('tab', { name: '계좌' }));

    const retryButton = await screen.findByRole('button', { name: '다시 불러오는 중', description: SERVER_MESSAGE });
    await waitFor(() => expect(requestCount()).toBe(2));
    await userEvent.click(retryButton);
    await userEvent.click(retryButton);
    expect(requestCount()).toBe(2);

    await answer(ok(LOADED.feeAccount));
    expect(await screen.findByText('예금주 홍길동')).toBeInTheDocument();
  });

  it('거래 — 받아 둔 쪽이 비었는데 다시 받기가 실패하면 "없습니다" 대신 실패를 알린다', async () => {
    server.use(http.get(URL_OF.bankTransactions, () => ok(pageOf([]))));
    const queryClient = renderScreen(<BankReviewQueue clubId={CLUB_ID} />);
    await screen.findByText('검토할 입금 거래가 없습니다.');
    const { answer } = failFirstThenHold('bankTransactions', (query) => query.get('status') === 'PENDING', 1);
    void queryClient.refetchQueries({ type: 'active' });

    const retryButton = await retryButtonFor('거래를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
    expect(screen.queryByText('검토할 입금 거래가 없습니다.')).not.toBeInTheDocument();

    await userEvent.click(retryButton);
    await answer(ok(pageOf([])));
    expect(await screen.findByText('검토할 입금 거래가 없습니다.')).toBeInTheDocument();
  });

  it('동아리 정보 — 적던 중 다시 받기가 실패해도 폼과 적던 값이 남는다', async () => {
    const queryClient = renderScreen(<ClubInfoPage params={taggedParams({ clubId: '1' })} />);
    await userEvent.type(await screen.findByLabelText('한줄 소개'), '적던 소개');
    const { requestCount } = failFirstThenHold('club');

    await act(() => queryClient.refetchQueries({ queryKey: clubQueryKeys.detail(CLUB_ID) }));

    expect(requestCount()).toBe(1);
    expect(queryClient.getQueryState(clubQueryKeys.detail(CLUB_ID))?.status).toBe('error');
    // 실패 알림은 setTimeout 0 뒤에 묶여 온다 — 화면까지 닿게 한 바퀴 흘린다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByLabelText('한줄 소개')).toHaveValue('적던 소개');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
});
