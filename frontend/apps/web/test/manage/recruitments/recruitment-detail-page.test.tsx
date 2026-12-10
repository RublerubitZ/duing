import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, todayKstDateString } from '@duing/hooks';
import type {
  InterviewRoundSummary,
  RecruitmentDisplayStatus,
  RecruitmentQuestionItem,
  RecruitmentStatus,
  StatsSummary,
} from '@duing/types';
import RecruitmentDetailPage from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/page';

// 운영진 모집 상세 페이지 — useInterview 토글에 따른 "면접 관리" 링크 노출 +
// 지원 현황 요약/지원자 수 노출 검증. 다른 페이지 테스트와 동일하게 MSW + ApiClient 조합.

// 삭제 성공 후 목록으로 이동하는 useGuardedRouter 가 내부적으로 next/navigation 의 useRouter 를
// 쓰므로, AppRouterContext 없이 렌더하는 이 테스트에서도 통과하도록 모킹한다.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

const CLUB_ID = 1;
const RECRUITMENT_ID = 10;

// 상세 페이지가 통계 요약(stats/summary)을 1회 호출하므로 onUnhandledRequest:'error' 에서
// 항상 핸들러가 필요하다. 기본 핸들러를 setupServer 에 등록해 resetHandlers 후에도 유지한다.
function statsSummaryHandler(summary: Partial<StatsSummary> = {}) {
  return http.get(`*/leader/recruitments/${RECRUITMENT_ID}/stats/summary`, () =>
    HttpResponse.json({
      ok: true,
      data: {
        total: 0,
        submitted: 0,
        onHold: 0,
        interviewPending: 0,
        accepted: 0,
        rejected: 0,
        capacity: 10,
        ratio: 0,
        ...summary,
      },
      message: null,
    }),
  );
}

// 할 일 카드 — 면접 사용 진행 중이면 면접 대기열, 지원 완료 > 0 이면 지원 완료 목록을 부른다.
const emptyCandidatesHandler = http.get(`*/leader/recruitments/${RECRUITMENT_ID}/interview-round-candidates`, () =>
  HttpResponse.json({ ok: true, data: [], message: null }),
);
function submittedApplicantsHandler(applicants: unknown[] = []) {
  return http.get(`*/leader/recruitments/${RECRUITMENT_ID}/applications`, () =>
    HttpResponse.json({ ok: true, data: applicants, message: null }),
  );
}

