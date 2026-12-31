import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, applicationQueryKeys, clubQueryKeys } from '@duing/hooks';
import type { FeeBill } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/manage/clubs/1',
  useSearchParams: () => new URLSearchParams(),
}));
// 새 모집의 내 정보 조회는 로그인했을 때만 나간다(recruitment-new-cancel.test.tsx 와 같은 목).
vi.mock('@duing/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/stores')>()),
  useAuthStore: (selector: (state: { status: string }) => unknown) => selector({ status: 'authenticated' }),
}));
vi.mock('@/app/_components/NoticeRichEditorLazy', () => ({ NoticeRichEditorLazy: () => null }));

import { GenerateBillsDialog } from '@/app/manage/clubs/[clubId]/fees/_components/GenerateBillsDialog';
import { ManualMatchDialog } from '@/app/manage/clubs/[clubId]/fees/_components/ManualMatchDialog';
import { PaymentHistory } from '@/app/manage/clubs/[clubId]/fees/_components/PaymentHistory';
import { ClubFeesPage } from '@/app/manage/clubs/[clubId]/fees/_pages/ClubFeesPage';
import RecruitmentScopeLayout from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/layout';
import RecruitmentDetailPage from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/page';
import ApplicantsLayout from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/applicants/layout';
import ApplicantsPage from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/applicants/page';
import { ApplicantDetailPage } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/applicants/[applicationId]/_components/ApplicantDetailPage';
import EditRecruitmentPage from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/edit/page';
import { Step2RoundForm } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/_components/Step2RoundForm';
import { Step3Slots } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/_components/Step3Slots';
import { Step4Review } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/new/_components/Step4Review';
import { StatsClient } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/stats/_components/StatsClient';
import NewRecruitmentPage from '@/app/manage/clubs/[clubId]/recruitments/new/page';

/**
 * 불러오기 실패를 '없습니다'나 끝없는 로딩으로 보이던 운영진 화면 — 무엇을 못 불러왔는지 알리고 '다시 시도'를 둔다.
 * 다시 받는 동안 같은 문구·잠긴 같은 버튼이 남고, 또 실패하면 버튼이 풀리고, 성공하면 그 구역 제목으로 초점이 간다.
 */
const CLUB_ID = 1;
const RECRUITMENT_ID = 10;
const CLONE_SOURCE_ID = 9;
const APPLICATION_ID = 100;
const ROUND_ID = 42;
const BILL_ID = 5;

const ok = (data: unknown) => HttpResponse.json({ ok: true, data, message: null });
const fail = () => HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 });

const RECRUITMENT = {
  id: RECRUITMENT_ID, clubId: CLUB_ID, clubName: '두잉', title: '11기 신입 모집',
  startDate: '2026-01-01', endDate: '2099-12-31', capacity: 20,
  status: 'OPEN', displayStatus: 'OPEN', effectivelyOpen: true,
  applicationMode: 'SELF', externalFormUrl: null, useInterview: false, targetRole: 'MEMBER', closedAt: null,
  content: null, questions: [], questionItems: [], interviewStartDate: null, interviewEndDate: null,
  showApplicantCount: false, applicantCount: null,
};
const applicant = (applicationId: number, userName: string) => ({
  applicationId, userId: applicationId, userName, studentId: `20260${applicationId}`, college: 'IT_ENGINEERING',
  major: '컴퓨터정보공학부', grade: 'FRESHMAN', status: 'SUBMITTED', submittedAt: '2026-12-20T10:00:00', interviewStartAt: null, myScore: null,
});
const APPLICANT_DETAIL = {
  applicationId: APPLICATION_ID, recruitmentId: RECRUITMENT_ID, recruitmentTitle: '11기 신입 모집', clubId: CLUB_ID, clubName: '두잉',
  applicant: { userId: 5, name: '이준호', studentId: '20200001', college: 'IT_ENGINEERING', major: '컴퓨터공학과', grade: 'JUNIOR', phoneMasked: '010-****-5678' },
  answers: [], status: 'SUBMITTED', interview: null, submittedAt: '2026-12-20T10:00:00', myEvaluation: null, otherEvaluations: [],
  statusHistory: [], interviewAvailabilities: [], assignedSlot: null, interviewRound: null,
};
const POLICY = { id: 1, name: '월 회비', amount: 10000, billingType: 'MONTHLY', targetType: 'SELECTED_MEMBERS', active: true };
const BILL: FeeBill = {
  id: BILL_ID, clubId: CLUB_ID, userId: 101, feePolicyId: 1, amount: 30000, billingPeriod: '2026-12',
  billingStartDate: '2026-12-01', billingEndDate: '2026-12-31', dueDate: '2026-12-31',
  status: 'PENDING', displayStatus: 'PENDING', paidAmount: 0, remainingAmount: 30000,
};
const MEMBER = { memberId: 11, userId: 101, name: '김유신', studentId: '20230001', role: 'MEMBER', joinedAt: '2026-03-01' };
const SLOT = { slotId: 7, startTime: '2099-07-15T10:00:00', endTime: '2099-07-15T10:30:00', capacity: 5, selectedCount: 0, assignedCount: 0 };
const ROUND = {
  roundId: ROUND_ID, title: '1차 면접', status: 'DRAFT', availabilityDeadline: '2099-07-10T18:00:00', location: '공학관', requestSequence: 1,
  deadlinePassed: false, members: [], slots: [SLOT],
  counts: { totalMemberCount: 5, invitedCount: 5, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 5 },
};
const pageOf = (content: unknown[]) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, hasNext: false });