function closedViaHandler(closedViaItems: { recruitmentId: number; closedVia: string }[]) {
  return http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, () =>
    HttpResponse.json({ ok: true, data: closedViaItems, message: null }),
  );
}
// 마감된 모집 상세는 마감 경로(#1583)를 묻는다 — 기본은 기록 없음.
const server = setupServer(
  statsSummaryHandler(),
  emptyCandidatesHandler,
  submittedApplicantsHandler(),
  closedViaHandler([]),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

type RecruitmentDetailMockOpts = {
  questions?: string[];
  questionItems?: RecruitmentQuestionItem[];
  /** 저장 상태·표시 상태를 따로 준다 — 만료-OPEN(OPEN + CLOSED) 구간 검증용. */
  status?: RecruitmentStatus;
  displayStatus?: RecruitmentDisplayStatus;
  /** 서버가 내려주는 파생 값. 기본값만 서버 규칙을 흉내 내고, 필요하면 테스트가 직접 지정한다. */
  effectivelyOpen?: boolean;
  /** 기간 — 상시모집(endDate null)·시작일 당일 접수 마감 잠금 검증용. */
  startDate?: string;
  endDate?: string | null;
};

function mockRecruitmentDetail(
  useInterview: boolean,
  {
    questions = [],
    questionItems,
    status = 'OPEN',
    displayStatus = 'OPEN',
    effectivelyOpen = status === 'OPEN' && displayStatus !== 'CLOSED',
    startDate = '2099-01-01',
    endDate = '2099-02-01',
  }: RecruitmentDetailMockOpts = {},
) {
  return http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
    HttpResponse.json({
      ok: true,
      data: {
        id: RECRUITMENT_ID,
        clubId: CLUB_ID,
        clubName: '테스트 동아리',
        title: '테스트 모집',
        startDate,
        endDate,
        capacity: 10,
        status,
        displayStatus,
        effectivelyOpen,
        applicationMode: 'SELF',
        externalFormUrl: null,
        useInterview,
        targetRole: 'MEMBER',
        content: null,
        questions,
        ...(questionItems === undefined ? {} : { questionItems }),
        interviewStartDate: null,
        interviewEndDate: null,
        showApplicantCount: false,
        applicantCount: null,
      },
      message: null,
    }),
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage(
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  }),
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }

  // React 19 의 use(thenable) 가 정상 fulfilled 상태로 재진입 없이 동기적으로 값을 꺼내가도록
  // status/value 가 미리 태깅된 thenable 을 전달한다 (server-rendered params 와 동일 모양).
  // 일반 Promise.resolve 를 넘기면 use 가 한 번 suspend 한 뒤 microtask 가 act 경계를 벗어나
  // jsdom + vitest 환경에서 영구 loading 으로 막힌다.
  const paramsValue = {
    clubId: String(CLUB_ID),
    recruitmentId: String(RECRUITMENT_ID),
  };
  const params = Object.assign(Promise.resolve(paramsValue), {
    status: 'fulfilled' as const,
    value: paramsValue,
  });

  return render(
    <Wrapper>
      <Suspense fallback={<p>loading…</p>}>
        <RecruitmentDetailPage params={params} />
      </Suspense>
    </Wrapper>,
  );
}

/** 빈 라운드 목록 핸들러 — InterviewStageChip 이 useInterviewRoundsQuery 를 호출하므로 필요 */
const EMPTY_ROUNDS_HANDLER = http.get(
  `*/recruitments/${RECRUITMENT_ID}/interview-rounds`,
  () => HttpResponse.json({ ok: true, data: [], message: null }),
);

describe('RecruitmentDetailPage — 면접 관리 진입 링크 (Issue 1)', () => {
  it('useInterview=true 면 "면접 관리" 링크가 노출된다', async () => {
    server.use(mockRecruitmentDetail(true), EMPTY_ROUNDS_HANDLER);

    renderPage();

    // 면접 관리 링크는 액션 버튼 + 단계 칩 영역 총 두 곳 이상 노출될 수 있다
    const links = await screen.findAllByRole('link', { name: '면접 관리' });
    expect(links.length).toBeGreaterThanOrEqual(1);
    expect(links[0]).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/interview`,
    );
  });

  it('useInterview=false 면 "면접 관리" 링크가 노출되지 않는다', async () => {
    // useInterview=false 시 InterviewStageChip 자체가 미렌더링되므로 rounds 요청 없음
    server.use(mockRecruitmentDetail(false));

    renderPage();

    // 다른 액션 버튼이 먼저 떠야 페이지 로딩이 끝났음을 알 수 있다.
    // 지원자 수 배지가 라벨에 붙을 수 있으므로 부분 일치로 찾는다.
    await screen.findByRole('link', { name: /지원자 관리/ });
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: '면접 관리' })).not.toBeInTheDocument(),
    );
  });
});

describe('RecruitmentDetailPage — 지원 현황 요약 + 지원자 수 (모집 관리 UX 개선)', () => {
  it('통계 요약이 오면 지원자 관리 버튼에 지원자 수가, 요약 칩에 합격·합격률이 노출된다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      statsSummaryHandler({ total: 14, accepted: 5, capacity: 10, ratio: 0.5 }),
    );

    renderPage();

    // 지원자 관리 버튼 라벨에 총 지원자 수(14)가 함께 노출된다.
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /지원자 관리\s*14/ }),
      ).toBeInTheDocument(),
    );

    // 요약 칩 — 합격 인원과 합격률(50.0%) 미리보기.
    expect(screen.getByText('합격')).toBeInTheDocument();
    expect(screen.getByText('50.0%')).toBeInTheDocument();
  });

  it('통계 요약 호출이 실패하면 요약 칩과 지원자 수 없이 버튼만 정상 노출된다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      http.get(`*/leader/recruitments/${RECRUITMENT_ID}/stats/summary`, () =>
        HttpResponse.json({ ok: false, data: null, message: 'error' }, { status: 500 }),
      ),
    );

    renderPage();

    // 지원자 관리 링크는 숫자 없이도 항상 활성으로 노출된다(버그/비활성 아님).
    const applicantsLink = await screen.findByRole('link', { name: /지원자 관리/ });
    expect(applicantsLink).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/applicants`,
    );
    // 합격률 미리보기 칩은 데이터가 없으므로 렌더되지 않는다.
    expect(screen.queryByText('합격률')).not.toBeInTheDocument();
  });
});

describe('RecruitmentDetailPage — 지원 질문 유형·선택지 표시', () => {
  it('questionItems 가 오면 질문마다 유형·필수 여부 배지와 선택지 목록이 노출된다', async () => {
    server.use(
      mockRecruitmentDetail(false, {
        questions: ['지원 동기는?', '주 활동 요일은?'],
        questionItems: [
          { id: 'q-text', text: '지원 동기는?', type: 'TEXT', required: true, choices: [] },
          {
            id: 'q-single',
            text: '주 활동 요일은?',
            type: 'SINGLE_CHOICE',
            required: false,
            choices: [
              { id: 'c-mon', label: '월요일' },
              { id: 'c-tue', label: '화요일' },
            ],
          },
        ],
      }),
    );

    renderPage();

    expect(await screen.findByText('지원 질문')).toBeInTheDocument();
    expect(screen.getByText('지원 동기는?')).toBeInTheDocument();
    expect(screen.getByText('주 활동 요일은?')).toBeInTheDocument();

    // 유형 배지 — 리더 빌더의 라벨과 동일한 표기
    expect(screen.getByText('주관식')).toBeInTheDocument();
    expect(screen.getByText('객관식(단일 선택)')).toBeInTheDocument();

    // 필수/선택 표시
    expect(screen.getByText('필수')).toBeInTheDocument();
    expect(screen.getByText('선택')).toBeInTheDocument();

    // 선택형 질문의 선택지 라벨
    expect(screen.getByText('월요일')).toBeInTheDocument();
    expect(screen.getByText('화요일')).toBeInTheDocument();
  });

  it('questionItems 가 없으면(구 BE 시차) 기존 질문 텍스트 목록으로 fallback 한다', async () => {
    server.use(mockRecruitmentDetail(false, { questions: ['지원 동기는?'] }));

    renderPage();

    expect(await screen.findByText('지원 질문')).toBeInTheDocument();
    expect(screen.getByText('지원 동기는?')).toBeInTheDocument();
    // 유형 배지는 questionItems 가 있을 때만 렌더된다.
    expect(screen.queryByText('주관식')).not.toBeInTheDocument();
  });
});