const URL_OF = {
  me: '*/users/me',
  recruitment: '*/api/v1/recruitments/10',
  cloneSource: '*/api/v1/recruitments/9',
  clubRecruitments: '*/api/v1/clubs/1/recruitments',
  statsSummary: '*/leader/recruitments/10/stats/summary',
  statsDaily: '*/leader/recruitments/10/stats/daily',
  statsFunnel: '*/leader/recruitments/10/stats/funnel',
  applicants: '*/leader/recruitments/10/applications',
  applicantDetail: '*/leader/applications/100',
  neighbors: '*/leader/recruitments/10/applications/100/neighbors',
  policies: '*/leader/clubs/1/fee-policies',
  bills: '*/leader/clubs/1/fee-bills',
  feeSummary: '*/leader/clubs/1/fee-bills/summary',
  payments: '*/leader/clubs/1/fee-bills/5/payments',
  members: '*/api/v1/clubs/1/members',
  round: '*/leader/interview-rounds/42',
} as const;
type Endpoint = keyof typeof URL_OF;

/** 모든 조회의 정상 답 — 시험마다 실패할 조회 하나만 바꾼다. */
const LOADED: Record<Endpoint, unknown> = {
  me: { id: 42, name: '운영진' },
  recruitment: RECRUITMENT,
  cloneSource: { ...RECRUITMENT, id: CLONE_SOURCE_ID, title: '9기 신입 모집', status: 'CLOSED', displayStatus: 'CLOSED', effectivelyOpen: false },
  clubRecruitments: [],
  statsSummary: { total: 1, submitted: 1, onHold: 0, interviewPending: 0, accepted: 0, rejected: 0, capacity: 20, ratio: 0 },
  statsDaily: [],
  statsFunnel: { submitted: 1, interviewEntered: null, accepted: 0 },
  applicants: [applicant(1, '이준호')],
  applicantDetail: APPLICANT_DETAIL,
  neighbors: { prevApplicationId: null, nextApplicationId: null },
  policies: [POLICY],
  bills: pageOf([BILL]),
  feeSummary: {
    totalBilled: 100000, totalPaid: 50000, outstanding: 50000, collectionRate: 50, billCount: 3,
    pendingCount: 1, partialPaidCount: 1, overdueCount: 0, paidCount: 1,
  },
  payments: [{ id: 1, amount: 30000, method: 'BANK_TRANSFER', paidAt: '2026-12-01T00:00:00', status: 'ACTIVE', voidReason: null }],
  members: [MEMBER],
  round: ROUND,
};
const ENDPOINTS = Object.keys(URL_OF).filter((key): key is Endpoint => key in URL_OF);

const server = setupServer(...ENDPOINTS.map((endpoint) => http.get(URL_OF[endpoint], () => ok(LOADED[endpoint]))));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  // 모바일의 두 번 두드리기 막기가 다음 시험의 첫 누름까지 삼키지 않게 때를 넘긴 누름으로 뗀다.
  vi.setSystemTime(Date.now() + 400);
  fireEvent.click(document.body);
  vi.useRealTimers();
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

/**
 * 처음 몇 번은 500 으로 바로 답하고, 그다음부터는 시험이 답할 때까지 붙잡는다 —
 * 바로 답하면 조회 시작·결과 알림이 한 번에 합쳐져 '다시 받는 중'이 한 번도 그려지지 않는다.
 */