describe('RecruitmentDetailPage — 면접 진행 단계표시 칩 (§10.5)', () => {
  it('COLLECTING 라운드가 있으면 "응답 대기 2/3" 형식의 단계 칩이 노출된다', async () => {
    server.use(
      mockRecruitmentDetail(true),
      http.get(`*/recruitments/${RECRUITMENT_ID}/interview-rounds`, () =>
        HttpResponse.json({
          ok: true,
          data: [
            {
              roundId: 99,
              title: '1차 면접',
              status: 'COLLECTING',
              availabilityDeadline: '2026-07-10T18:00:00',
              location: '공학관',
              totalMemberCount: 3,
              respondedMemberCount: 2,
            },
          ],
          message: null,
        }),
      ),
    );

    renderPage();

    // 단계 칩 — "응답 대기 n/N" 형식
    await waitFor(() => {
      expect(screen.getByText(/응답 대기/)).toBeInTheDocument();
    });
    expect(screen.getByText(/2\/3/)).toBeInTheDocument();
  });

  it('라운드가 없으면 단계 칩에 "면접 대상 선정 전" 이 보인다', async () => {
    server.use(
      mockRecruitmentDetail(true),
      http.get(`*/recruitments/${RECRUITMENT_ID}/interview-rounds`, () =>
        HttpResponse.json({ ok: true, data: [], message: null }),
      ),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('면접 대상 선정 전')).toBeInTheDocument();
    });
  });

  const stageRound = (over: Partial<InterviewRoundSummary>): InterviewRoundSummary => ({
    roundId: 99, title: '1차 면접', status: 'COLLECTING', availabilityDeadline: null, location: null,
    totalMemberCount: 3, respondedMemberCount: 3, ...over,
  });
  const noMembers = { totalMemberCount: 0, respondedMemberCount: 0 };

  // 서버는 최신 라운드를 앞에 준다 — 인원 0 라운드가 앞에 오는 순서로 본다.
  it.each<[string, InterviewRoundSummary[], string]>([
    ['응답 수집 인원 0 뿐이면 인원 없음', [stageRound(noMembers)], '라운드 인원 없음'],
    ['배정 검토 인원 0 뿐이면 인원 없음', [stageRound({ status: 'ASSIGNING', ...noMembers })], '라운드 인원 없음'],
    ['인원 0 과 취소 라운드뿐이면 인원 없음', [stageRound(noMembers), stageRound({ roundId: 98, status: 'CANCELLED', ...noMembers })], '라운드 인원 없음'],
    ['인원 0 라운드 뒤에 확정 라운드가 있으면 그 단계', [stageRound(noMembers), stageRound({ roundId: 98, status: 'SCHEDULED' })], '면접 확정'],
    ['인원 0 라운드 뒤에 응답 수집 라운드가 있으면 그 단계', [stageRound(noMembers), stageRound({ roundId: 98, respondedMemberCount: 1 })], '응답 대기 1/3'],
    ['인원 0 뒤에 라운드가 여럿이면 그중 최신 단계', [stageRound(noMembers), stageRound({ roundId: 98, status: 'ASSIGNING' }), stageRound({ roundId: 97, status: 'SCHEDULED' })], '배정 검토 중'],
    ['확정은 인원 0 이어도 면접 확정', [stageRound({ status: 'SCHEDULED', ...noMembers })], '면접 확정'],
    ['취소 라운드뿐이면 선정 전 그대로', [stageRound({ status: 'CANCELLED', ...noMembers })], '면접 대상 선정 전'],
    // 인원 0 초안도 건너뛰지 않는다(새 라운드 생성을 막는다) — 이어 쓸 수 없어 정리 문맥으로 보인다.
    ['초안이 인원 0 이면 정리 필요', [stageRound({ status: 'DRAFT', ...noMembers })], '라운드 정리 필요'],
    ['인원 있는 초안은 작성 중', [stageRound({ status: 'DRAFT', totalMemberCount: 2, respondedMemberCount: 0 })], '라운드 작성 중'],
    ['발송 직후 응답 0/3 은 응답 대기', [stageRound({ respondedMemberCount: 0 })], '응답 대기 0/3'],
    ['배정 검토 1명이면 검토 중', [stageRound({ status: 'ASSIGNING', totalMemberCount: 1, respondedMemberCount: 0 })], '배정 검토 중'],
  ])('단계 칩 — %s', async (_name, rounds, expectedLabel) => {
    server.use(
      mockRecruitmentDetail(true),
      http.get(`*/recruitments/${RECRUITMENT_ID}/interview-rounds`, () =>
        HttpResponse.json({ ok: true, data: rounds, message: null }),
      ),
    );

    renderPage();

    expect(await screen.findByText(expectedLabel)).toBeInTheDocument();
  });

  // DESIGN.md 콘솔 상태 배지 규약 — 해당 없음은 중립 배지.
  it('단계 칩 — 라운드 인원 없음은 중립 배지로 그린다', async () => {
    server.use(
      mockRecruitmentDetail(true),
      http.get(`*/recruitments/${RECRUITMENT_ID}/interview-rounds`, () =>
        HttpResponse.json({ ok: true, data: [stageRound(noMembers)], message: null }),
      ),
    );

    renderPage();

    const chip = await screen.findByText('라운드 인원 없음');
    expect(chip).toHaveClass('bg-paper', 'text-charcoal-2', 'ring-1', 'ring-inset', 'ring-line');
    expect(chip).not.toHaveClass('bg-graysoft');
  });
});

// 수제 오버레이였던 마감 확인을 공용 ConfirmDialog 로 교체한 변경을 고정한다.
// 교체로 포커스 트랩·ESC·오류 표시가 생겼고, 실패해도 모달을 닫지 않는 공통 규칙을 따른다.
describe('RecruitmentDetailPage — 마감 확인 모달', () => {
  it('미결 지원서가 있으면 건수와 조회 전용 전환을 경고한다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      EMPTY_ROUNDS_HANDLER,
      statsSummaryHandler({ total: 6, submitted: 2, onHold: 1, interviewPending: 1, accepted: 2 }),
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '모집 마감' }));
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByText('4건')).toBeInTheDocument();
    expect(within(dialog).getByText(/합격·불합격 확정만 할 수 있습니다/)).toBeInTheDocument();
  });

  it('마감 실패 시 모달을 유지하고 모달 안에서 안내한다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      EMPTY_ROUNDS_HANDLER,
      http.patch(`*/leader/recruitments/${RECRUITMENT_ID}/close`, () =>
        HttpResponse.json(
          { ok: false, message: '이미 마감된 모집입니다.', data: null },
          { status: 409 },
        ),
      ),
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '모집 마감' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '마감' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('이미 마감된 모집입니다.');
    // 페이지 본문에 그리면 오버레이·aria-hidden 뒤에 갇힌다 — 접근 가능한 위치인지 확인한다.
    expect(alert.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('마감을 취소하면 요청이 나가지 않고 다시 열어도 이전 오류가 남지 않는다', async () => {
    let closeCalls = 0;
    server.use(
      mockRecruitmentDetail(false),
      EMPTY_ROUNDS_HANDLER,
      http.patch(`*/leader/recruitments/${RECRUITMENT_ID}/close`, () => {
        closeCalls += 1;
        return HttpResponse.json(
          { ok: false, message: '이미 마감된 모집입니다.', data: null },
          { status: 409 },
        );
      }),
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '모집 마감' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '마감' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: '모집 마감' }));
    const reopened = await screen.findByRole('dialog');
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument();
    expect(closeCalls).toBe(1);
  });
});