function failFirstThenHold(endpoint: Endpoint, { failures = 1, isTarget = () => true }: { failures?: number; isTarget?: (query: URLSearchParams) => boolean } = {}) {
  const held: ((response: Response) => void)[] = [];
  let requestCount = 0;
  server.use(
    http.get(URL_OF[endpoint], ({ request }) => {
      if (!isTarget(new URL(request.url).searchParams)) return ok(LOADED[endpoint]);
      requestCount += 1;
      return requestCount <= failures ? fail() : new Promise<Response>((resolve) => held.push(resolve));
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
function renderScreen(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{ui}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

const RECRUITMENT_PARAMS = taggedParams({ clubId: '1', recruitmentId: '10' });
const inRecruitmentLayout = (page: ReactNode) => <RecruitmentScopeLayout params={RECRUITMENT_PARAMS}>{page}</RecruitmentScopeLayout>;
const DETAIL_UI = () => inRecruitmentLayout(<RecruitmentDetailPage params={RECRUITMENT_PARAMS} />);
const EDIT_UI = () => inRecruitmentLayout(<EditRecruitmentPage params={RECRUITMENT_PARAMS} />);
const APPLICANTS_UI = () => inRecruitmentLayout(<ApplicantsLayout><ApplicantsPage params={RECRUITMENT_PARAMS} /></ApplicantsLayout>);
const NEW_UI = (searchParams: { cloneFrom?: string } = {}) => () =>
  <NewRecruitmentPage params={taggedParams({ clubId: '1' })} searchParams={taggedParams(searchParams)} />;
const APPLICANT_DETAIL_UI = () => <ApplicantDetailPage clubId={CLUB_ID} recruitmentId={RECRUITMENT_ID} applicationId={APPLICATION_ID} />;
const APPLICANT_DETAIL_IN_LAYOUT_UI = () => inRecruitmentLayout(APPLICANT_DETAIL_UI());
const STATS_UI = () => inRecruitmentLayout(<StatsClient params={RECRUITMENT_PARAMS} />);
const MATCH_UI = () => <ManualMatchDialog clubId={CLUB_ID} txId={1} depositAmount={30000} counterparty="김유신" onClose={vi.fn()} />;
const STEP2_UI = () => (
  <Step2RoundForm recruitmentId={RECRUITMENT_ID} roundId={ROUND_ID} selectedApplicationIds={[]} undecidedSelectedCount={0} onRoundCreated={vi.fn()} onNext={vi.fn()} />
);
const STEP3_UI = () => <Step3Slots roundId={ROUND_ID} onNext={vi.fn()} />;
const STEP4_UI = () => <Step4Review recruitmentId={RECRUITMENT_ID} roundId={ROUND_ID} clubId={CLUB_ID} />;

const retryButtonFor = (failureText: string) => screen.findByRole('button', { name: '다시 시도', description: failureText });
const heading = (name: string | RegExp) => () => screen.getByRole('heading', { name });
// '통계 — ' 는 따로 싼 글자라 시험 도구가 계산한 이름에서는 뒤 공백이 빠진다.
const STATS_HEADING = heading(/^통계 — ?11기 신입 모집$/);
const stubMobile = () => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));

describe('모집 화면의 상위 레이아웃 — 모집 조회가 실패해도 요청을 되풀이하지 않는다', () => {
  it.each([
    { name: '모집 상세', ui: DETAIL_UI },
    { name: '모집 수정', ui: EDIT_UI },
    { name: '지원자 목록', ui: APPLICANTS_UI },
    { name: '지원자 상세', ui: APPLICANT_DETAIL_IN_LAYOUT_UI },
    { name: '통계', ui: STATS_UI },
  ])('$name', async ({ ui }) => {
    let requestCount = 0;
    server.use(
      http.get(URL_OF.recruitment, () => {
        requestCount += 1;
        return fail();
      }),
    );
    renderScreen(ui());

    await waitFor(() => expect(requestCount).toBeGreaterThanOrEqual(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    // 레이아웃이 한 번, 페이지가 붙으며 한 번.
    expect(requestCount).toBe(2);
    expect(screen.getByText('모집 정보를 불러오지 못했어요.')).toBeInTheDocument();
  });
});

type ScreenCase = {
  name: string;
  endpoint: Endpoint;
  /** 버튼이 보이기까지 실패하는 횟수 — 레이아웃으로 감싼 화면은 레이아웃과 페이지가 한 번씩 부른다. */
  failures?: number;
  /** 같은 주소를 조건만 바꿔 여럿 부르는 화면에서 실패시킬 조회. */
  isTarget?: (query: URLSearchParams) => boolean;
  /** 768px 미만으로 본다. */
  isMobile?: boolean;
  ui: () => ReactElement;
  /** 실패한 조회가 나가게 화면을 여는 누름. */
  open?: () => Promise<void>;
  failureText: string;
  /** 실패한 동안 보이면 안 되는 거짓 안내·폼·버튼. */
  absent?: RegExp;
  loadedText: string | RegExp;
  /** 성공해 버튼이 사라지면 초점을 받는 곳. */
  focusTarget: () => HTMLElement;
};

const RECRUITMENT_FAILURE = '모집 정보를 불러오지 못했어요.';
const NEW_FAILURE = '모집 작성에 필요한 정보를 불러오지 못했어요.';
const ROUND_FAILURE = '라운드 정보를 불러오지 못했어요.';

const SCREENS: ScreenCase[] = [
  {
    name: '모집 상세', endpoint: 'recruitment', failures: 2, ui: DETAIL_UI,
    failureText: RECRUITMENT_FAILURE, loadedText: '지원 방식', focusTarget: heading('11기 신입 모집'),
  },
  {
    name: '모집 수정', endpoint: 'recruitment', failures: 2, ui: EDIT_UI,
    failureText: RECRUITMENT_FAILURE, loadedText: '모집 수정', focusTarget: heading('모집 수정'),
  },
  {
    name: '지원자 목록의 모집', endpoint: 'recruitment', failures: 2, ui: APPLICANTS_UI,
    failureText: RECRUITMENT_FAILURE, loadedText: '이준호', focusTarget: heading('지원자 관리'),
  },
  {
    name: '지원자 목록', endpoint: 'applicants', ui: APPLICANTS_UI,
    failureText: '지원자 목록을 불러오지 못했어요.', absent: /지원자가 아직 없습니다|검색 결과 없음|전체0/, loadedText: '이준호',
    focusTarget: heading('지원자 관리'),
  },
  {
    name: '지원자 상세', endpoint: 'applicantDetail', ui: APPLICANT_DETAIL_UI,
    failureText: '지원서를 불러오지 못했어요.', loadedText: /컴퓨터공학과/, focusTarget: heading('지원자 정보'),
  },
  {
    name: '지원자 상세 — 모바일', endpoint: 'applicantDetail', isMobile: true, ui: APPLICANT_DETAIL_UI,
    failureText: '지원서를 불러오지 못했어요.', loadedText: /컴퓨터공학과/, focusTarget: heading('이준호'),
  },
  {
    name: '지원자 상세의 모집', endpoint: 'recruitment', failures: 2, ui: APPLICANT_DETAIL_IN_LAYOUT_UI,
    failureText: RECRUITMENT_FAILURE, absent: /합격|보류|면접 대상/, loadedText: /컴퓨터공학과/, focusTarget: heading('지원자 정보'),
  },
  {
    name: '지원자 상세의 모집 — 모바일', endpoint: 'recruitment', failures: 2, isMobile: true, ui: APPLICANT_DETAIL_IN_LAYOUT_UI,
    failureText: RECRUITMENT_FAILURE, absent: /상태 바꾸기|상태 변경/, loadedText: /컴퓨터공학과/, focusTarget: heading('이준호'),
  },
  {
    name: '통계의 모집', endpoint: 'recruitment', failures: 2, ui: STATS_UI,
    failureText: RECRUITMENT_FAILURE, absent: /지원 현황|일자별|전형/, loadedText: '지원 현황', focusTarget: STATS_HEADING,
  },
  {
    name: '새 모집 — 내 정보', endpoint: 'me', ui: NEW_UI(),
    failureText: NEW_FAILURE, loadedText: '신규 모집 작성', focusTarget: heading('신규 모집 작성'),
  },
  {
    name: '새 모집 — 복제 원본', endpoint: 'cloneSource', ui: NEW_UI({ cloneFrom: String(CLONE_SOURCE_ID) }),
    failureText: NEW_FAILURE, absent: /신규 모집 작성|공개하기/, loadedText: '9기 신입 모집', focusTarget: heading('모집 양식 복제'),
  },
  {
    name: '회비 정책', endpoint: 'policies', ui: () => <ClubFeesPage clubId={CLUB_ID} initialTab="policy" />,
    failureText: '회비 정책을 불러오지 못했어요.', absent: /아직 등록된 회비 정책이 없습니다/, loadedText: /월 회비/,
    focusTarget: heading('회비 관리'),
  },
  {
    // 이전 학기 미납 줄의 조회(to)는 실패해도 줄만 빠진다(club-fees-page-semester.test.tsx).
    name: '수납 현황', endpoint: 'feeSummary', isTarget: (query) => !query.has('to'), ui: () => <ClubFeesPage clubId={CLUB_ID} initialTab="bill" />,
    failureText: '수납 현황을 불러오지 못했어요.', loadedText: '수납률', focusTarget: heading('회비 관리'),
  },
  {
    name: '청구 발행 창 — 정책', endpoint: 'policies', ui: () => <GenerateBillsDialog clubId={CLUB_ID} onClose={vi.fn()} />,
    failureText: '회비 정책을 불러오지 못했어요.', absent: /발행할 수 있는 활성 정책이 없습니다/, loadedText: /월 회비/,
    focusTarget: () => screen.getByText('회비 청구 발행'),
  },
  {
    name: '청구 발행 창 — 부원 명단', endpoint: 'members', ui: () => <GenerateBillsDialog clubId={CLUB_ID} onClose={vi.fn()} />,
    open: async () => {
      await screen.findByRole('option', { name: /월 회비/ });
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '회비 정책 선택' }), '1');
    },
    failureText: '부원 명단을 불러오지 못했어요.', absent: /활성 부원이 없어요/, loadedText: '김유신',
    focusTarget: () => screen.getByText('회비 청구 발행'),
  },
  {
    name: '수동 매칭 창 — 부원 명단', endpoint: 'members', ui: MATCH_UI,
    failureText: '부원 명단을 불러오지 못했어요.', absent: /검색 결과 없음/, loadedText: '김유신 · 20230001',
    focusTarget: () => screen.getByText('부원 선택 후 매칭'),
  },
  {
    name: '수동 매칭 창 — 청구', endpoint: 'bills', ui: MATCH_UI,
    open: async () => userEvent.click(await screen.findByRole('button', { name: '김유신 · 20230001' })),
    failureText: '청구 목록을 불러오지 못했어요.', absent: /적용 가능한 미납 청구가 없어요/, loadedText: '이 청구에 적용',
    focusTarget: () => screen.getByText('부원 선택 후 매칭'),
  },
  {
    name: '납부 내역 창', endpoint: 'payments',
    ui: () => <PaymentHistory clubId={CLUB_ID} bill={BILL} memberName="김유신" onClose={vi.fn()} />,
    failureText: '납부 내역을 불러오지 못했어요.', absent: /기록된 납부가 없습니다/, loadedText: '30,000원',
    focusTarget: () => screen.getByText('납부 내역 · 김유신'),
  },
  {
    name: '새 라운드 2단계', endpoint: 'round', ui: STEP2_UI,
    failureText: ROUND_FAILURE, absent: /라운드 제목|저장하고 다음/, loadedText: '저장하고 다음', focusTarget: heading('라운드 정보'),
  },
  {
    name: '새 라운드 3단계', endpoint: 'round', ui: STEP3_UI,
    failureText: '면접 시간을 불러오지 못했어요.', absent: /시작 날짜|다음/, loadedText: '등록된 슬롯 (1개)', focusTarget: heading('슬롯 등록'),
  },
  {
    name: '새 라운드 3단계 — 모바일', endpoint: 'round', isMobile: true, ui: STEP3_UI,
    failureText: '면접 시간을 불러오지 못했어요.', absent: /자리 만들기|다음/, loadedText: '등록된 슬롯 (1개)', focusTarget: heading('슬롯 등록'),
  },
  {
    name: '새 라운드 4단계', endpoint: 'round', ui: STEP4_UI,
    failureText: ROUND_FAILURE, absent: /슬롯을 1개 이상 등록해야 합니다|발송 조건/, loadedText: '슬롯 1개 등록됨', focusTarget: heading('검토·발송'),
  },
];

describe('운영진 화면 — 알리지 않던 불러오기 실패', () => {
  it.each(SCREENS)('$name', async ({ endpoint, failures = 1, isTarget, isMobile, ui, open, failureText, absent, loadedText, focusTarget }) => {
    if (isMobile) stubMobile();
    const { answer, requestCount } = failFirstThenHold(endpoint, { failures, isTarget });
    renderScreen(ui());
    await open?.();

    const retryButton = await retryButtonFor(failureText);
    if (absent) expect(document.body.textContent).not.toMatch(absent);
    await userEvent.click(retryButton);

    // 다시 받는 동안 — 같은 문구, 잠긴 같은 버튼, 초점
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveAccessibleDescription(failureText);
    expect(retryButton).toHaveFocus();
    if (absent) expect(document.body.textContent).not.toMatch(absent);

    // 또 실패 — 버튼이 풀리고 초점도 남는다. 요청은 누른 만큼만 나간다.
    await answer(fail());
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 시도'));
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveFocus();
    expect(requestCount()).toBe(failures + 1);

    // 성공 — 정상 화면으로 바뀌고 초점은 구역 제목으로
    await userEvent.click(retryButton);
    await answer(ok(LOADED[endpoint]));
    await waitFor(() => expect(retryButton).not.toBeInTheDocument());
    expect((await screen.findAllByText(loadedText)).length).toBeGreaterThan(0);
    expect(screen.queryByText(failureText)).not.toBeInTheDocument();
    await waitFor(() => expect(focusTarget()).toHaveFocus());
    expect(requestCount()).toBe(failures + 2);
  });

  it.each<{ name: string; endpoint: Endpoint; ui: () => ReactElement; failureText: string; pageName: string }>([
    { name: '모집 상세', endpoint: 'recruitment', ui: DETAIL_UI, failureText: RECRUITMENT_FAILURE, pageName: '모집 상세' },
    { name: '모집 수정', endpoint: 'recruitment', ui: EDIT_UI, failureText: RECRUITMENT_FAILURE, pageName: '모집 수정' },
    { name: '지원자 목록', endpoint: 'recruitment', ui: APPLICANTS_UI, failureText: RECRUITMENT_FAILURE, pageName: '지원자 관리' },
    { name: '지원자 상세', endpoint: 'applicantDetail', ui: APPLICANT_DETAIL_UI, failureText: '지원서를 불러오지 못했어요.', pageName: '지원자 상세' },
    { name: '새 모집', endpoint: 'me', ui: NEW_UI(), failureText: NEW_FAILURE, pageName: '신규 모집 작성' },
    { name: '새 모집 — 복제', endpoint: 'cloneSource', ui: NEW_UI({ cloneFrom: String(CLONE_SOURCE_ID) }), failureText: NEW_FAILURE, pageName: '모집 양식 복제' },
  ])('$name — 화면 전체가 실패 안내여도 제목(h1)이 하나 있다', async ({ endpoint, ui, failureText, pageName }) => {
    server.use(http.get(URL_OF[endpoint], () => fail()));
    renderScreen(ui());

    await retryButtonFor(failureText);
    expect(screen.getAllByRole('heading', { level: 1 }).map((title) => title.textContent)).toEqual([pageName]);
  });

  it('통계 — 모집을 받지 못해도 제목과 모집 상세로 가는 링크는 남는다', async () => {
    server.use(http.get(URL_OF.recruitment, () => fail()));
    renderScreen(STATS_UI());

    await retryButtonFor(RECRUITMENT_FAILURE);
    expect(screen.getAllByRole('heading', { level: 1 }).map((title) => title.textContent)).toEqual(['통계']);
    expect(screen.getByRole('link', { name: '모집 상세로 돌아가기' })).toHaveAttribute('href', '/manage/clubs/1/recruitments/10');
  });

  it('모집을 다시 받아 보니 남의 동아리 모집이면 레이아웃이 그대로 막는다', async () => {
    const { answer } = failFirstThenHold('recruitment', { failures: 2 });
    renderScreen(DETAIL_UI());

    await userEvent.click(await retryButtonFor(RECRUITMENT_FAILURE));
    await answer(ok({ ...RECRUITMENT, clubId: 25 }));

    expect(await screen.findByText('이 동아리의 모집 공고가 아닙니다.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '11기 신입 모집' })).not.toBeInTheDocument();
  });

  it('지원자 상세 — 면접을 쓰는 모집을 받지 못하면 상태를 바꿀 수 없고, 다시 받으면 면접 단계부터 나온다', async () => {
    const { answer } = failFirstThenHold('recruitment', { failures: 2 });
    renderScreen(APPLICANT_DETAIL_IN_LAYOUT_UI());

    const retryButton = await retryButtonFor(RECRUITMENT_FAILURE);
    // 안내의 버튼 말고는 누를 것이 없다.
    expect(screen.getAllByRole('button')).toEqual([retryButton]);

    await userEvent.click(retryButton);
    await answer(ok({ ...RECRUITMENT, useInterview: true }));
    expect((await screen.findAllByRole('button', { name: '면접 대상으로' })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: '합격으로' })).not.toBeInTheDocument();
  });

  it('지원자 상세 — 지원서가 먼저 와도 모집을 받기 전에는 상태 버튼을 그리지 않는다', async () => {
    // 레이아웃의 조회가 실패해 페이지가 다시 받는 동안 — 이때만 모집 없이 페이지가 붙는다.
    const { answer } = failFirstThenHold('recruitment');
    let wasAcceptShown = false;
    const observer = new MutationObserver(() => {
      if (screen.queryByRole('button', { name: '합격으로' })) wasAcceptShown = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const queryClient = renderScreen(APPLICANT_DETAIL_IN_LAYOUT_UI());
    await waitFor(() => expect(queryClient.getQueryState(applicationQueryKeys.applicantDetail(APPLICATION_ID))?.status).toBe('success'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByRole('status', { name: '지원자 정보 불러오는 중' })).toBeInTheDocument();

    await answer(ok({ ...RECRUITMENT, useInterview: true }));

    expect((await screen.findAllByRole('button', { name: '면접 대상으로' })).length).toBeGreaterThan(0);
    observer.disconnect();
    expect(wasAcceptShown).toBe(false);
  });

  it('지원자 상세 — 지원서와 모집이 함께 실패하면 안내는 하나이고, 한 번 누르면 둘 다 다시 받는다', async () => {
    const recruitment = failFirstThenHold('recruitment', { failures: 2 });
    const applicantDetail = failFirstThenHold('applicantDetail');
    renderScreen(APPLICANT_DETAIL_IN_LAYOUT_UI());
    await waitFor(() => expect([recruitment.requestCount(), applicantDetail.requestCount()]).toEqual([2, 1]));
    const retryButton = await retryButtonFor('지원서를 불러오지 못했어요.');
    expect(screen.getAllByText(/불러오지 못했어요/)).toHaveLength(1);
    expect(screen.getAllByRole('button')).toEqual([retryButton]);

    await userEvent.click(retryButton);
    await applicantDetail.answer(ok(APPLICANT_DETAIL));
    // 하나만 왔으면 같은 버튼이 잠긴 채 남아 초점을 잃지 않는다.
    await waitFor(() => expect(retryButton).toHaveAccessibleDescription(RECRUITMENT_FAILURE));
    expect(retryButton).toHaveAccessibleName('다시 불러오는 중');
    expect(retryButton).toHaveFocus();
    await recruitment.answer(ok(RECRUITMENT));

    await waitFor(() => expect(screen.getByRole('heading', { name: '지원자 정보' })).toHaveFocus());
    expect([recruitment.requestCount(), applicantDetail.requestCount()]).toEqual([3, 2]);
  });

  it('통계 — 모집과 통계가 함께 실패해도 안내는 하나이고, 한 번 누르면 모두 다시 받는다', async () => {
    server.use(...[URL_OF.recruitment, URL_OF.statsSummary, URL_OF.statsDaily, URL_OF.statsFunnel].map((url) => http.get(url, () => fail())));
    renderScreen(STATS_UI());
    const retryButton = await retryButtonFor(RECRUITMENT_FAILURE);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getAllByRole('button')).toEqual([retryButton]);
    expect(screen.queryByText(/불러올 수 없습니다/)).not.toBeInTheDocument();

    server.resetHandlers();
    await userEvent.click(retryButton);

    expect(await screen.findByText('일자별 데이터가 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText(/불러올 수 없습니다/)).not.toBeInTheDocument();
    await waitFor(() => expect(STATS_HEADING()).toHaveFocus());
  });

  it('통계 — 모집을 모르는 동안 0 을 보이지 않고, 다시 받아 외부 폼 모집이면 그 안내가 나온다', async () => {
    const { answer } = failFirstThenHold('recruitment');
    renderScreen(STATS_UI());

    expect(await screen.findByRole('status', { name: '모집 정보 불러오는 중' })).toBeInTheDocument();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole('heading', { name: '지원 현황' })).not.toBeInTheDocument();
    await answer(fail());
    await userEvent.click(await retryButtonFor(RECRUITMENT_FAILURE));
    await answer(ok({ ...RECRUITMENT, applicationMode: 'EXTERNAL' }));

    expect(await screen.findByText('외부 폼 모집은 지원서를 두잉에서 받지 않아 통계를 제공하지 않아요.')).toBeInTheDocument();
    await waitFor(() => expect(STATS_HEADING()).toHaveFocus());
  });

  it('검색한 지원자 목록이 실패하면 "없음"도 이전 검색의 사람·선택도 남기지 않는다', async () => {
    const { answer } = failFirstThenHold('applicants', { isTarget: (query) => query.get('q') === '박' });
    renderScreen(APPLICANTS_UI());
    // 표와 카드에 한 번씩 나온다.
    await userEvent.click((await screen.findAllByRole('checkbox', { name: /이준호/ }))[0]!);
    expect(screen.getByRole('region', { name: '일괄 처리 액션' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: '지원자 검색' }), '박');

    const retryButton = await retryButtonFor('지원자 목록을 불러오지 못했어요.');
    const expectOnlyFailure = () => {
      expect(screen.queryByText('이준호')).not.toBeInTheDocument();
      expect(screen.queryByText('검색 결과 없음')).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: '일괄 처리 액션' })).not.toBeInTheDocument();
      // 필터는 남고 상태별 숫자만 없다.
      expect(screen.getByRole('button', { name: '전체' }).textContent).toBe('전체');
      expect(screen.getByRole('button', { name: '필터 초기화' })).toBeInTheDocument();
    };
    expectOnlyFailure();
    await userEvent.click(retryButton);
    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 불러오는 중'));
    expectOnlyFailure();

    await answer(ok([applicant(2, '박서연')]));
    expect((await screen.findAllByText('박서연')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '전체 1명' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '지원자 관리' })).toHaveFocus());
  });

  it('새 모집은 실패한 조회를 한 번에 다시 받는다 — 모집 목록까지 받아 진행 중인 모집이 있으면 폼 대신 알린다', async () => {
    server.use(...[URL_OF.me, URL_OF.cloneSource, URL_OF.clubRecruitments].map((url) => http.get(url, () => fail())));
    renderScreen(NEW_UI({ cloneFrom: String(CLONE_SOURCE_ID) })());
    const retryButton = await retryButtonFor(NEW_FAILURE);
    expect(screen.getAllByRole('button')).toEqual([retryButton]);

    server.resetHandlers();
    server.use(http.get(URL_OF.clubRecruitments, () => ok([RECRUITMENT])));
    await userEvent.click(retryButton);

    expect(await screen.findByText('진행 중인 모집이 있어요')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: '신규 모집 작성' })).toHaveFocus());
  });
});