describe('RecruitmentDetailPage — 상시모집 접수 마감 안내', () => {
  it('시작일 당일에는 접수 마감이 잠기고, 바로 끝내려면 모집 마감을 쓰라고 안내한다', async () => {
    server.use(
      mockRecruitmentDetail(false, {
        displayStatus: 'ALWAYS_OPEN',
        startDate: todayKstDateString(new Date()),
        endDate: null,
      }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    expect(await screen.findByRole('button', { name: '접수 마감' })).toBeDisabled();
    expect(screen.getByText(/모집 마감을 이용해주세요/)).toBeInTheDocument();
  });
});

// 만료-OPEN(#894): 마감일은 지났지만 수동 마감 전인 구간. 백엔드는 이 모집을 여전히 OPEN 으로 다뤄
// 수정·마감을 허용하므로, 화면도 액션을 raw status 로만 막고 '마감'이라 단정하지 않아야 한다.
describe('RecruitmentDetailPage — 마감일 경과·수동 마감 전(만료-OPEN)', () => {
  it('마감·수정 액션이 그대로 보이고 배너가 마감을 단정하지 않는다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'OPEN', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    expect(await screen.findByRole('button', { name: '모집 마감' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '수정' })).toBeInTheDocument();
    expect(screen.queryByText('이미 마감된 모집입니다.')).not.toBeInTheDocument();
    // 기간 종료 안내의 완성 문장은 통계 요약(자동 마감 전망)이 온 뒤에 채워진다(#1572) — 상세 조회만 기다리면 경합이다.
    expect(await screen.findByText(/남은 지원자 심사를 이어서 진행/)).toBeInTheDocument();
    expect(screen.getByText(/모집 기간이 끝났지만 아직 마감 전이에요/)).toBeInTheDocument();
    // 상태 칩도 '모집마감'이 아니라 기간 종료로 표기한다.
    expect(screen.getByText('기간 종료')).toBeInTheDocument();
    expect(screen.queryByText('모집마감')).not.toBeInTheDocument();
  });

  it('실제로 마감(raw CLOSED)되면 마감·수정 액션이 사라지고 마감 배너만 남는다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    expect(await screen.findByText('이미 마감된 모집입니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '모집 마감' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '수정' })).not.toBeInTheDocument();
    expect(screen.queryByText(/모집 기간이 끝났지만 아직 마감 전이에요/)).not.toBeInTheDocument();
  });

  it('마감 경로가 기록돼 있으면 마감 배너에 경로를 붙인다 — 사람 이름은 없다(#1583)', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
      closedViaHandler([{ recruitmentId: RECRUITMENT_ID, closedVia: 'AUTO' }]),
    );

    renderPage();

    expect(await screen.findByText('이미 마감된 모집입니다 · 자동 마감(종료 7일 경과)')).toBeInTheDocument();
  });

  it('마감 경로 조회가 막히면(운영 중단 403 등) 배너 문장만 그대로 두고 오류를 띄우지 않는다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
      http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, () =>
        HttpResponse.json({ ok: false, data: null, message: '운영 중단된 동아리입니다.' }, { status: 403 }),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } },
    });
    renderPage(queryClient);

    // 403 이 실제로 도착해 쿼리가 error 로 끝난 뒤에 단정한다 — 응답 전에 보면 거짓 통과한다.
    await waitFor(() =>
      expect(queryClient.getQueryState(['clubs', CLUB_ID, 'recruitments', 'closed-via'])?.status).toBe('error'),
    );
    expect(screen.getByText('이미 마감된 모집입니다.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('운영 중단된 동아리입니다.')).toBeNull();
  });

  it('진행 중 모집 상세는 마감 경로를 묻지 않는다', async () => {
    let closedViaRequested = false;
    server.use(
      mockRecruitmentDetail(false),
      EMPTY_ROUNDS_HANDLER,
      http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, () => {
        closedViaRequested = true;
        return HttpResponse.json({ ok: true, data: [], message: null });
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } },
    });
    renderPage(queryClient);

    expect(await screen.findByRole('heading', { name: '테스트 모집' })).toBeInTheDocument();
    // 진행 중이면 훅에 clubId 대신 undefined 를 넘긴다 — 동아리 키로는 쿼리가 아예 없거나, 있어도 쉬고 있어야 한다.
    const closedViaState = queryClient.getQueryState(['clubs', CLUB_ID, 'recruitments', 'closed-via']);
    expect(closedViaState === undefined || closedViaState.fetchStatus === 'idle').toBe(true);
    expect(closedViaRequested).toBe(false);
  });
});