describe('운영진 화면 — 실패로 바꾸지 않는 것', () => {
  /** 떠 있는 조회를 모두 실패로 다시 받게 하고, 화면까지 닿게 한 바퀴 흘린다. */
  async function failRefetch(queryClient: QueryClient) {
    server.use(http.get('*', () => fail()));
    await act(async () => {
      await queryClient.refetchQueries({ type: 'active' });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it.each([
    { name: '모집 상세', ui: DETAIL_UI, loadedText: '지원 방식', failureText: RECRUITMENT_FAILURE },
    { name: '지원자 목록', ui: APPLICANTS_UI, loadedText: '이준호', failureText: '지원자 목록을 불러오지 못했어요.' },
    { name: '지원자 상세', ui: APPLICANT_DETAIL_IN_LAYOUT_UI, loadedText: /컴퓨터공학과/, failureText: /지원서를 불러오지 못했어요|모집 정보를 불러오지 못했어요/ },
    { name: '통계의 모집', ui: STATS_UI, loadedText: '지원 현황', failureText: RECRUITMENT_FAILURE },
    { name: '회비 정책', ui: () => <ClubFeesPage clubId={CLUB_ID} />, loadedText: /월 회비/, failureText: '회비 정책을 불러오지 못했어요.' },
    { name: '수납 현황', ui: () => <ClubFeesPage clubId={CLUB_ID} initialTab="bill" />, loadedText: '수납률', failureText: '수납 현황을 불러오지 못했어요.' },
    { name: '새 라운드 3단계', ui: STEP3_UI, loadedText: '등록된 슬롯 (1개)', failureText: '면접 시간을 불러오지 못했어요.' },
  ])('$name — 받은 것이 있으면 다시 받기만 실패해도 그대로 둔다', async ({ ui, loadedText, failureText }) => {
    const queryClient = renderScreen(ui());
    await screen.findAllByText(loadedText);

    await failRefetch(queryClient);

    expect(queryClient.getQueryCache().getAll().some((query) => query.state.status === 'error')).toBe(true);
    expect(screen.getAllByText(loadedText).length).toBeGreaterThan(0);
    expect(screen.queryByText(failureText)).not.toBeInTheDocument();
  });

  it.each([
    { name: '모집 수정', ui: EDIT_UI },
    { name: '새 모집', ui: NEW_UI() },
    { name: '양식 복제', ui: NEW_UI({ cloneFrom: String(CLONE_SOURCE_ID) }) },
  ])('$name — 폼을 연 뒤 다시 받기만 실패해도 쓰던 글이 남는다', async ({ ui }) => {
    const queryClient = renderScreen(ui());
    const titleInput = await screen.findByPlaceholderText('모집 공고 제목을 입력하세요');
    fireEvent.change(titleInput, { target: { value: '쓰던 제목' } });

    await failRefetch(queryClient);

    expect(titleInput).toBeInTheDocument();
    expect(titleInput).toHaveValue('쓰던 제목');
  });

  it('새 모집의 모집 목록만 실패하면 폼이 열리고, 목록을 다시 받는 동안에도 쓰던 글이 남는다', async () => {
    const { answer } = failFirstThenHold('clubRecruitments');
    const queryClient = renderScreen(NEW_UI()());
    const titleInput = await screen.findByPlaceholderText('모집 공고 제목을 입력하세요');
    expect(screen.queryByText(NEW_FAILURE)).not.toBeInTheDocument();
    fireEvent.change(titleInput, { target: { value: '쓰던 제목' } });

    const refetched = queryClient.refetchQueries({ queryKey: clubQueryKeys.recruitments(CLUB_ID) });
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(titleInput).toBeInTheDocument();
    await answer(fail());
    await act(() => refetched);
    expect(titleInput).toBeInTheDocument();
    expect(titleInput).toHaveValue('쓰던 제목');
  });

  it('새 라운드 3단계(PC) — 불러오기와 만들기가 모두 실패해도 적던 날짜와 시각이 남는다', async () => {
    const { answer } = failFirstThenHold('round');
    renderScreen(STEP3_UI());
    // 한 번도 받지 못했으면 폼을 열지 않는다 — 열어 두면 만들기 실패 뒤의 다시 받기가 로딩으로 폼을 내린다.
    const retryButton = await retryButtonFor('면접 시간을 불러오지 못했어요.');
    expect(screen.queryByLabelText('시작 날짜')).not.toBeInTheDocument();
    await userEvent.click(retryButton);
    await answer(ok({ ...ROUND, slots: [] }));
    fireEvent.change(await screen.findByLabelText('시작 날짜'), { target: { value: '2099-08-01' } });
    fireEvent.change(screen.getByLabelText('시작 시각'), { target: { value: '13:00' } });
    fireEvent.change(screen.getByLabelText('종료 시각'), { target: { value: '15:00' } });

    let refetchCount = 0;
    server.use(
      http.post('*/leader/interview-rounds/42/slots', () => fail()),
      http.get(URL_OF.round, () => {
        refetchCount += 1;
        return fail();
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: '슬롯 생성' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await waitFor(() => expect(refetchCount).toBe(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.getByLabelText('시작 날짜')).toHaveValue('2099-08-01');
    expect(screen.getByLabelText('시작 시각')).toHaveValue('13:00');
    expect(screen.getByLabelText('종료 시각')).toHaveValue('15:00');
  });

  it.each([
    { name: '지원자 목록', endpoint: 'applicants', ui: APPLICANTS_UI, emptyText: '지원자가 아직 없습니다' },
    { name: '회비 정책', endpoint: 'policies', ui: () => <ClubFeesPage clubId={CLUB_ID} />, emptyText: '아직 등록된 회비 정책이 없습니다.' },
    { name: '청구 발행 창의 정책', endpoint: 'policies', ui: () => <GenerateBillsDialog clubId={CLUB_ID} onClose={vi.fn()} />, emptyText: /발행할 수 있는 활성 정책이 없습니다/ },
    { name: '수동 매칭 창의 부원', endpoint: 'members', ui: MATCH_UI, emptyText: '검색 결과 없음' },
    {
      name: '납부 내역 창', endpoint: 'payments',
      ui: () => <PaymentHistory clubId={CLUB_ID} bill={BILL} memberName="김유신" onClose={vi.fn()} />, emptyText: '기록된 납부가 없습니다.',
    },
  ] satisfies { name: string; endpoint: Endpoint; ui: () => ReactElement; emptyText: string | RegExp }[])(
    '$name — 진짜로 비었으면 기존 빈 안내다',
    async ({ endpoint, ui, emptyText }) => {
      server.use(http.get(URL_OF[endpoint], () => ok([])));
      renderScreen(ui());

      expect(await screen.findByText(emptyText)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    },
  );
});