// #1572: 기간 종료 안내가 서버 자동 마감 전망(통계 요약)으로 무엇이 막는지·언제 닫히는지를 말한다.
describe('RecruitmentDetailPage — 자동 마감 전망 안내', () => {
  it('결과를 다 정했는데 끝나지 않은 면접 라운드가 막으면 라운드를 정리하라고 알린다(운영 모집 80 모양)', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'OPEN', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
      statsSummaryHandler({
        total: 3,
        accepted: 2,
        rejected: 1,
        autoClose: { closesOn: '2026-12-08', gracePeriodOver: true, undecidedApplicationCount: 0, inProgressRoundCount: 1 },
      }),
    );

    renderPage();

    expect(
      await screen.findByText(/끝나지 않은 면접 라운드 1개가 남아 있어 자동으로 마감되지 않아요/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/남은 지원자 심사를 이어서 진행/)).not.toBeInTheDocument();
  });

  it('통계 요약을 받기 전에는 첫 문장으로 자리만 잡고 완성 문장을 채우지 않는다 — 낭독 영역이 문장을 두 번 읽지 않게', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'OPEN', displayStatus: 'CLOSED' }),
      EMPTY_ROUNDS_HANDLER,
      http.get(`*/leader/recruitments/${RECRUITMENT_ID}/stats/summary`, async () => {
        await delay('infinite');
      }),
    );

    renderPage();

    expect(await screen.findByRole('button', { name: '모집 마감' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('모집 기간이 끝났지만 아직 마감 전이에요.');
    expect(screen.getByRole('status')).not.toHaveTextContent('자동으로 마감');
  });
});

// #943: 상태 칩 색은 공용 맵(house pill)에서 받는다 — 직접 지정 팔레트가 섞이지 않게 고정.
describe('RecruitmentDetailPage — 상태 칩 house pill', () => {
  it.each([
    { status: 'OPEN', displayStatus: 'OPEN', badge: ['pill'], absent: 'pill-outline' },
    { status: 'CLOSED', displayStatus: 'CLOSED', badge: ['pill', 'pill-outline'], absent: 'bg-slate-100' },
    { status: 'OPEN', displayStatus: 'CLOSED', badge: ['pill', 'pill-warm-outline'], absent: 'pill-outline' },
  ] as const)('$status/$displayStatus → $badge', async ({ status, displayStatus, badge, absent }) => {
    server.use(mockRecruitmentDetail(false, { status, displayStatus }), EMPTY_ROUNDS_HANDLER);

    renderPage();

    const chip = (await screen.findByText('모집 상태')).parentElement!;
    expect(chip).toHaveClass(...badge);
    expect(chip).not.toHaveClass(absent);
    expect(chip.className).not.toMatch(/bg-(emerald|slate|amber)-/);
  });
});

describe('RecruitmentDetailPage — 이 모집에서 할 일 카드', () => {
  it('진행 중 자체 폼이면 헤더 아래 카드가 할 일과 먼저 볼 지원서를 실제 응답으로 그린다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      statsSummaryHandler({ total: 3, submitted: 2, onHold: 1, oldestPendingSubmittedAt: '2026-10-20T01:00:00Z' }),
      submittedApplicantsHandler([
        { applicationId: 21, userId: 1, userName: '박지후', studentId: '20260021', college: 'GLOBAL_BUSINESS', major: '경영학과', grade: 'FRESHMAN',
          answers: [], status: 'SUBMITTED', submittedAt: '2026-10-25T01:00:00Z', interviewStartAt: null, myScore: null },
        { applicationId: 20, userId: 2, userName: '김서연', studentId: '20260020', college: 'GLOBAL_BUSINESS', major: '경영학과', grade: 'FRESHMAN',
          answers: [], status: 'SUBMITTED', submittedAt: '2026-10-20T01:00:00Z', interviewStartAt: null, myScore: null },
      ]),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '이 모집에서 할 일' });
    expect(await within(card).findByText('검토 대기 지원자 3명')).toBeInTheDocument();
    const preview = await within(card).findByRole('region', { name: '먼저 볼 지원서' });
    const names = within(preview).getAllByRole('listitem').map((row) => row.textContent ?? '');
    expect(names[0]).toContain('김서연');
    expect(names[1]).toContain('박지후');
  });

  it('자동 마감을 막는 발송 전 라운드는 할 일 줄로 보인다 — 기간 종료 안내와 "할 일 없음"이 부딪히지 않게', async () => {
    server.use(
      mockRecruitmentDetail(true, { status: 'OPEN', displayStatus: 'CLOSED' }),
      http.get(`*/recruitments/${RECRUITMENT_ID}/interview-rounds`, () =>
        HttpResponse.json({
          ok: true,
          data: [{ roundId: 99, title: '1차 면접', status: 'DRAFT', availabilityDeadline: null, location: null, totalMemberCount: 2, respondedMemberCount: 0 }],
          message: null,
        }),
      ),
      statsSummaryHandler({
        total: 3,
        accepted: 2,
        rejected: 1,
        autoClose: { closesOn: '2026-12-08', gracePeriodOver: true, undecidedApplicationCount: 0, inProgressRoundCount: 1 },
      }),
    );

    renderPage();

    expect(await screen.findByText(/끝나지 않은 면접 라운드 1개가 남아 있어 자동으로 마감되지 않아요/)).toBeInTheDocument();
    const card = await screen.findByRole('region', { name: '이 모집에서 할 일' });
    // 카드는 로딩 중에도 바로 그려진다 — 줄을 기다린 뒤에 부재를 본다.
    expect(await within(card).findByText('면접 일정 미확정')).toBeInTheDocument();
    expect(within(card).queryByText('지금 처리할 일이 없어요.')).not.toBeInTheDocument();
  });
});

// #1635: 삭제 버튼은 서버가 내려 준 삭제 가능 여부로만 보인다 — 지원자 수(목록 기준)는 탈퇴한 지원자의 지원서를
// 빼지만 서버 삭제 가드는 그 지원서도 이력으로 세므로, 수로 판정하면 버튼을 눌렀을 때 409 가 난다.
describe('RecruitmentDetailPage — 삭제 버튼(서버 삭제 가능 여부)', () => {
  it('마감 모집이라도 서버가 삭제할 수 없다고 하면 지원자가 0명이어도 삭제 버튼이 없다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      statsSummaryHandler({ total: 0, deletable: false }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    expect(await screen.findByText('이미 마감된 모집입니다.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument());
  });

  it('서버가 삭제할 수 있다고 하면 마감 모집에 삭제 버튼이 보인다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      statsSummaryHandler({ total: 0, deletable: true }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    const deleteButton = await screen.findByRole('button', { name: '삭제' });
    await waitFor(() => expect(deleteButton).toBeEnabled());
    expect(deleteButton).not.toHaveClass('invisible');
  });

  it('같은 화면에서 모집을 마감하면 통계를 다시 받아 삭제 버튼이 바로 보인다', async () => {
    server.use(
      mockRecruitmentDetail(false),
      statsSummaryHandler({ total: 0, deletable: false }),
      EMPTY_ROUNDS_HANDLER,
      http.patch(`*/leader/recruitments/${RECRUITMENT_ID}/close`, () => {
        // 마감 뒤 다시 받는 상세·통계는 마감된 값으로 답한다 — 통계를 다시 받지 않으면 진행 중일 때의 false 가 남는다.
        server.use(
          mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
          statsSummaryHandler({ total: 0, deletable: true }),
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '모집 마감' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '마감' }));

    expect(await screen.findByText('이미 마감된 모집입니다.')).toBeInTheDocument();
    const deleteButton = await screen.findByRole('button', { name: '삭제' });
    await waitFor(() => expect(deleteButton).toBeEnabled());
    expect(deleteButton).not.toHaveClass('invisible');
  });

  it('통계 요약에 삭제 가능 여부가 없으면(옛 백엔드) 삭제 버튼을 보이지 않는다', async () => {
    server.use(
      mockRecruitmentDetail(false, { status: 'CLOSED', displayStatus: 'CLOSED' }),
      statsSummaryHandler({ total: 0 }),
      EMPTY_ROUNDS_HANDLER,
    );

    renderPage();

    expect(await screen.findByText('이미 마감된 모집입니다.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: '삭제' })).not.toBeInTheDocument());
  });
});
