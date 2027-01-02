import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import type { PathParams } from 'msw';
import type { DraftAnswer, RecruitmentDetail, RecruitmentQuestionItem, UpsertDraftPayload } from '@duing/types';
import { createApiClient, registerConnectivityAdapter } from '@duing/api';
import { ApiClientProvider, applicationQueryKeys, clubQueryKeys, draftQueryKeys, recruitmentQueryKeys } from '@duing/hooks';

import { applyClubDetail } from './apply-club.data';

const mockRouterPush = vi.fn();
const mockRouterReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace, back: vi.fn() }),
  // 정적 셸 전환으로 recruitmentId 는 클라이언트가 useParams 로 읽는다 (vi.mock 호이스팅 탓에 리터럴).
  useParams: () => ({ recruitmentId: '42' }),
}));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { ApplyForm } from '@/app/apply/[recruitmentId]/_components/ApplyForm';
import ApplyPage from '@/app/apply/[recruitmentId]/page';

const RECRUITMENT_ID = 42;

/** 마감 배너 문구 — 자동저장 410 과 제출 409(RECRUITMENT_CLOSED)가 같은 UI 로 수렴한다. */
const CLOSED_BANNER_TEXT = '모집이 마감되어 임시저장과 제출을 할 수 없어요.';

/** 자동저장 실패(400·404·500 등) 문구 — 상단 바와 자동저장 낭독 영역이 같은 글을 쓴다. */
const AUTOSAVE_FAILED_TEXT = '임시저장에 실패했어요. 잠시 후 다시 시도해주세요.';

// 질문 id 는 V78 이후 서버가 발급하는 UUID 다 — 배열 인덱스가 아니라는 점이 드러나도록 UUID 형태로 둔다.
// (makeRecruitment 의 기본 인자로 쓰이므로 setupServer 호출보다 위에 있어야 TDZ 를 피한다.)
const TEXT_QUESTION_ID = '11111111-1111-1111-1111-111111111111';
const SINGLE_QUESTION_ID = '22222222-2222-2222-2222-222222222222';
const MULTI_QUESTION_ID = '33333333-3333-3333-3333-333333333333';
const SINGLE_CHOICE_MONDAY_ID = 'c1111111-0000-0000-0000-000000000001';
const SINGLE_CHOICE_TUESDAY_ID = 'c1111111-0000-0000-0000-000000000002';
const MULTI_CHOICE_FRONTEND_ID = 'c2222222-0000-0000-0000-000000000001';
const MULTI_CHOICE_BACKEND_ID = 'c2222222-0000-0000-0000-000000000002';

const TEXT_ONLY_QUESTION_ITEMS: RecruitmentQuestionItem[] = [
  { id: TEXT_QUESTION_ID, text: '지원 동기는?', type: 'TEXT', required: true, choices: [] },
];

/** 주관식(필수) + 단일 선택(필수) + 복수 선택(선택) — 세 유형과 필수/선택을 한 번에 덮는 픽스처. */
const MIXED_QUESTION_ITEMS: RecruitmentQuestionItem[] = [
  { id: TEXT_QUESTION_ID, text: '지원 동기는?', type: 'TEXT', required: true, choices: [] },
  {
    id: SINGLE_QUESTION_ID,
    text: '주 활동 요일은?',
    type: 'SINGLE_CHOICE',
    required: true,
    choices: [
      { id: SINGLE_CHOICE_MONDAY_ID, label: '월요일' },
      { id: SINGLE_CHOICE_TUESDAY_ID, label: '화요일' },
    ],
  },
  {
    id: MULTI_QUESTION_ID,
    text: '관심 분야를 모두 고르세요',
    type: 'MULTIPLE_CHOICE',
    required: false,
    choices: [
      { id: MULTI_CHOICE_FRONTEND_ID, label: '프론트엔드' },
      { id: MULTI_CHOICE_BACKEND_ID, label: '백엔드' },
    ],
  },
];

/** 필수 복수 선택 단일 질문 — 체크박스 그룹의 필수 여부 전달(aria-required) 검증용. */
const REQUIRED_MULTI_QUESTION_ITEMS: RecruitmentQuestionItem[] = [
  {
    id: MULTI_QUESTION_ID,
    text: '관심 분야를 모두 고르세요',
    type: 'MULTIPLE_CHOICE',
    required: true,
    choices: [
      { id: MULTI_CHOICE_FRONTEND_ID, label: '프론트엔드' },
      { id: MULTI_CHOICE_BACKEND_ID, label: '백엔드' },
    ],
  },
];

// 딥링크 가드 테스트(ApplyPage 전체 렌더)가 recruitment 상세·draft·eligibility 세 요청을 모두
// 거치므로, resetHandlers 이후에도 유지되도록 기본 200 핸들러를 setupServer 초기 목록에 둔다.
// ApplyForm 을 직접 렌더하는 기존 테스트들은 조회 셋을 타지 않는다. 자동저장 PUT 은 어느 테스트에서나
// 나갈 수 있어 기본 204 로 받는다 — 흘려보내면 실제 네트워크(localhost:8080)로 나간다.
const server = setupServer(
  mockRecruitmentDetailHandler(),
  mockDraftHandler(),
  mockEligibilityHandler(200),
  mockDraftSaveHandler(),
  mockClubDetailHandler(),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() =>
  server.listen({
    onUnhandledRequest: (req) => {
      console.error(`Unhandled ${req.method} ${req.url}`);
      throw new Error(`Unhandled ${req.method} ${req.url}`);
    },
  }),
);
afterEach(() => {
  server.resetHandlers();
  mockRouterPush.mockReset();
  mockRouterReplace.mockReset();
});
afterAll(() => server.close());

// jsdom 에는 scrollIntoView 가 없다 — 마감으로 닫힌 확인 창 뒤 배너를 다시 들이는 호출(회수 popstate·400ms 폴백 뒤)이
// 테스트가 이어지는 동안 불려도 오류가 나지 않게 빈 함수로 둔다. 호출을 단언하는 테스트는 그 안에서 vi.fn 으로 바꿨다 되돌린다.
beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
});
afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

type RecruitmentDetailMockOpts = {
  useInterview?: boolean;
  questionItems?: RecruitmentQuestionItem[];
  interviewAvailabilityDeadline?: string | null;
  content?: string | null;
  endDate?: string | null;
};

function makeRecruitment({
  useInterview = false,
  questionItems = TEXT_ONLY_QUESTION_ITEMS,
  interviewAvailabilityDeadline = null,
  content = null,
  endDate = null,
}: RecruitmentDetailMockOpts = {}): RecruitmentDetail {
  return {
    id: RECRUITMENT_ID,
    clubId: 1,
    clubName: '테스트 동아리',
    title: '테스트 모집',
    startDate: '2099-01-01',
    endDate,
    capacity: 10,
    status: 'OPEN',
    displayStatus: 'OPEN',
    effectivelyOpen: true,
    applicationMode: 'SELF',
    externalFormUrl: null,
    useInterview,
    targetRole: 'MEMBER',
    closedAt: null,
    content,
    // 구 BE 호환 필드 — 신 BE 는 questionItems 와 함께 텍스트 목록도 그대로 내려준다.
    questions: questionItems.map((question) => question.text),
    questionItems,
    interviewStartDate: null,
    interviewEndDate: null,
    showApplicantCount: false,
    applicantCount: null,
    interviewAvailabilityDeadline,
  };
}

function mockSubmitApplication(applicationId = 999) {
  return http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, () =>
    HttpResponse.json({ ok: true, data: applicationId, message: null }),
  );
}

// ApplyPage 전체 렌더 테스트 전용 핸들러 — 상세/임시저장/사전 확인 세 요청을 모두 담당한다.
function mockRecruitmentDetailHandler(recruitment: RecruitmentDetail = makeRecruitment()) {
  return http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
    HttpResponse.json({ ok: true, data: recruitment, message: null }),
  );
}

function mockDraftHandler() {
  return http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
    HttpResponse.json({ ok: true, data: { exists: false, answers: [], updatedAt: null }, message: null }),
  );
}

function mockDraftSaveHandler() {
  return http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => new HttpResponse(null, { status: 204 }));
}

/** 임시저장 PUT 본문을 도착 순서대로 남긴다 — 떠날 때 저장이 무엇을 보냈는지 본다. */
function recordDraftSave(draftBodies: UpsertDraftPayload[]) {
  return http.put<PathParams, UpsertDraftPayload>(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
    draftBodies.push(await request.json());
    return new HttpResponse(null, { status: 204 });
  });
}

function mockClubDetailHandler() {
  return http.get('*/clubs/:clubId', () => HttpResponse.json({ ok: true, data: applyClubDetail, message: null }));
}

function mockEligibilityHandler(status: number, message: string | null = null, code?: string) {
  return http.get(`*/recruitments/${RECRUITMENT_ID}/applications/eligibility`, () =>
    HttpResponse.json({ ok: status < 300, data: null, message, code }, { status }),
  );
}

type RenderFormOptions = { restoredDraft?: boolean; withToastProvider?: boolean };

function renderForm(
  opts: RecruitmentDetailMockOpts = {},
  { restoredDraft = false, withToastProvider = true }: RenderFormOptions = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>
          {withToastProvider ? <ToastProvider>{children}</ToastProvider> : children}
        </QueryClientProvider>
      </ApiClientProvider>
    );
  }

  const recruitment = makeRecruitment(opts);
  const questionItems = recruitment.questionItems ?? [];
  const initialAnswers: DraftAnswer[] = questionItems.map((question) => ({
    questionId: question.id,
    values: [],
  }));

  const rendered = render(
    <Wrapper>
      <ApplyForm
        recruitment={recruitment}
        recruitmentId={RECRUITMENT_ID}
        questionItems={questionItems}
        initialAnswers={initialAnswers}
        restoredDraft={restoredDraft}
      />
    </Wrapper>,
  );
  return { ...rendered, queryClient };
}
/** 문항 오류 문단(id `q-<문항>-error`) — 문항마다 alert 를 두지 않아(검증 요약은 낭독 영역이 알린다) id 로 화면 순서대로 찾는다. */
function questionErrorMessages(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[id^="q-"][id$="-error"]'));
}

/** 자동저장 스피너 — 시각 전용이라(role·이름 없음) 회전 클래스로 찾는다. */
function autosaveSpinnerIn(container: Element | null): Element | null {
  return container?.querySelector('.animate-spin') ?? null;
}

/** 제출 버튼 → 확인 다이얼로그의 [제출] 까지 — 검증을 통과한 제출은 이제 확인을 거친다. */
async function submitAndConfirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: '제출' }));
}

/** 제출이 마감(409 RECRUITMENT_CLOSED)으로 실패하게 한다 — 자동저장 410 과 같은 마감 UI(isClosed)로 바뀐다. */
function mockSubmitClosedHandler() {
  return http.post('*/recruitments/:recruitmentId/applications', () =>
    HttpResponse.json(
      { ok: false, data: null, message: '마감된 모집 공고에는 지원할 수 없습니다.', code: 'RECRUITMENT_CLOSED' },
      { status: 409 },
    ),
  );
}

/** 자동저장이 마감(410)을 받게 하되 응답은 release() 까지 붙잡는다 — 입력과 다음 조작 사이가 디바운스(2초)를 넘어도 마감이 그 조작보다 먼저 오지 않는다. */
function mockHeldDraftClosedHandler() {
  let release: () => void = () => {};
  const closedGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handler = http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async () => {
    await closedGate;
    return HttpResponse.json({ ok: false, data: null, message: '마감된 모집 공고입니다.' }, { status: 410 });
  });
  return { handler, release };
}

describe('ApplyForm — 단일 스텝 지원', () => {
  it('useInterview=false 면 다음 버튼 없이 제출 버튼이 바로 노출된다', () => {
    renderForm({ useInterview: false });
    expect(screen.queryByRole('button', { name: '다음' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeInTheDocument();
  });

  it('useInterview=true 도 다음 버튼 없이 제출 버튼이 바로 노출된다', () => {
    renderForm({ useInterview: true });
    expect(screen.queryByRole('button', { name: '다음' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeInTheDocument();
  });

  it('제출 성공 시 me/applications/[id] 로 navigate 한다', async () => {
    server.use(mockSubmitApplication(555));

    const user = userEvent.setup();
    renderForm({ useInterview: false });
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
    const firstCall = mockRouterPush.mock.calls[0];
    if (!firstCall) throw new Error('expected push call');
    const pushArg = firstCall[0];
    expect(typeof pushArg === 'string' && pushArg.includes('/me/applications/555')).toBe(true);
  });

  it('제출이 실패하면 서버 메시지가 알림으로 노출되고 이동하지 않는다', async () => {
    server.use(
      http.post('*/recruitments/:recruitmentId/applications', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '이미 지원한 모집입니다.' },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderForm({ useInterview: false });
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    // 실패는 확인 모달 안에 남는다(공통 규칙). 취소하면 같은 메시지가 인라인 알림으로 이어진다.
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('이미 지원한 모집입니다.');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('이미 지원한 모집입니다.'),
    );
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('제출이 RECRUITMENT_CLOSED 로 실패하면 마감 배너가 뜨고 제출이 비활성화된다', async () => {
    server.use(
      http.post('*/recruitments/:recruitmentId/applications', () =>
        HttpResponse.json(
          {
            ok: false,
            data: null,
            message: '마감된 모집 공고에는 지원할 수 없습니다.',
            code: 'RECRUITMENT_CLOSED',
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderForm({ useInterview: false });
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    // 자동저장 410 과 같은 마감 UI 로 전환된다 — 서버 메시지 대신 배너가 안내를 대체한다.
    expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_BANNER_TEXT);
    // 상단 바는 짧은 표지, 레일·시트는 해요체 문장 — 마감 문구가 세 자리에서 같은 말을 한다.
    expect(within(screen.getByRole('banner')).getByText('모집 마감 — 임시저장·제출 불가')).toBeInTheDocument();
    expect(screen.getByText('모집 마감 — 임시저장과 제출을 할 수 없어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeDisabled();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('제출이 RECRUITMENT_NOT_STARTED 로 실패하면 시작 전 안내 배너가 뜨고 제출이 비활성화된다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
      http.post('*/recruitments/:recruitmentId/applications', () =>
        HttpResponse.json(
          {
            ok: false,
            data: null,
            message: '아직 모집이 시작되지 않았어요.',
            code: 'RECRUITMENT_NOT_STARTED',
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderForm({ useInterview: false });
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    // 마감과 같은 지원 불가 UI 로 수렴하되 문구만 시작 전 안내로 바뀐다.
    expect(await screen.findByRole('alert')).toHaveTextContent('아직 모집이 시작되지 않아 임시저장과 제출을 할 수 없어요.');
    expect(screen.queryByText(CLOSED_BANNER_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText('모집 시작 전 — 임시저장·제출 불가')).toBeInTheDocument();
    expect(screen.getByText('모집 시작 전 — 임시저장과 제출을 할 수 없어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeDisabled();
    expect(mockRouterPush).not.toHaveBeenCalled();
    // 입력 직후 debounce 창 안에서 차단됐다 — 보류 중이던 자동저장 타이머(2초)도 취소돼 초안 PUT 이 나가지 않는다.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(draftPutCount).toBe(0);
  }, 10_000);

  // 시각 표시는 기기 시간대가 아니라 한국 시간이다(TIMEZONE.md) — 뉴욕 기기는 같은 순간이 오전 11:10:05 다.
  it('임시 저장 시각은 기기 시간대와 무관하게 한국 시간으로 보인다', async () => {
    const originalTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:10:05+09:00'));
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => HttpResponse.json({ ok: true, data: null, message: null })),
    );
    try {
      const user = userEvent.setup();
      renderForm({ useInterview: false });
      await user.type(screen.getByLabelText(/지원 동기/), '열정');

      // 자동 저장은 입력 뒤 2초 디바운스로 나간다.
      expect(await screen.findByText('마지막 저장 00:10:05', {}, { timeout: 4000 })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      // undefined 를 대입하면 문자열 "undefined" 가 들어가 UTC 로 동작한다 — 원래 없었으면 지운다.
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  }, 10_000);

  it('code 없는 제출 실패는 기존처럼 서버 메시지를 인라인 알림으로 보여준다', async () => {
    server.use(
      http.post('*/recruitments/:recruitmentId/applications', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '지원서 형식이 올바르지 않습니다.' },
          { status: 400 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderForm({ useInterview: false });
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('지원서 형식이 올바르지 않습니다.');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('지원서 형식이 올바르지 않습니다.'),
    );
    expect(screen.queryByText(CLOSED_BANNER_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeEnabled();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it('제출 payload 에 interviewSlotIds 가 포함되지 않는다', async () => {
    // 기존 MSW submit 핸들러 패턴을 따라 request body 를 캡처한다.
    let capturedBody: Record<string, unknown> | null = null;
    server.use(
      http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ok: true, data: 1, message: null });
      }),
    );
    // useInterview=true 모집으로 렌더
    renderForm({ useInterview: true });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await submitAndConfirm(user);

    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });
    expect(capturedBody).not.toHaveProperty('interviewSlotIds');
    expect(capturedBody?.['answerItems']).toEqual([
      { questionId: TEXT_QUESTION_ID, values: ['열정'] },
    ]);
  });
});

describe('ApplyForm — 모집 안내문(content)', () => {
  it('안내문(content)이 있으면 질문보다 먼저 Markdown 으로 렌더한다', () => {
    // 기존 상세 픽스처에서 content 만 오버라이드해 렌더(헬퍼 시그니처에 맞춤).
    renderForm({ content: '## 환영합니다\n\n- OT 9/30' });

    expect(screen.getByRole('heading', { name: '환영합니다' })).toBeInTheDocument();
    expect(screen.getByText('OT 9/30')).toBeInTheDocument();

    // 안내 섹션이 지원서 질문(form 내부)보다 문서 순서상 앞선다.
    const notice = screen.getByRole('region', { name: '모집 안내' });
    const firstFormNode = screen.getAllByText(/./, { selector: 'form *' })[0];
    if (!firstFormNode) throw new Error('expected a form node');
    expect(
      notice.compareDocumentPosition(firstFormNode) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('content 가 null 이면 모집 안내 섹션을 렌더하지 않는다', () => {
    renderForm({ content: null });
    expect(screen.queryByRole('region', { name: '모집 안내' })).not.toBeInTheDocument();
  });
});

describe('ApplyForm — 개인정보 수집 최소화 안내', () => {
  const PII_HINT = '학번·전화번호 등 개인정보는 꼭 필요한 경우에만 입력해주세요.';

  it('주관식 질문이 있으면 지원서 상단에 안내를 보여준다', () => {
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    expect(screen.getByText(PII_HINT)).toBeInTheDocument();
  });

  it('선택형 질문만 있으면 안내를 보여주지 않는다', () => {
    renderForm({ questionItems: REQUIRED_MULTI_QUESTION_ITEMS });
    expect(screen.queryByText(PII_HINT)).not.toBeInTheDocument();
  });
});

/** 제출 엔드포인트 호출 여부와 body 를 함께 캡처한다 — "요청이 나가지 않는다" 단언용. */
function captureSubmit(capturedBodies: unknown[], applicationId = 999) {
  return http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, async ({ request }) => {
    capturedBodies.push(await request.json());
    return HttpResponse.json({ ok: true, data: applicationId, message: null });
  });
}

describe('ApplyForm — 질문 유형별 렌더·검증·구조화 제출', () => {
  it('질문 유형에 따라 주관식·단일 선택·복수 선택 컨트롤이 렌더된다', () => {
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '월요일' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '화요일' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '프론트엔드' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '백엔드' })).toBeInTheDocument();

    // 필수 여부는 aria-required(스크린리더) + '선택' 표기(시각)로 함께 전달한다.
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveAttribute(
      'aria-required',
      'true',
    );
    expect(screen.getByRole('radiogroup', { name: /주 활동 요일/ })).toHaveAttribute(
      'aria-required',
      'true',
    );
    // 문항 fieldset 과 그 안 선택 컨테이너(role=group, 같은 제목으로 이름)가 함께 걸린다 — '선택' 표기는 fieldset 의 legend 에 있다.
    const multipleChoiceGroups = screen.getAllByRole('group', { name: /관심 분야를 모두 고르세요/ });
    expect(multipleChoiceGroups).toHaveLength(2);
    const [questionFieldset, choiceGroup] = multipleChoiceGroups as [HTMLElement, HTMLElement];
    expect(questionFieldset.tagName).toBe('FIELDSET');
    expect(choiceGroup).toHaveAttribute('id', `q-${MULTI_QUESTION_ID}`);
    expect(within(questionFieldset).getByText('선택')).toBeInTheDocument();
    expect(screen.getByText('여러 개 고를 수 있어요.')).toBeInTheDocument();
  });

  it('필수 질문을 비우고 제출하면 질문별 안내가 뜨고 요청이 나가지 않는다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    // 필수 주관식 + 필수 단일 선택 두 건. 복수 선택은 선택 질문이라 위반이 아니다.
    const errorMessages = questionErrorMessages();
    expect(errorMessages).toHaveLength(2);
    expect(errorMessages[0]).toHaveTextContent('필수 문항이에요. 답변을 입력해주세요.');
    expect(errorMessages[1]).toHaveTextContent('필수 문항이에요. 항목을 선택해주세요.');

    expect(capturedBodies).toHaveLength(0);
    expect(mockRouterPush).not.toHaveBeenCalled();

    // 첫 위반 질문(주관식)으로 포커스가 이동한다.
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /지원 동기/ }));

    // 오류 컨트롤은 aria-invalid + aria-describedby 로 안내와 연결된다.
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea).toHaveAttribute('aria-describedby', `q-${TEXT_QUESTION_ID}-error`);
  });

  it('필수 복수 선택 질문은 체크박스마다 aria-required 로 필수 여부를 전달한다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: REQUIRED_MULTI_QUESTION_ITEMS });

    // `*` 는 aria-hidden 이므로 필수 여부는 aria-required 로만 보조기술에 전달된다.
    const frontendCheckbox = screen.getByRole('checkbox', { name: '프론트엔드' });
    expect(frontendCheckbox).toHaveAttribute('aria-required', 'true');
    expect(frontendCheckbox).toHaveAttribute('aria-invalid', 'false');

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const errorMessages = questionErrorMessages();
    expect(errorMessages).toHaveLength(1);
    expect(errorMessages[0]).toHaveTextContent('필수 문항이에요. 항목을 선택해주세요.');
    expect(capturedBodies).toHaveLength(0);
    expect(screen.getByRole('checkbox', { name: '프론트엔드' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('checkbox', { name: '백엔드' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('선택(비필수) 복수 선택 질문의 체크박스는 aria-required=false 다', () => {
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    expect(screen.getByRole('checkbox', { name: '프론트엔드' })).toHaveAttribute(
      'aria-required',
      'false',
    );
  });

  it('공백만 입력한 필수 주관식은 제출되지 않고 인라인 안내가 뜬다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '   ');
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const errorMessages = questionErrorMessages();
    expect(errorMessages).toHaveLength(1);
    expect(errorMessages[0]).toHaveTextContent('필수 문항이에요. 답변을 입력해주세요.');
    expect(capturedBodies).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /지원 동기/ }));
  });

  it('답변을 채운 질문의 안내는 사라지고 다음 위반 컨트롤(라디오 그룹)로 포커스가 이동한다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(questionErrorMessages()).toHaveLength(2);

    // 주관식을 채우면 그 질문의 에러만 해제된다.
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(questionErrorMessages()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    expect(questionErrorMessages()).toHaveLength(1);
    expect(capturedBodies).toHaveLength(0);
    // 선택형 위반은 radiogroup 컨테이너(tabIndex=-1)로 포커스를 옮긴다.
    expect(document.activeElement).toBe(
      screen.getByRole('radiogroup', { name: /주 활동 요일/ }),
    );
  });

  it('선택 질문은 비워도 제출되고 payload 는 answerItems 형태다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies, 777));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await submitAndConfirm(user);

    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    expect(capturedBodies[0]).toEqual({
      answerItems: [
        { questionId: TEXT_QUESTION_ID, values: ['열정'] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [] },
      ],
    });
  });

  it('복수 선택은 여러 개를 고르면 선택지 정의 순서대로 values 에 모두 담긴다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    // 정의 역순으로 클릭해도 values 는 선택지 정의 순서로 정규화된다(BE 는 중복·순서 무관하나 결정성 확보).
    await user.click(screen.getByRole('checkbox', { name: '백엔드' }));
    await user.click(screen.getByRole('checkbox', { name: '프론트엔드' }));
    await submitAndConfirm(user);

    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    expect(capturedBodies[0]).toEqual({
      answerItems: [
        { questionId: TEXT_QUESTION_ID, values: ['열정'] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [MULTI_CHOICE_FRONTEND_ID, MULTI_CHOICE_BACKEND_ID] },
      ],
    });
  });

  it('복수 선택을 해제하면 values 에서 빠진다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await user.click(screen.getByRole('checkbox', { name: '프론트엔드' }));
    await user.click(screen.getByRole('checkbox', { name: '백엔드' }));
    await user.click(screen.getByRole('checkbox', { name: '프론트엔드' }));
    expect(screen.getByRole('checkbox', { name: '프론트엔드' })).not.toBeChecked();

    await submitAndConfirm(user);

    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    expect(capturedBodies[0]).toEqual({
      answerItems: [
        { questionId: TEXT_QUESTION_ID, values: ['열정'] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [MULTI_CHOICE_BACKEND_ID] },
      ],
    });
  });

  it(
    '임시저장은 questionId 와 values 로 저장된다',
    async () => {
      const draftBodies: unknown[] = [];
      server.use(
        http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
          draftBodies.push(await request.json());
          return HttpResponse.json({ ok: true, data: null, message: null });
        }),
      );

      const user = userEvent.setup();
      renderForm({ questionItems: MIXED_QUESTION_ITEMS });

      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await user.click(screen.getByRole('checkbox', { name: '백엔드' }));

      // useAutosaveDraft 의 2초 debounce 이후 마지막 상태가 PUT 된다.
      await waitFor(
        () =>
          expect(draftBodies.at(-1)).toEqual({
            answers: [
              { questionId: TEXT_QUESTION_ID, values: ['열정'] },
              { questionId: SINGLE_QUESTION_ID, values: [] },
              { questionId: MULTI_QUESTION_ID, values: [MULTI_CHOICE_BACKEND_ID] },
            ],
          }),
        { timeout: 6000 },
      );
    },
    10000,
  );

  it('300자를 넘은 주관식은 제출 확인 없이 그 질문에 줄이라는 안내를 띄우고 요청을 보내지 않는다', async () => {
    const user = userEvent.setup();
    let submitCalls = 0;
    server.use(
      http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, () => {
        submitCalls += 1;
        return HttpResponse.json({ ok: true, data: 1, message: null });
      }),
    );
    renderForm();

    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });
    // 브라우저 maxlength 는 사용자 입력만 막는다 — 불러온 옛 저장본처럼 코드가 넣은 값은 넘칠 수 있다.
    fireEvent.change(textarea, { target: { value: 'a'.repeat(301) } });
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    expect(await screen.findByText('300자를 넘었어요. 300자 이내로 줄여주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea).toHaveFocus();
    expect(submitCalls).toBe(0);
  });
});

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
}

// QueryClient 를 직접 볼 테스트(재마운트 회귀 — 루트 QueryClient 가 SPA 네비게이션 내내 유지되는
// 상황 재현, isMutating 대기)만 넘기고, 나머지는 매 렌더마다 새 인스턴스로 격리된다.
// reactStrictMode 는 개발 모드 이중 마운트·정리를 재현할 테스트만 켠다.
function renderApplyPage(
  queryClient: QueryClient = makeQueryClient(),
  { reactStrictMode }: { reactStrictMode?: boolean } = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }

  return render(
    <Wrapper>
      <Suspense fallback={<p>loading…</p>}>
        <ApplyPage />
      </Suspense>
    </Wrapper>,
    { reactStrictMode },
  );
}

describe('ApplyPage — 지원 가능 여부 딥링크 가드', () => {
  it('지원 가능하면 기존과 동일하게 지원 폼이 렌더된다', async () => {
    renderApplyPage();

    expect(await screen.findByRole('button', { name: '지원서 제출하기' })).toBeInTheDocument();
  });

  it('부적격 딥링크 진입은 지원 폼 대신 안내 패널을 보여준다', async () => {
    server.use(mockEligibilityHandler(409, '이미 지원한 모집 공고입니다.'));

    renderApplyPage();

    expect(await screen.findByText('이미 지원한 모집 공고입니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지원서 제출하기' })).not.toBeInTheDocument();
    // makeRecruitment() 의 clubId 고정값(1)에 대응하는 동아리 상세로 돌아가는 링크.
    const backLink = screen.getByRole('link', { name: '동아리 페이지로 돌아가기' });
    expect(backLink).toHaveAttribute('href', '/clubs/1');
  });

  it('이미 지원한 모집이면 내 지원서 목록으로 가는 링크를 함께 보여준다', async () => {
    server.use(mockEligibilityHandler(409, '이미 지원한 모집 공고입니다.', 'APPLICATION_ALREADY_SUBMITTED'));
    renderApplyPage();

    expect(await screen.findByRole('link', { name: '내 지원서 보기' })).toHaveAttribute('href', '/me/applications');
    expect(screen.getByRole('link', { name: '동아리 페이지로 돌아가기' })).toHaveAttribute('href', '/clubs/1');
  });

  it.each([
    ['마감된 모집 공고에는 지원할 수 없습니다.', 'RECRUITMENT_CLOSED'],
    // 이미 소속도 같은 409 인데 코드가 없다 — 상태 코드만 보면 낸 적 없는 지원서로 보내게 된다.
    ['이미 해당 동아리 소속이라 일반 모집에는 지원할 수 없습니다.', undefined],
  ])('이미 지원이 아닌 거절(%s)에는 내 지원서 링크를 두지 않는다', async (message, code) => {
    server.use(mockEligibilityHandler(409, message, code));
    renderApplyPage();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동아리 페이지로 돌아가기' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '내 지원서 보기' })).not.toBeInTheDocument();
  });

  // 확정 거절 목록 밖의 실패라 '데이터 없음' 조건만 막는다 — 그 조건이 빠지면 자격을 확인하지 못한 폼이 열린다.
  it('첫 진입 자격 확인이 일시 실패(500)면 폼을 열지 않고 막힘 화면을 띄운다', async () => {
    server.use(mockEligibilityHandler(500, '일시적인 오류가 발생했습니다.'));
    renderApplyPage();

    expect(await screen.findByText('일시적인 오류가 발생했습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();
  });

  it('재진입 시 직전 판정 캐시로 지원 폼을 먼저 그리지 않는다', async () => {
    // 루트 QueryClient 는 SPA 네비게이션 내내 살아 있으므로, 캐시가 남아 있으면
    // 재마운트 시 status 가 'success' 라 isLoading=false → 로딩 게이트가 백그라운드
    // refetch 를 기다리지 않고 통과해 버린다. gcTime:0 이 이 경로를 막는다.
    const sharedQueryClient = makeQueryClient();

    // 1) 적격 상태로 첫 진입 — 폼이 뜨고 '적격' 판정이 캐시에 남는다.
    const firstVisit = renderApplyPage(sharedQueryClient);
    expect(await screen.findByRole('button', { name: '지원서 제출하기' })).toBeInTheDocument();
    firstVisit.unmount();

    // gcTime 만료는 setTimeout 으로 스케줄되므로 매크로태스크 한 틱을 흘려보낸다.
    // 실제 라우트 이동도 언마운트와 재마운트가 같은 동기 구간에서 일어나지 않으므로 이 편이 실제에 가깝다.
    // (gcTime 이 기본값 5분이면 이 틱으로는 캐시가 사라지지 않아 아래 단언이 그대로 깨진다.)
    await new Promise((resolve) => setTimeout(resolve, 0));

    // 2) 이탈한 사이 모집이 마감돼 부적격으로 바뀐 상태에서 재진입.
    server.use(mockEligibilityHandler(409, '마감된 모집 공고에는 지원할 수 없습니다.'));
    renderApplyPage(sharedQueryClient);

    // 캐시된 '적격' 판정으로 지원 폼이 한 프레임이라도 그려지면 사용자가 입력을 시작해 버린다.
    expect(screen.queryByRole('button', { name: '지원서 제출하기' })).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();

    // 재확인 결과가 도착하면 차단 패널로 확정된다 — 그 사이에도 폼은 등장하지 않는다.
    expect(
      await screen.findByText('마감된 모집 공고에는 지원할 수 없습니다.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지원서 제출하기' })).not.toBeInTheDocument();
  });

  // 404 는 "오류" 가 아니라 "없음" 이라, 서버 메시지를 그대로 띄우는 오류 패널 대신 전역 404 와
  // 같은 시각 언어의 "찾을 수 없음" 화면으로 갈라진다.
  it('없는 모집(404)이면 무한 로딩 대신 "찾을 수 없음" 화면과 탐색 복귀 링크를 보여준다', async () => {
    // 상세 실패 시 isLoading=false·data=undefined 라, 탈출 분기가 없으면 로딩 게이트에 영구 표류한다.
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '모집 공고를 찾을 수 없습니다.' },
          { status: 404 },
        ),
      ),
    );

    renderApplyPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: '이 모집은 찾을 수 없어요' }),
    ).toBeInTheDocument();
    // clubId 를 알 수 없는 실패라 복귀처는 동아리 탐색 목록이다.
    expect(screen.getByRole('link', { name: '동아리 탐색으로' })).toHaveAttribute('href', '/clubs');
    expect(screen.queryByRole('status', { name: '불러오는 중' })).not.toBeInTheDocument();
  });

  it('404 가 아닌 상세 조회 실패는 무한 로딩 대신 오류 안내와 탐색 복귀 링크를 보여준다', async () => {
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '일시적인 오류가 발생했습니다.' },
          { status: 500 },
        ),
      ),
    );

    renderApplyPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('일시적인 오류가 발생했습니다.');
    expect(screen.getByRole('link', { name: '동아리 탐색으로 돌아가기' })).toHaveAttribute(
      'href',
      '/clubs',
    );
    expect(screen.queryByRole('status', { name: '불러오는 중' })).not.toBeInTheDocument();
  });
});

describe('ApplyPage — 임시저장 시드', () => {
  it('저장된 임시저장에 없는 선택지 id 는 시드에서 걸러진다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(
      mockRecruitmentDetailHandler(makeRecruitment({ questionItems: MIXED_QUESTION_ITEMS })),
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [
              // 주관식은 첫 값만 살아남는다.
              { questionId: TEXT_QUESTION_ID, values: ['저장된 답', '버려질 두 번째 값'] },
              { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_TUESDAY_ID] },
              // 임시저장 이후 삭제된 선택지 id 는 제출 시 400 이 되므로 시드 단계에서 걸러야 한다.
              { questionId: MULTI_QUESTION_ID, values: [MULTI_CHOICE_FRONTEND_ID, 'deleted-choice-id'] },
            ],
            updatedAt: '2026-01-01T09:00:00',
          },
          message: null,
        }),
      ),
      captureSubmit(capturedBodies, 321),
    );

    const user = userEvent.setup();
    renderApplyPage();

    const textarea = await screen.findByRole('textbox', { name: /지원 동기/ });
    expect(textarea).toHaveValue('저장된 답');
    expect(screen.getByRole('radio', { name: '화요일' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '월요일' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '프론트엔드' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '백엔드' })).not.toBeChecked();

    await submitAndConfirm(user);

    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    expect(capturedBodies[0]).toEqual({
      answerItems: [
        { questionId: TEXT_QUESTION_ID, values: ['저장된 답'] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_TUESDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [MULTI_CHOICE_FRONTEND_ID] },
      ],
    });
  });

  it('단일 선택 임시저장에 유효한 선택지가 2개 있어도 첫 하나만 시드된다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(
      mockRecruitmentDetailHandler(makeRecruitment({ questionItems: MIXED_QUESTION_ITEMS })),
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [
              { questionId: TEXT_QUESTION_ID, values: ['저장된 답'] },
              // 단일 선택인데 값이 2개 — 그대로 시드하면 제출 시 백엔드가 400 으로 막는다.
              { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID, SINGLE_CHOICE_TUESDAY_ID] },
            ],
            updatedAt: '2026-01-01T09:00:00',
          },
          message: null,
        }),
      ),
      captureSubmit(capturedBodies, 654),
    );

    const user = userEvent.setup();
    renderApplyPage();

    expect(await screen.findByRole('radio', { name: '월요일' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '화요일' })).not.toBeChecked();

    await submitAndConfirm(user);

    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    expect(capturedBodies[0]).toEqual({
      answerItems: [
        { questionId: TEXT_QUESTION_ID, values: ['저장된 답'] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [] },
      ],
    });
  });
});

describe('ApplyPage — 제출 후 임시저장 캐시', () => {
  // 서버가 제출과 함께 draft 를 지우므로 재조회는 반드시 exists:false 만 받아오는 낭비된 왕복이다(#985).
  it('제출에 성공하면 draft 를 다시 조회하지 않는다', async () => {
    let draftGetCount = 0;
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftGetCount += 1;
        return HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            updatedAt: '2026-01-01T09:00:00',
          },
          message: null,
        });
      }),
      mockSubmitApplication(888),
    );

    const user = userEvent.setup();
    renderApplyPage();

    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('저장된 답');
    expect(draftGetCount).toBe(1);

    await submitAndConfirm(user);

    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
    expect(draftGetCount).toBe(1);
  });

  it('제출 응답이 화면을 떠난 뒤 오면 저장본 캐시를 새로 만들지 않는다', async () => {
    let releaseSubmit: () => void = () => {};
    const submitGate = new Promise<void>((resolve) => {
      releaseSubmit = resolve;
    });
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            updatedAt: '2026-01-01T09:00:00',
          },
          message: null,
        }),
      ),
      http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, async () => {
        await submitGate;
        return HttpResponse.json({ ok: true, data: 888, message: null });
      }),
    );

    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('저장된 답');
    await submitAndConfirm(user);
    // '제출 중'에 뒤로 가기 — 응답 전에 화면을 내리고, 저장본 쿼리(gcTime 0)가 지워질 한 틱을 흘린다.
    view.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(queryClient.getQueryState(draftQueryKeys.byRecruitment(RECRUITMENT_ID))).toBeUndefined();

    releaseSubmit();
    // 제출 성공에 캐시 쓰기가 다시 들어와 쿼리를 새로 만들면 기본 gcTime 5분으로 남아 저장본 조회의 gcTime 0 이 무력해진다(지원을 철회한 뒤 5분 안에 다시 들어오면 남은 캐시로 빈 폼이 열린다) — 그 회귀를 잡는다.
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
    expect(queryClient.getQueryData(draftQueryKeys.byRecruitment(RECRUITMENT_ID))).toBeUndefined();
  });
});

describe('ApplyPage — 제출과 자동저장', () => {
  // 제출(POST)과 자동저장(PUT)만 도착 순서대로 남긴다 — 조회(GET)는 세지 않는다.
  function recordSubmitAndDraftSave(requestMethods: string[], submitGate: Promise<void> = Promise.resolve()) {
    return [
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        requestMethods.push('PUT');
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, async () => {
        requestMethods.push('POST');
        await submitGate;
        return HttpResponse.json({ ok: true, data: 999, message: null });
      }),
    ];
  }

  it('입력 뒤 2초 안에 제출하면 보류 중이던 자동저장을 보내지 않고, 화면이 내려가도 보내지 않는다', async () => {
    const requestMethods: string[] = [];
    server.use(...recordSubmitAndDraftSave(requestMethods));
    const user = userEvent.setup();
    const view = renderApplyPage();

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
    // 디바운스(2초)가 지나도록 화면을 둔다 — 먼저 내리면 언마운트가 타이머를 지워 제출 뒤 PUT 을 못 본다.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(requestMethods).toEqual(['POST']);
    // 이동이 늦거나 막힌 동안 다시 제출하면 두 번째 POST 의 실패가 자동저장을 다시 켠다 — 버튼도 꺼져 있어야 한다.
    expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeDisabled();

    // 성공 뒤 이동으로 화면이 내려갈 때도 보내지 않는다 — 제출과 함께 지운 서버 저장본을 되살리지 않게.
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(requestMethods).toEqual(['POST']);
  }, 10_000);

  it('제출 응답을 기다리는 동안에도 보류 중이던 자동저장을 보내지 않는다', async () => {
    const requestMethods: string[] = [];
    let releaseSubmit: () => void = () => {};
    const submitGate = new Promise<void>((resolve) => {
      releaseSubmit = resolve;
    });
    server.use(...recordSubmitAndDraftSave(requestMethods, submitGate));
    const user = userEvent.setup();
    renderApplyPage();

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    await waitFor(() => expect(requestMethods).toEqual(['POST']));
    // 응답을 붙잡은 채 디바운스(2초)를 넘긴다 — 바로 성공하면 '제출 뒤' 조건만으로도 타이머가 지워져 '제출 중' 조건을 못 본다.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(requestMethods).toEqual(['POST']);

    releaseSubmit();
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
  }, 10_000);

  it('입력한 뒤 제출 응답을 기다리는 동안 화면이 내려가면 떠날 때 저장을 보내지 않는다', async () => {
    const requestMethods: string[] = [];
    let releaseSubmit: () => void = () => {};
    const submitGate = new Promise<void>((resolve) => {
      releaseSubmit = resolve;
    });
    server.use(...recordSubmitAndDraftSave(requestMethods, submitGate));
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    await waitFor(() => expect(requestMethods).toEqual(['POST']));
    // 응답을 붙잡은 채 내린다 — 보내면 늦은 PUT 이 제출하며 지운 서버 저장본을 되살린다.
    view.unmount();
    releaseSubmit();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(requestMethods).toEqual(['POST']);
  });

  it('제출이 실패하면 자동저장이 다시 켜져 그때의 답을 저장한다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`*/recruitments/${RECRUITMENT_ID}/applications`, async () => {
        // '제출 중'이 그려질 만큼 늦춘다 — 바로 실패하면 자동저장이 꺼졌다 다시 켜지는 길을 지나지 않는다.
        await delay(100);
        return HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderApplyPage();

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('일시적인 오류가 발생했습니다.');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    // 더 치지 않는다 — 제출 중에 지워진 타이머 대신, 다시 켜진 뒤 제출 전에 친 답을 2초 뒤 저장해야 한다.
    await waitFor(
      () => expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정'] }] }]),
      { timeout: 4000 },
    );
  }, 10_000);
});

describe('ApplyPage — 임시저장 복원 안내', () => {
  it('임시저장 값이 있으면 복원 안내와 저장 시각을 보여주고 닫을 수 있다', async () => {
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            // 오프셋 없는 KST 벽시계 — 러너 TZ 와 무관하게 14:07 로 표시돼야 한다.
            updatedAt: '2026-03-05T14:07:00',
          },
          message: null,
        }),
      ),
    );
    const user = userEvent.setup();
    renderApplyPage();

    const notice = await screen.findByText('임시저장한 답변을 불러왔어요');
    expect(notice).toHaveTextContent('3월 5일 14:07 저장');
    expect(notice.closest('[role="status"]')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: '임시저장 안내 닫기' }));
    expect(screen.queryByText('임시저장한 답변을 불러왔어요')).not.toBeInTheDocument();
  });

  it('임시저장이 없으면 복원 안내를 보여주지 않는다', async () => {
    renderApplyPage(); // 기본 draft 핸들러 = exists:false

    await screen.findByRole('button', { name: '지원서 제출하기' });
    expect(screen.queryByText('임시저장한 답변을 불러왔어요')).not.toBeInTheDocument();
  });

  it('임시저장이 없던 지원서는 첫 자동저장이 성공해도 복원 안내를 보여주지 않는다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApplyPage(); // 기본 draft 핸들러 = exists:false

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await waitFor(() => expect(draftPutCount).toBe(1), { timeout: 4000 });
    // PUT 도착은 캐시 쓰기보다 먼저다 — 캐시 쓰기 뒤에 뜨는 저장 표시까지 기다려야 안내를 캐시로 다시 계산하는 회귀를 잡는다.
    await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 });

    expect(screen.queryByText('임시저장한 답변을 불러왔어요')).not.toBeInTheDocument();
  }, 10_000);

  it('자동저장이 성공해도 복원 안내의 저장 시각은 불러온 저장본의 시각 그대로다', async () => {
    let draftPutCount = 0;
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            updatedAt: '2026-11-01T20:00:00',
          },
          message: null,
        }),
      ),
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApplyPage();

    const textarea = await screen.findByRole('textbox', { name: /지원 동기/ });
    expect(screen.getByText('임시저장한 답변을 불러왔어요')).toHaveTextContent('11월 1일 20:00 저장');
    await user.type(textarea, '!');
    await waitFor(() => expect(draftPutCount).toBe(1), { timeout: 4000 });
    await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 });

    expect(screen.getByText('임시저장한 답변을 불러왔어요')).toHaveTextContent('11월 1일 20:00 저장');
  }, 10_000);

  it('연 뒤 재조회로 저장본이 생겨도 빈 폼에 복원 안내를 보여주지 않는다', async () => {
    const queryClient = makeQueryClient();
    renderApplyPage(queryClient); // 기본 draft 핸들러 = exists:false

    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('');
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['다른 곳에서 쓴 답'] }],
            updatedAt: '2026-11-01T20:00:00',
          },
          message: null,
        }),
      ),
    );
    // 데이터가 있는 채로 다시 받기를 흉내 낸다(저장본은 떠나면 바로 버려 지금은 다시 받는 계기가 없다 — 생길 때를 지킨다) — 50ms 는 React Query 의 변경 알림(setTimeout 0)까지 흘려보낸다.
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: draftQueryKeys.byRecruitment(RECRUITMENT_ID) });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(queryClient.getQueryData(draftQueryKeys.byRecruitment(RECRUITMENT_ID))).toMatchObject({ exists: true });
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue('');
    expect(screen.queryByText('임시저장한 답변을 불러왔어요')).not.toBeInTheDocument();
  });

  it('지원 자격 확인에 막혔다 풀려 폼이 다시 열리면 그때의 저장본으로 복원 안내를 다시 정한다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    renderApplyPage(queryClient); // 기본 draft 핸들러 = exists:false

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await waitFor(() => expect(draftPutCount).toBe(1), { timeout: 4000 });
    await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 });

    // 자격 재확인이 막으면(예: 마감) 폼이 내려가고 풀리면 그때의 캐시로 다시 마운트된다 — 안내를 폼 밖(useRef)에서 고정하면 여기서 틀린다.
    server.use(mockEligibilityHandler(409, '마감된 모집 공고에는 지원할 수 없습니다.'));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationQueryKeys.eligibility(RECRUITMENT_ID), exact: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByText('마감된 모집 공고에는 지원할 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();

    server.use(mockEligibilityHandler(200));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: applicationQueryKeys.eligibility(RECRUITMENT_ID), exact: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue('열정');
    expect(screen.getByText('임시저장한 답변을 불러왔어요')).toHaveTextContent(/\d+월 \d+일 \d{2}:\d{2} 저장/);
  }, 10_000);
});

describe('ApplyForm — 제출 확인', () => {
  it('제출을 누르면 확인 다이얼로그가 뜨고, 취소하면 제출하지 않으며 확인하면 한 번만 제출한다', async () => {
    const capturedBodies: unknown[] = [];
    server.use(captureSubmit(capturedBodies));

    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText(/지원 동기/), '열정');
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('지원서를 제출할까요?');
    expect(dialog).toHaveTextContent('테스트 모집 · 문항 1개 · 제출 후에는 수정할 수 없어요.');

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(capturedBodies).toHaveLength(0);
    expect(mockRouterPush).not.toHaveBeenCalled();

    await submitAndConfirm(user);
    await waitFor(() => expect(capturedBodies).toHaveLength(1));
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledTimes(1));
  });
});

describe('ApplyPage — 임시저장 조회 실패', () => {
  it('임시저장 조회가 실패하면 폼 대신 다시 시도 안내를 보여주고 빈 답으로 임시저장하지 않는다', async () => {
    let draftGetCount = 0;
    let draftPutCount = 0;
    server.use(
      // 첫 조회는 만료 토큰 403(u1 배포 전 실제 응답), 다시 시도부터는 저장본을 준다.
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftGetCount += 1;
        if (draftGetCount === 1) {
          return HttpResponse.json(
            { ok: false, data: null, message: '권한이 없습니다.' },
            { status: 403 },
          );
        }
        return HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            updatedAt: '2026-11-01T20:00:00',
          },
          message: null,
        });
      }),
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApplyPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('임시저장한 답변을 불러오지 못했습니다.');
    // 403 의 서버 문구는 로그인한 학생에게 오해를 산다 — 고정 문구만 보인다.
    expect(screen.queryByText('권한이 없습니다.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지원서 제출하기' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동아리 페이지로 돌아가기' })).toHaveAttribute('href', '/clubs/1');
    // 폼이 없으니 자동저장 디바운스(2초)가 지나도 빈 답 PUT 이 나가지 않는다.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(draftPutCount).toBe(0);

    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('저장된 답');
    expect(draftGetCount).toBe(2);
  }, 10_000);

  it('폼이 열린 뒤 임시저장 재조회가 실패해도 폼과 쓰던 답을 그대로 둔다', async () => {
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '쓰던 답');
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({ ok: false, data: null, message: '권한이 없습니다.' }, { status: 403 }),
      ),
    );
    // 데이터가 있는 채로 다시 받기를 흉내 낸다(저장본은 떠나면 바로 버려 지금은 다시 받는 계기가 없다 — 생길 때를 지킨다). 50ms 는 React Query 의 변경 알림(setTimeout 0)까지 흘려보낸다 —
    // 이 대기가 없으면 조건을 isError 하나로 넓힌 구현도 통과해 버린다.
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: draftQueryKeys.byRecruitment(RECRUITMENT_ID) });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(queryClient.getQueryState(draftQueryKeys.byRecruitment(RECRUITMENT_ID))?.status).toBe('error');
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue('쓰던 답');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
});

describe('ApplyPage — 다시 받다 잠깐 실패해도 쓰던 폼을 지킨다', () => {
  const TYPED_ANSWER = '쓰던 답';

  // 자동저장(2초 디바운스)을 기다리지 않는다 — 아직 서버에 없는 입력이다(폼이 내려가면 떠날 때 저장이 한 번 보낸다).
  async function openFormAndType(queryClient: QueryClient) {
    const user = userEvent.setup();
    renderApplyPage(queryClient);
    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), TYPED_ANSWER);
  }

  // 데이터가 있는 채로 다시 받는 순간을 바로 흉내 낸다 — 재진입 때 낡은 상세·자격을 마운트에서 다시 받는 일은 지금도 일어난다(상세 staleTime 2분·gcTime 5분, 자격은 클릭이 남긴 판정이 남는 10초 창). 50ms 는 React Query 의 변경 알림(setTimeout 0)까지 흘려보낸다.
  async function refetchExact(queryClient: QueryClient, queryKey: readonly unknown[]) {
    await act(async () => {
      await queryClient.refetchQueries({ queryKey, exact: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  }

  it('모집 상세 재조회가 실패(500)해도 오류 화면 대신 폼과 쓰던 답을 그대로 둔다', async () => {
    const queryClient = makeQueryClient();
    await openFormAndType(queryClient);

    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
        HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 }),
      ),
    );
    await refetchExact(queryClient, recruitmentQueryKeys.detail(RECRUITMENT_ID));

    expect(queryClient.getQueryState(recruitmentQueryKeys.detail(RECRUITMENT_ID))?.status).toBe('error');
    expect(screen.queryByRole('link', { name: '동아리 탐색으로 돌아가기' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue(TYPED_ANSWER);
  });

  it.each([
    ['서버 오류(500)', mockEligibilityHandler(500, '일시적인 오류가 발생했습니다.')],
    // 네트워크 실패 — api 계층이 status 0 으로 정규화한다.
    ['네트워크 오류', http.get(`*/recruitments/${RECRUITMENT_ID}/applications/eligibility`, () => HttpResponse.error())],
    // 토큰 갱신이 잠깐 안 되면 만료 통지 없이 원래 요청의 401 이 올라온다 — 4xx 를 통째로 막는 식이면 여기서 틀린다.
    ['401', mockEligibilityHandler(401)],
  ])('지원 자격 재확인이 일시 실패(%s)면 막힘 화면 대신 폼과 쓰던 답을 그대로 둔다', async (_label, failingHandler) => {
    const queryClient = makeQueryClient();
    await openFormAndType(queryClient);

    server.use(failingHandler);
    await refetchExact(queryClient, applicationQueryKeys.eligibility(RECRUITMENT_ID));

    expect(queryClient.getQueryState(applicationQueryKeys.eligibility(RECRUITMENT_ID))?.status).toBe('error');
    expect(screen.queryByRole('link', { name: '동아리 페이지로 돌아가기' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue(TYPED_ANSWER);
  });

  // 확정 거절 넷을 모두 묶는다 — 목록을 줄이는 회귀(예: 400·409 만)는 다른 테스트가 잡지 못한다.
  it.each([
    [400, '외부 폼 모집은 du-ing 에서 직접 지원할 수 없습니다.'],
    [403, '운영진 모집은 해당 동아리의 기존 부원만 지원할 수 있습니다.'],
    [404, '모집 공고를 찾을 수 없습니다.'],
    [409, '마감된 모집 공고에는 지원할 수 없습니다.'],
  ])('지원 자격 재확인이 확정 거절(%i)이면 쓰던 중에도 막힘 화면을 띄운다', async (status, message) => {
    const queryClient = makeQueryClient();
    await openFormAndType(queryClient);

    server.use(mockEligibilityHandler(status, message));
    await refetchExact(queryClient, applicationQueryKeys.eligibility(RECRUITMENT_ID));

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동아리 페이지로 돌아가기' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();
  });

  it('모집 상세 재조회가 없는 모집(404)이면 쓰던 중에도 "찾을 수 없음" 화면을 띄운다', async () => {
    const queryClient = makeQueryClient();
    await openFormAndType(queryClient);

    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}`, () =>
        HttpResponse.json({ ok: false, data: null, message: '모집 공고를 찾을 수 없습니다.' }, { status: 404 }),
      ),
    );
    await refetchExact(queryClient, recruitmentQueryKeys.detail(RECRUITMENT_ID));

    expect(screen.getByRole('heading', { level: 1, name: '이 모집은 찾을 수 없어요' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();
  });

  // 받아들인 동작 — 막힘은 마지막 오류 하나로 정해지고 실패해도 예전 data 가 남는다. 계속 막기로 바꾸면 이 테스트가 바뀐다.
  it('확정 거절(409)로 막힌 뒤 재확인이 일시 실패(500)면 폼이 쓰던 답으로 다시 열린다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const queryClient = makeQueryClient();
    await openFormAndType(queryClient);

    server.use(mockEligibilityHandler(409, '마감된 모집 공고에는 지원할 수 없습니다.'));
    await refetchExact(queryClient, applicationQueryKeys.eligibility(RECRUITMENT_ID));
    expect(screen.getByRole('link', { name: '동아리 페이지로 돌아가기' })).toBeInTheDocument();
    // 409 로 폼이 내려갈 때 떠날 때 저장이 쓰던 답을 보낸다 — 끝나야 훅 수준 캐시 쓰기가 저장본을 그 답으로 맞춘다.
    await waitFor(() =>
      expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: [TYPED_ANSWER] }] }]),
    );
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));

    server.use(mockEligibilityHandler(500, '일시적인 오류가 발생했습니다.'));
    await refetchExact(queryClient, applicationQueryKeys.eligibility(RECRUITMENT_ID));

    expect(queryClient.getQueryState(applicationQueryKeys.eligibility(RECRUITMENT_ID))?.status).toBe('error');
    // 다시 열린 폼은 떠날 때 저장이 맞춘 저장본으로 채워진다.
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveValue(TYPED_ANSWER);
    expect(screen.getByText('임시저장한 답변을 불러왔어요')).toBeInTheDocument();
  });
});

describe('ApplyPage — 다시 들어올 때 임시저장 저장본', () => {
  // 앱 루트와 같은 staleTime — 0 이면 다시 그릴 때 저장본을 뒤에서 새로 받아, 캐시가 남아 있어도 새 답이 보일 수 있다.
  function makeAppQueryClient() {
    return new QueryClient({
      defaultOptions: {
        queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    });
  }

  it('화면을 떠났다 다시 들어오면 저장본을 새로 받아, 그 사이 다른 곳에서 고친 답으로 폼을 연다', async () => {
    let draftGetCount = 0;
    let savedAnswer = '처음 쓴 답';
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftGetCount += 1;
        return HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: [savedAnswer] }],
            updatedAt: '2026-11-04T10:00:00',
          },
          message: null,
        });
      }),
    );
    const queryClient = makeAppQueryClient();

    const firstVisit = renderApplyPage(queryClient);
    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('처음 쓴 답');
    firstVisit.unmount();
    // gcTime 만료는 setTimeout 으로 스케줄되므로 매크로태스크 한 틱을 흘려보낸다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    savedAnswer = '다른 기기에서 고친 답';
    renderApplyPage(queryClient);

    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('다른 기기에서 고친 답');
    expect(draftGetCount).toBe(2);
  });

  it('다시 들어올 때 저장본 조회가 실패하면 옛 답 폼 대신 다시 시도 안내를 보여준다', async () => {
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['처음 쓴 답'] }],
            updatedAt: '2026-11-04T10:00:00',
          },
          message: null,
        }),
      ),
    );
    const queryClient = makeAppQueryClient();

    const firstVisit = renderApplyPage(queryClient);
    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('처음 쓴 답');
    firstVisit.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({ ok: false, data: null, message: '권한이 없습니다.' }, { status: 403 }),
      ),
    );
    renderApplyPage(queryClient);

    expect(await screen.findByRole('alert')).toHaveTextContent('임시저장한 답변을 불러오지 못했습니다.');
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();
  });
});

// 떠날 때 저장은 언마운트 순간에 mutation 을 만든다 — 결과를 보기 전에 isMutating() 0 을 기다린다(PUT 기록은 클라이언트 처리보다 먼저다).
describe('ApplyPage — 화면을 떠날 때 자동저장', () => {
  it('입력 뒤 2초 안에 떠나면 마지막 답을 한 번 보내고, 다시 들어오면 그 답으로 연다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(
      // 다시 들어올 때 받은 PUT 값을 저장본으로 돌려준다.
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        const lastSavedDraft = draftBodies.at(-1);
        return HttpResponse.json({
          ok: true,
          data:
            lastSavedDraft === undefined
              ? { exists: false, answers: [], updatedAt: null }
              : { exists: true, answers: lastSavedDraft.answers, updatedAt: '2026-11-05T12:00:00' },
          message: null,
        });
      }),
      recordDraftSave(draftBodies),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const firstVisit = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '마지막 문장');
    firstVisit.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: ['마지막 문장'] }] }]);

    renderApplyPage(queryClient);
    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('마지막 문장');
  });

  it('열기만 하고 떠나면 보내지 않는다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const queryClient = makeQueryClient();
    const view = renderApplyPage(queryClient);

    await screen.findByRole('textbox', { name: /지원 동기/ });
    view.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toHaveLength(0);
  });

  // StrictMode(dev)는 폼이 마운트되자마자 정리 함수를 한 번 돌렸다 다시 건다 — 그 정리에서 보내면 열기만 해도 저장되고, 다시 걸지 못하면 떠날 때 못 보낸다.
  it('StrictMode 에서도 열기만 하고 떠나면 보내지 않고, 입력 뒤 떠나면 한 번만 보낸다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const queryClient = makeQueryClient();
    const user = userEvent.setup();

    const openOnlyVisit = renderApplyPage(queryClient, { reactStrictMode: true });
    await screen.findByRole('textbox', { name: /지원 동기/ });
    openOnlyVisit.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toHaveLength(0);

    const typedVisit = renderApplyPage(queryClient, { reactStrictMode: true });
    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    typedVisit.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정'] }] }]);
  });

  it('자동저장이 끝난 뒤 떠나면 다시 보내지 않는다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 });
    view.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toHaveLength(1);
  }, 10_000);

  // 한글 조합 중엔 textarea 값이 maxLength 를 잠깐 넘는다 — 기존 300자 테스트처럼 fireEvent.change 로 흉내 낸다(보내도 400).
  it('300자를 넘긴 답이 있으면 떠날 때 보내지 않는다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const queryClient = makeQueryClient();
    const view = renderApplyPage(queryClient);

    fireEvent.change(await screen.findByRole('textbox', { name: /지원 동기/ }), { target: { value: 'a'.repeat(301) } });
    view.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftBodies).toHaveLength(0);
  });

  it('410 으로 닫힌 뒤 떠나면 다시 보내지 않는다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return HttpResponse.json({ ok: false, data: null, message: '마감된 모집 공고입니다.' }, { status: 410 });
      }),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(CLOSED_BANNER_TEXT);
    // 410 은 저장한 셈 치지 않아 답이 시드와 다른 채로 남는다 — 닫힌 상태를 보지 않으면 떠날 때 또 보낸다.
    view.unmount();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(draftPutCount).toBe(1);
  }, 10_000);

  it('저장 중에 떠나도 보내되, 진행 중 저장이 끝난 뒤에 보낸다', async () => {
    const draftBodies: unknown[] = [];
    const putEvents: string[] = [];
    let releaseFirstPut: () => void = () => {};
    const firstPutGate = new Promise<void>((resolve) => {
      releaseFirstPut = resolve;
    });
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        const putNumber = draftBodies.push(await request.json());
        putEvents.push(`start${putNumber}`);
        if (putNumber === 1) await firstPutGate;
        putEvents.push(`end${putNumber}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    const textarea = await screen.findByRole('textbox', { name: /지원 동기/ });
    await user.type(textarea, '첫');
    await waitFor(() => expect(putEvents).toEqual(['start1']), { timeout: 4000 });
    await user.type(textarea, '째');
    view.unmount();
    // 게이트는 떠난 뒤에 푼다 — 떠날 때 저장이 줄을 서지 않고 바로 나간다면 그 전에 도착할 틈을 준다.
    await new Promise((resolve) => setTimeout(resolve, 100));
    releaseFirstPut();

    // 겹치면 늦게 끝난 옛 답('첫')이 서버의 마지막 값이 된다.
    await waitFor(() => expect(putEvents).toEqual(['start1', 'end1', 'start2', 'end2']));
    expect(draftBodies).toEqual([
      { answers: [{ questionId: TEXT_QUESTION_ID, values: ['첫'] }] },
      { answers: [{ questionId: TEXT_QUESTION_ID, values: ['첫째'] }] },
    ]);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  }, 10_000);

  it('저장 중에 떠났다 곧바로 다시 들어오면, 줄 선 저장이 모두 끝난 뒤 저장본을 받아 마지막 답으로 연다', async () => {
    let releaseFirstPut: () => void = () => {};
    const firstPutGate = new Promise<void>((resolve) => {
      releaseFirstPut = resolve;
    });
    let releaseSecondPut: () => void = () => {};
    const secondPutGate = new Promise<void>((resolve) => {
      releaseSecondPut = resolve;
    });
    let serverAnswers: DraftAnswer[] | null = null;
    let putCount = 0;
    const putEvents: string[] = [];
    let draftGetCount = 0;
    let eligibilityGetCount = 0;
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftGetCount += 1;
        return HttpResponse.json({
          ok: true,
          data:
            serverAnswers === null
              ? { exists: false, answers: [], updatedAt: null }
              : { exists: true, answers: serverAnswers, updatedAt: '2026-11-20T12:00:00' },
          message: null,
        });
      }),
      http.get(`*/recruitments/${RECRUITMENT_ID}/applications/eligibility`, () => {
        eligibilityGetCount += 1;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
      http.put<PathParams, UpsertDraftPayload>(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        const body = await request.json();
        putCount += 1;
        const putNumber = putCount;
        putEvents.push(`start${putNumber}`);
        await (putNumber === 1 ? firstPutGate : secondPutGate);
        // 서버는 커밋한 뒤 응답한다 — 저장본은 게이트를 지난 응답 직전에 바뀐다.
        serverAnswers = body.answers;
        putEvents.push(`end${putNumber}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const firstVisit = renderApplyPage(queryClient);

    const textarea = await screen.findByRole('textbox', { name: /지원 동기/ });
    await user.type(textarea, '첫');
    await waitFor(() => expect(putEvents).toEqual(['start1']), { timeout: 4000 });
    await user.type(textarea, '째');
    firstVisit.unmount();
    // 첫 방문의 저장본 쿼리(gcTime 0)가 치워질 한 틱만 흘린다 — 같은 틱이면 남은 캐시로 열려 고친 코드도 실패한다. PUT 은 기다리지 않는다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    const draftGetCountBeforeReentry = draftGetCount;
    const eligibilityGetCountBeforeReentry = eligibilityGetCount;

    renderApplyPage(queryClient);
    // 기준 사건: 다시 들어온 화면의 자격 확인 도착 — 저장본 GET 을 바로 보냈다면 함께 나갔다.
    await waitFor(() => expect(eligibilityGetCount).toBe(eligibilityGetCountBeforeReentry + 1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(draftGetCount).toBe(draftGetCountBeforeReentry);
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();

    releaseFirstPut();
    // 기준 사건: 줄 선 떠날 때 저장이 출발했다 — 앞 저장만 기다렸다면 이 사이에 GET 이 나갔다.
    await waitFor(() => expect(putEvents).toEqual(['start1', 'end1', 'start2']));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(draftGetCount).toBe(draftGetCountBeforeReentry);
    expect(screen.queryByRole('textbox', { name: /지원 동기/ })).not.toBeInTheDocument();

    releaseSecondPut();
    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('첫째');
    expect(draftGetCount).toBe(draftGetCountBeforeReentry + 1);
    expect(putEvents).toEqual(['start1', 'end1', 'start2', 'end2']);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  }, 10_000);

  it('떠난 뒤 끝난 저장은 저장본 캐시를 새로 만들지 않는다', async () => {
    let draftPutCount = 0;
    let releasePut: () => void = () => {};
    const putGate = new Promise<void>((resolve) => {
      releasePut = resolve;
    });
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async () => {
        draftPutCount += 1;
        await putGate;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = makeQueryClient();
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    view.unmount();
    // 저장본 쿼리(gcTime 0)가 지워질 한 틱을 흘린다 — 게이트가 없으면 저장이 먼저 끝나 캐시 가드를 지워도 통과한다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(queryClient.getQueryState(draftQueryKeys.byRecruitment(RECRUITMENT_ID))).toBeUndefined();

    await waitFor(() => expect(draftPutCount).toBe(1));
    releasePut();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    // 새로 만들면 기본 gcTime 5분으로 남아, 5분 안에 다시 들어올 때 서버 저장본 대신 이 캐시로 연다.
    expect(queryClient.getQueryState(draftQueryKeys.byRecruitment(RECRUITMENT_ID))).toBeUndefined();
  });

  it('떠날 때 보낸 저장이 끝나면 mutation 캐시에서 치워진다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    // 끝난 mutation 을 바로 치우게 gcTime 0 — 관찰자가 붙어 있으면 그래도 남아 답 전문이 메모리에 쌓인다.
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, refetchOnWindowFocus: false },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    view.unmount();
    // PUT 도착을 먼저 기다린다 — 보내지 않았으면 캐시는 처음부터 비어 있다.
    await waitFor(() => expect(draftBodies).toHaveLength(1));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
  });

  it('떠날 때 보낸 저장이 실패해도 처리되지 않은 거부 없이 mutation 캐시에서 치워진다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 });
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, refetchOnWindowFocus: false },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    const user = userEvent.setup();
    const view = renderApplyPage(queryClient);

    await user.type(await screen.findByRole('textbox', { name: /지원 동기/ }), '열정');
    view.unmount();
    await waitFor(() => expect(draftPutCount).toBe(1));
    // 알릴 화면이 없어 삼킨다 — 거부가 새면 Vitest 가 Unhandled Rejection 으로 실행을 실패시킨다.
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
  });
});

describe('ApplyForm — 화면이 가려질 때 자동저장', () => {
  function changeVisibility(visibilityState: DocumentVisibilityState) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibilityState });
    fireEvent(document, new Event('visibilitychange'));
  }
  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('입력 뒤 2초 안에 가려지면 마지막 답을 keepalive 로 바로 보내고, 남은 타이머가 같은 답을 다시 보내지 않는다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    const keepaliveFlags: boolean[] = [];
    server.use(
      http.put<PathParams, UpsertDraftPayload>(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        keepaliveFlags.push(request.keepalive);
        draftBodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '마지막 문장');
    changeVisibility('hidden');
    // 기본 대기 1초 — 2초 디바운스가 보낸 것이면 여기서 걸린다.
    await waitFor(() => expect(draftBodies).toHaveLength(1));
    expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: ['마지막 문장'] }] }]);
    expect(keepaliveFlags).toEqual([true]);

    changeVisibility('visible');
    expect(await within(screen.getByRole('banner')).findByText(/^마지막 저장 /)).toBeInTheDocument();
    changeVisibility('hidden');
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(draftBodies).toHaveLength(1);
  }, 10_000);

  // 문서가 내려가면 타이머·다음 태스크는 돌지 않는다 — 이벤트 처리와 이어지는 마이크로태스크 안에서 요청이 나가야 한다.
  it('가려지면 타이머를 기다리지 않고 요청을 보낸다', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.useFakeTimers();
    try {
      changeVisibility('hidden');
      for (let microtask = 0; microtask < 50; microtask += 1) await Promise.resolve();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      fetchSpy.mockRestore();
    }
    // 이 PUT 이 다음 테스트의 핸들러에 잡히지 않게 끝까지 기다린다.
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  // 떠 있는 디바운스 저장과 같은 답은 가려질 때 다시 보내지 않는다 — 그 저장 자체가 문서가 내려가도 끝나야 한다.
  it('디바운스 저장도 keepalive 로 보낸다', async () => {
    const keepaliveFlags: boolean[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, ({ request }) => {
        keepaliveFlags.push(request.keepalive);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await waitFor(() => expect(keepaliveFlags).toEqual([true]), { timeout: 4000 });
  }, 10_000);

  // Safari 는 문서가 내려갈 때 visibilitychange 가 오지 않을 수 있다. pagehide 는 아직 visible 일 때 온다.
  it('pagehide 만 와도 보내고, 바로 이어 가려짐이 와도 한 번만 보낸다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const user = userEvent.setup();
    const { queryClient } = renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');

    // 두 이벤트 사이에 렌더가 끼지 않게 한 act 로 묶는다 — 문서가 내려갈 때와 같은 순서다.
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
      changeVisibility('hidden');
    });
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
    await waitFor(() => expect(draftBodies).toEqual([{ answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정'] }] }]));
  });

  // 메인 스레드가 바빠 2초를 넘긴 채 가려지면 WebKit 은 React 렌더(타이머 정리)보다 밀린 타이머를 먼저 돌린다.
  it('가려질 때 보낸 직후 밀린 디바운스 타이머가 렌더보다 먼저 돌아도 같은 답을 한 번만 보낸다', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { queryClient } = renderForm();
    try {
      fireEvent.change(screen.getByRole('textbox', { name: /지원 동기/ }), { target: { value: '열정' } });
      act(() => {
        vi.advanceTimersByTime(1999);
        changeVisibility('hidden');
        vi.advanceTimersByTime(1);
      });
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });

  it('열기만 했거나 300자를 넘긴 답이 있으면 가려져도 보내지 않는다', async () => {
    const draftBodies: UpsertDraftPayload[] = [];
    server.use(recordDraftSave(draftBodies));
    const { queryClient } = renderForm();

    changeVisibility('hidden');
    expect(queryClient.isMutating()).toBe(0);
    changeVisibility('visible');
    fireEvent.change(screen.getByRole('textbox', { name: /지원 동기/ }), { target: { value: 'a'.repeat(301) } });
    changeVisibility('hidden');
    expect(queryClient.isMutating()).toBe(0);
    expect(draftBodies).toHaveLength(0);
  });

  it('가려질 때 보낸 저장이 실패하면 오류를 알리고 2초 뒤 다시 보내 저장한다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return draftPutCount === 1
          ? HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 })
          : new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    changeVisibility('hidden');
    const header = screen.getByRole('banner');
    expect(await within(header).findByText(AUTOSAVE_FAILED_TEXT)).toBeInTheDocument();
    expect(draftPutCount).toBe(1);
    expect(await within(header).findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(draftPutCount).toBe(2);
  }, 10_000);

  it('저장 중에 고친 답은 가려질 때 진행 중 저장 뒤로 줄 세워 한 번 보낸다', async () => {
    const putEvents: string[] = [];
    let releaseFirstPut: () => void = () => {};
    const firstPutGate = new Promise<void>((resolve) => {
      releaseFirstPut = resolve;
    });
    server.use(
      http.put<PathParams, UpsertDraftPayload>(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        const savedText = (await request.json()).answers[0]?.values[0];
        putEvents.push(`${savedText} 시작`);
        if (savedText === '첫') await firstPutGate;
        putEvents.push(`${savedText} 끝`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    await user.type(textarea, '첫');
    await waitFor(() => expect(putEvents).toEqual(['첫 시작']), { timeout: 4000 });
    await user.type(textarea, '째');
    changeVisibility('hidden');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(putEvents).toEqual(['첫 시작']);
    // 줄 선 채 앱을 한 번 더 오가도 같은 답을 또 줄 세우지 않는다.
    changeVisibility('visible');
    changeVisibility('hidden');

    releaseFirstPut();
    // 기본 대기 1초 — 진행 중 저장이 끝난 뒤 디바운스(2초)를 다시 기다리지 않는다.
    await waitFor(() => expect(putEvents).toEqual(['첫 시작', '첫 끝', '첫째 시작', '첫째 끝']));
    expect(await within(screen.getByRole('banner')).findByText(/^마지막 저장 /)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(putEvents).toEqual(['첫 시작', '첫 끝', '첫째 시작', '첫째 끝']);
  }, 15_000);
});

describe('자동저장 — 보내는 때와 재전송', () => {
  it('임시저장이 있는 지원서를 열기만 하면 PUT 을 보내지 않는다', async () => {
    let draftPutCount = 0;
    server.use(
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: ['저장된 답'] }],
            updatedAt: '2026-11-01T20:00:00',
          },
          message: null,
        }),
      ),
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApplyPage();

    expect(await screen.findByRole('textbox', { name: /지원 동기/ })).toHaveValue('저장된 답');
    await new Promise((resolve) => setTimeout(resolve, 2500));

    expect(draftPutCount).toBe(0);
  }, 10_000);

  it('임시저장이 400 이면 같은 내용을 다시 보내지 않고, 답을 고치면 다시 보낸다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        return HttpResponse.json(
          { ok: false, data: null, message: 'answers[0].values[0]: 답변은 300자 이하여야 합니다.' },
          { status: 400 },
        );
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    await user.type(textarea, '열정');
    expect(await within(screen.getByRole('banner')).findByText(AUTOSAVE_FAILED_TEXT, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(draftBodies).toHaveLength(1);
    // 수정 전에는 error 로 바뀔 때마다 2초 뒤 같은 body 를 또 보낸다.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(draftBodies).toHaveLength(1);

    await user.type(textarea, '!');
    await waitFor(() => expect(draftBodies).toHaveLength(2), { timeout: 4000 });
    expect(draftBodies.at(-1)).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정!'] }] });
  }, 15_000);

  it('저장 중에는 다음 PUT 을 보내지 않고, 끝난 뒤 마지막 답을 한 번 보낸다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        // 첫 PUT 만 디바운스(2초)보다 오래 걸리게 해 저장 중 입력을 만든다.
        if (draftBodies.length === 1) await delay(3000);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    await user.type(textarea, '첫');
    await waitFor(() => expect(draftBodies).toHaveLength(1), { timeout: 4000 });
    await user.type(textarea, '째');
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(draftBodies).toHaveLength(1);

    await waitFor(() => expect(draftBodies).toHaveLength(2), { timeout: 5000 });
    expect(draftBodies[1]).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: ['첫째'] }] });
  }, 15_000);

  it('임시저장이 500 이면 2초 뒤 같은 내용을 다시 보내 저장한다', async () => {
    let draftPutCount = 0;
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
        draftPutCount += 1;
        if (draftPutCount === 1) {
          return HttpResponse.json(
            { ok: false, data: null, message: '일시적인 오류가 발생했습니다.' },
            { status: 500 },
          );
        }
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 7000 })).toBeInTheDocument();
    expect(draftPutCount).toBe(2);
  }, 15_000);

  // 응답을 기다리지 않고 실패하면 오류 → 저장 중 → 오류가 한 렌더로 합쳐진다 — 그래도 재시도 타이머가 다시 걸려야 한다.
  it('오프라인처럼 곧바로 실패해도 2초마다 다시 보낸다', async () => {
    let draftPutAttempts = 0;
    registerConnectivityAdapter((request) => {
      if (request?.method !== 'PUT') return true;
      draftPutAttempts += 1;
      return false;
    });
    try {
      const user = userEvent.setup();
      renderForm();
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await waitFor(() => expect(draftPutAttempts).toBe(3), { timeout: 8000 });
    } finally {
      registerConnectivityAdapter(null);
    }
  }, 12_000);

  // 재시도 저장 중에 오류 문구가 빠지면 모바일 상단 바가 둘째 줄을 잃어 2초마다 높이가 바뀌고, 입력 중인 칸이 밀린다.
  it('오류 뒤 다시 저장하는 동안에도 오류 문구와 둘째 줄 배치를 그대로 두고 옆에 스피너를 띄운다', async () => {
    let draftPutCount = 0;
    let releaseRetry: () => void = () => {};
    const retryGate = new Promise<void>((resolve) => {
      releaseRetry = resolve;
    });
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async () => {
        draftPutCount += 1;
        if (draftPutCount === 1) {
          return HttpResponse.json(
            { ok: false, data: null, message: '일시적인 오류가 발생했습니다.' },
            { status: 500 },
          );
        }
        await retryGate;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    const header = screen.getByRole('banner');
    const errorStatus = (await within(header).findByText(AUTOSAVE_FAILED_TEXT, {}, { timeout: 4000 })).parentElement;
    expect(errorStatus).toHaveClass('max-lg:basis-full');
    expect(autosaveSpinnerIn(header)).toBeNull();
    // 한 번도 저장되기 전 실패에도 점·스피너 12px 자리를 둔다 — 저장 중에만 그리면 재시도마다 문구 폭이 바뀌어 좁은 화면 줄바꿈이 흔들린다.
    const indicatorSlot = errorStatus?.firstElementChild;
    expect(indicatorSlot).toHaveClass('w-3');

    await waitFor(() => expect(draftPutCount).toBe(2), { timeout: 4000 });
    // 자리 안이 아니라 상단 바 전체에서 찾는다 — 자리 안에서 찾으면 아래 parentElement 단언이 늘 참이다.
    const spinner = await waitFor(() => {
      const spinning = autosaveSpinnerIn(header);
      expect(spinning).not.toBeNull();
      return spinning;
    });
    expect(within(header).getByText(AUTOSAVE_FAILED_TEXT).parentElement).toBe(errorStatus);
    expect(errorStatus).toHaveClass('max-lg:basis-full');
    expect(errorStatus).toContainElement(spinner as HTMLElement);
    expect(spinner?.parentElement).toBe(indicatorSlot);

    releaseRetry();
    expect(await within(header).findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(AUTOSAVE_FAILED_TEXT)).not.toBeInTheDocument();
    expect(autosaveSpinnerIn(header)).toBeNull();
  }, 15_000);

  it('임시저장이 404 이면 같은 내용을 다시 보내지 않고, 답을 고치면 다시 보낸다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        return HttpResponse.json(
          { ok: false, data: null, message: '모집 공고를 찾을 수 없습니다.' },
          { status: 404 },
        );
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    await user.type(textarea, '열정');
    expect(await within(screen.getByRole('banner')).findByText(AUTOSAVE_FAILED_TEXT, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(draftBodies).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(draftBodies).toHaveLength(1);

    await user.type(textarea, '!');
    await waitFor(() => expect(draftBodies).toHaveLength(2), { timeout: 4000 });
    expect(draftBodies.at(-1)).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정!'] }] });
  }, 15_000);

  it('임시저장이 401 이면 2초 뒤 같은 내용을 다시 보내 저장한다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        // 갱신이 잠깐 안 돼(unavailable) 원래 401 이 올라온 경우 — 세션은 살아 있으니 멈추면 마지막 답을 잃는다.
        if (draftBodies.length === 1) {
          return HttpResponse.json({ ok: false, data: null, message: '인증이 필요합니다.' }, { status: 401 });
        }
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 7000 })).toBeInTheDocument();
    expect(draftBodies).toEqual([
      { answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정'] }] },
      { answers: [{ questionId: TEXT_QUESTION_ID, values: ['열정'] }] },
    ]);
  }, 15_000);

  const OVERFLOW_TEXT = /^300자를 넘은 답변이 있어 임시저장하지 않았어요\. 300자 이내로 줄여주세요\.$/;

  // 한글 조합 중엔 textarea 값이 maxLength 를 잠깐 넘는다 — fireEvent.change 로 그 값을 흉내 낸다(user.type 은 maxLength 를 지킨다).
  it('주관식이 300자를 넘으면 PUT 대신 안내를 띄우고, 300자 이내로 돌아오면 다시 저장한다', async () => {
    const draftBodies: unknown[] = [];
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });
    const fullText = 'a'.repeat(300);

    fireEvent.change(textarea, { target: { value: fullText } });
    await waitFor(() => expect(draftBodies).toHaveLength(1), { timeout: 4000 });
    expect(draftBodies[0]).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: [fullText] }] });
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: `${fullText}b` } });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(draftBodies).toHaveLength(1);
    expect(await within(screen.getByRole('banner')).findByText(OVERFLOW_TEXT, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByTestId('apply-autosave-announcer')).toHaveTextContent(OVERFLOW_TEXT);
    expect(screen.getByText('301/300')).toBeInTheDocument();

    // 직전 저장값과 같은 300자로 돌아와도 다시 저장해야 안내가 사라진다.
    fireEvent.change(textarea, { target: { value: fullText } });
    await waitFor(() => expect(draftBodies).toHaveLength(2), { timeout: 4000 });
    expect(draftBodies[1]).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: [fullText] }] });
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(OVERFLOW_TEXT)).not.toBeInTheDocument();
    expect(screen.getByTestId('apply-autosave-announcer')).toBeEmptyDOMElement();

    const otherFullText = `${'a'.repeat(299)}b`;
    fireEvent.change(textarea, { target: { value: otherFullText } });
    await waitFor(() => expect(draftBodies).toHaveLength(3), { timeout: 4000 });
    expect(draftBodies.at(-1)).toEqual({ answers: [{ questionId: TEXT_QUESTION_ID, values: [otherFullText] }] });
  }, 20_000);

  it('불러온 임시저장이 300자를 넘으면 다른 답을 고쳐도 PUT 대신 안내를 띄우고, 줄이면 저장한다', async () => {
    const draftBodies: unknown[] = [];
    const overflowText = 'a'.repeat(600);
    server.use(
      mockRecruitmentDetailHandler(makeRecruitment({ questionItems: MIXED_QUESTION_ITEMS })),
      http.get(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({
          ok: true,
          data: {
            exists: true,
            answers: [{ questionId: TEXT_QUESTION_ID, values: [overflowText] }],
            updatedAt: '2026-07-01T09:00:00',
          },
          message: null,
        }),
      ),
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async ({ request }) => {
        draftBodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApplyPage();

    const textarea = await screen.findByRole('textbox', { name: /지원 동기/ });
    expect(textarea).toHaveValue(overflowText);
    expect(screen.getByText('300자까지만 입력돼요.')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(draftBodies).toHaveLength(0);
    expect(await within(screen.getByRole('banner')).findByText(OVERFLOW_TEXT, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('600/300')).toBeInTheDocument();

    const fullText = 'a'.repeat(300);
    fireEvent.change(textarea, { target: { value: fullText } });
    await waitFor(() => expect(draftBodies).toHaveLength(1), { timeout: 4000 });
    expect(draftBodies[0]).toEqual({
      answers: [
        { questionId: TEXT_QUESTION_ID, values: [fullText] },
        { questionId: SINGLE_QUESTION_ID, values: [SINGLE_CHOICE_MONDAY_ID] },
        { questionId: MULTI_QUESTION_ID, values: [] },
      ],
    });
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(OVERFLOW_TEXT)).not.toBeInTheDocument();
  }, 20_000);
});

describe('ApplyForm — 주관식 글자 수', () => {
  it('주관식 입력칸은 서버 한도 300자로 막고 지금 글자 수를 보여준다', async () => {
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    // 서버 ApplicationAnswerRules.TEXT_MAX_LENGTH(임시저장·제출 요청의 @Size 상한)와 같은 값이다.
    expect(textarea).toHaveAttribute('maxlength', '300');
    expect(screen.getByText('0/300')).toBeInTheDocument();

    await user.type(textarea, '열정');
    expect(screen.getByText('2/300')).toBeInTheDocument();
  });

  it('300자에 닿으면 글자 수를 강조하고 더 들어가지 않는다고 알린다', async () => {
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });
    expect(screen.queryByText('300자까지만 입력돼요.')).not.toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: 'a'.repeat(300) } });

    expect(screen.getByText('300자까지만 입력돼요.')).toBeInTheDocument();
    expect(screen.getByText('300/300')).toHaveClass('text-warm-deep');
  });

  it('필수 질문을 비우고 제출하면 그 질문 카드에 오류 테두리가 붙는다', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const group = screen.getByRole('group', { name: /지원 동기/ });
    expect(group.parentElement).toHaveClass('border-coral');
  });
});

describe('ApplyForm — 진행 레일 화면', () => {
  it('상단 바는 동아리 페이지로 돌아가는 링크와 저장 상태를 하나씩 둔다', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.getByRole('link', { name: '테스트 동아리 동아리 페이지로' })).toHaveAttribute('href', '/clubs/1');
    expect(screen.getAllByRole('button', { name: '지원서 제출하기' })).toHaveLength(1);

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(await screen.findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getAllByText(/^마지막 저장 /)).toHaveLength(1);
  }, 10_000);

  // 저장 중에 저장 시각 문구가 스피너로 바뀌면 상태 자리 폭이 달라 모바일 이름 말줄임 폭이 저장마다 깜빡인다.
  it('저장된 뒤 다음 저장 중에도 마지막 저장 시각을 두고 같은 폭의 점 자리에 스피너를 띄운다', async () => {
    let draftPutCount = 0;
    let releaseSecondSave: () => void = () => {};
    const secondSaveGate = new Promise<void>((resolve) => {
      releaseSecondSave = resolve;
    });
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async () => {
        draftPutCount += 1;
        if (draftPutCount === 2) await secondSaveGate;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const textarea = screen.getByRole('textbox', { name: /지원 동기/ });

    await user.type(textarea, '열정');
    const savedStatus = await screen.findByText(/^마지막 저장 \d{2}:\d{2}:\d{2}$/, {}, { timeout: 4000 });
    const savedText = savedStatus.textContent ?? '';
    const dotSlot = savedStatus.firstElementChild;
    expect(dotSlot).toHaveClass('w-3');

    await user.type(textarea, '!');
    await waitFor(() => expect(draftPutCount).toBe(2), { timeout: 4000 });
    const spinner = await waitFor(() => {
      const spinning = autosaveSpinnerIn(dotSlot);
      expect(spinning).not.toBeNull();
      return spinning;
    });
    expect(screen.getByText(savedText)).toBe(savedStatus);
    expect(spinner?.parentElement).toBe(dotSlot);
    expect(dotSlot).toHaveClass('w-3');

    releaseSecondSave();
    await waitFor(() => expect(autosaveSpinnerIn(dotSlot)).toBeNull(), {
      timeout: 4000,
    });
    expect(screen.getByText(/^마지막 저장 /)).toBe(savedStatus);
  }, 15_000);

  it('답을 채우면 진행 막대와 남은 필수 안내가 바뀐다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    const bar = screen.getByRole('progressbar', { name: '답한 문항' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('필수 문항 2개가 남았어요')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');

    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByText('필수 문항 1개가 남았어요')).toBeInTheDocument();
  });

  it('필수를 비우고 제출하면 확인할 문항 수를 알리고, 답을 고치면 그 수가 줄어든다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    const panel = screen.getByRole('region', { name: '작성 현황' });
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(within(panel).getByText('확인이 필요한 문항이 2개 있어요')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '월요일' }));
    expect(within(panel).getByText('확인이 필요한 문항이 1개 있어요')).toBeInTheDocument();
  });

  it('레일 문항을 누르면 그 질문의 컨트롤로 포커스가 간다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    // 아무것도 안 썼으면 '다음에 쓸 문항'은 첫 문항이다 — 둘째 문항은 '아직 안 씀'.
    expect(screen.getByRole('button', { name: /지원 동기는\?, 다음에 쓸 문항/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /주 활동 요일은\?, 아직 안 씀/ }));
    expect(screen.getByRole('radiogroup', { name: /주 활동 요일/ })).toHaveFocus();
  });

  it('모바일 시트에서 문항을 고르면 시트가 닫히고 그 질문으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    await user.click(within(sheet).getByRole('button', { name: /관심 분야를 모두 고르세요/ }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '작성 현황' })).not.toBeInTheDocument());
    await waitFor(() => expect(document.getElementById(`q-${MULTI_QUESTION_ID}`)).toHaveFocus());
  });

  it('동아리 카드가 모집 제목을 h1 으로, 분류·소속과 상시모집을 보여 준다', async () => {
    renderForm();
    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(within(card).getByRole('heading', { level: 1, name: '테스트 모집' })).toBeInTheDocument();
    expect(within(card).getByText('상시모집')).toBeInTheDocument();
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
  });

  it('동아리 상세 조회가 실패해도 폼은 그대로 쓸 수 있다', async () => {
    server.use(
      http.get('*/clubs/:clubId', () => HttpResponse.json({ ok: false, data: null, message: '오류' }, { status: 500 })),
    );
    const { queryClient } = renderForm();
    // 실패 응답이 실제로 도착한 뒤의 화면을 본다 — 받는 중 화면(이니셜·소속 없음)과 구별되지 않으므로.
    await waitFor(() => expect(queryClient.getQueryState(clubQueryKeys.detail(1))?.status).toBe('error'));
    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toBeEnabled();
    expect(within(card).getByText('테')).toBeInTheDocument();
    expect(within(card).queryByText('취미 · 중앙동아리')).not.toBeInTheDocument();
    // 소속 줄 자리는 실패해도 남는다(조회 전과 같은 높이) — 빈 자리는 보조기술에서 숨긴다.
    const affiliationSlot = within(card).getByText('테스트 동아리').nextElementSibling;
    expect(affiliationSlot).toHaveAttribute('aria-hidden', 'true');
    expect(affiliationSlot?.textContent?.trim()).toBe('');
  });

  it('카드의 동아리 이름은 두 줄까지 줄바꿈해 보이고, 상단 바 링크의 이름은 한 줄 말줄임을 유지한다', async () => {
    renderForm();
    const card = screen.getByRole('region', { name: '테스트 모집' });
    const cardName = within(card).getByText('테스트 동아리');
    expect(cardName).toHaveClass('line-clamp-2', 'break-keep', '[overflow-wrap:anywhere]');
    expect(cardName).not.toHaveClass('truncate');
    const headerLink = screen.getByRole('link', { name: '테스트 동아리 동아리 페이지로' });
    expect(within(headerLink).getByText('테스트 동아리')).toHaveClass('truncate');
    // 상세 요청이 끝날 때까지 기다려 테스트 뒤에 요청이 떠 있지 않게 한다.
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
  });

  it('데스크톱 레일의 최대 높이는 main 아래 여백만큼 더 뺀다 — 맨 아래로 내려도 레일 위쪽이 창 밖으로 밀리지 않게', () => {
    // 레일 감싸개는 main 아래 여백 위에서 끝난다 — 맨 아래 스크롤에서 sticky 레일은 '창 높이 − 아래 여백' 안으로 밀려 올라가므로,
    // 최대 높이가 그보다 크면 위 끝이 0 위로 나간다(12/14 측정: 1280×380 에서 −48px).
    renderForm();
    const bottomPadding = /(?:^|\s)lg:pb-(\d+)(?:\s|$)/.exec(screen.getByRole('main').className);
    expect(bottomPadding).not.toBeNull();
    const bottomPaddingRem = Number(bottomPadding?.[1]) / 4;
    expect(screen.getByRole('region', { name: '작성 현황' })).toHaveClass(
      'lg:sticky',
      'lg:top-6',
      `lg:max-h-[calc(100dvh-${bottomPaddingRem}rem)]`,
    );
  });

  it('모바일에서 길게 넘치는 모집 안내는 접혀 있고 모두 보기로 펼친다', async () => {
    const user = userEvent.setup();
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
    try {
      renderForm({ content: '## 환영합니다\n\n- OT 9/30\n- 회비 2만 원' });
      const toggle = await screen.findByRole('button', { name: '모두 보기' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await user.click(toggle);
      expect(screen.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('내용 높이가 접는 임계(접힌 76px + 토글 줄 48px = 124px) 이하면 접지 않는다', () => {
    // 4줄 공고: 접으면 접힌 본문 + 토글 줄이 펼친 높이보다 커서 자리를 더 쓴다.
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(124);
    try {
      renderForm({ content: '네 줄짜리 안내 문단' });
      const guide = screen.getByRole('region', { name: '모집 안내' });
      expect(screen.queryByRole('button', { name: '모두 보기' })).not.toBeInTheDocument();
      // 넘치지 않으면 접힘 클래스 자체가 없다 — 데스크톱 폭 판정에 기대지 않고 모바일에서도 펼친 채 그린다.
      expect(within(guide).getByText('네 줄짜리 안내 문단').closest('div[id]')).not.toHaveClass('max-lg:overflow-hidden');
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('내용 높이가 접는 임계를 넘으면 접기 토글이 생긴다', async () => {
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(125);
    try {
      renderForm({ content: '다섯 줄짜리 안내 문단' });
      const toggle = await screen.findByRole('button', { name: '모두 보기' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toHaveClass('max-lg:overflow-hidden');
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('질문 이름은 번호와 제목, 선택 표기를 나눠 읽는다', () => {
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    // 구분은 마침표·쉼표가 맡는다 — 그 뒤 공백은 jsdom(dom-accessibility-api)이 요소 끝에서 잘라 내므로 선택으로 본다.
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveAccessibleName(/^1\. ?지원 동기는\?$/);
    expect(screen.getByRole('radiogroup', { name: /주 활동 요일/ })).toHaveAccessibleName(/^2\. ?주 활동 요일은\?$/);
    // 문항 fieldset 과 그 안 선택 컨테이너(role=group, aria-labelledby=제목) 둘 다 같은 이름이다.
    const multipleChoiceGroups = screen.getAllByRole('group', { name: /관심 분야/ });
    expect(multipleChoiceGroups).toHaveLength(2);
    multipleChoiceGroups.forEach((group) =>
      expect(group).toHaveAccessibleName(/^3\. ?관심 분야를 모두 고르세요, ?선택$/),
    );
  });

  it('모집 안내가 넘치지 않으면 접기 토글이 없다', () => {
    renderForm({ content: '짧은 안내' });
    expect(screen.getByRole('region', { name: '모집 안내' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '모두 보기' })).not.toBeInTheDocument();
  });

  it('마감된 뒤 레일에서 주관식 문항을 누르면 비활성 입력칸 대신 그 문항 제목으로 포커스가 간다', async () => {
    server.use(mockSubmitClosedHandler());
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_BANNER_TEXT);
    expect(screen.getByRole('textbox', { name: /지원 동기/ })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^지원 동기는\?, 답함/ }));
    expect(document.getElementById(`q-${TEXT_QUESTION_ID}-legend`)).toHaveFocus();
  });

  it('마감된 뒤 시트에서 주관식 문항을 고르면 포커스가 body 로 빠지지 않고 그 문항 제목에 간다', async () => {
    server.use(mockSubmitClosedHandler());
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_BANNER_TEXT);

    await user.click(screen.getByRole('button', { name: /작성 현황 보기/ }));
    const sheet = await screen.findByRole('dialog', { name: '작성 현황' });
    await user.click(within(sheet).getByRole('button', { name: /지원 동기는\?/ }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '작성 현황' })).not.toBeInTheDocument());
    await waitFor(() => expect(document.getElementById(`q-${TEXT_QUESTION_ID}-legend`)).toHaveFocus());
  });

  it('작성 중에는 질문 제목이 탭 순서·클릭 포커스를 받지 않는다', () => {
    renderForm();
    expect(document.getElementById(`q-${TEXT_QUESTION_ID}-legend`)).not.toHaveAttribute('tabindex');
  });

  it('작성 중 마감으로 바뀌면 동아리 카드의 D-day 알약이 사라진다', async () => {
    server.use(mockSubmitClosedHandler());
    const user = userEvent.setup();
    renderForm({ endDate: '2099-12-31' });
    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(await within(card).findByText(/^D-\d+$/)).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_BANNER_TEXT);
    expect(within(card).queryByText(/^D-\d+$/)).not.toBeInTheDocument();
  });

  it('접힌 모집 안내 안 링크로 포커스가 들어오면 펼친다', async () => {
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
    // jsdom 에는 scrollIntoView 가 없다 — 테스트 동안만 두고 원래대로 되돌린다.
    const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    // 부른 순간 토글 상태를 남긴다 — 접힌 배치에서 부르면 펼치며 그 스크롤이 다시 풀린다.
    const expandedAtScroll: Array<string | null> = [];
    const scrollIntoView = vi.fn((_options?: boolean | ScrollIntoViewOptions) => {
      expandedAtScroll.push(screen.getByRole('button', { name: /모두 보기|접기/ }).getAttribute('aria-expanded'));
    });
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      renderForm({ content: '[지원 안내 문서](https://example.com/guide)\n\n자세한 일정은 문서를 봐 주세요.' });
      expect(await screen.findByRole('button', { name: '모두 보기' })).toHaveAttribute('aria-expanded', 'false');
      const link = screen.getByRole('link', { name: '지원 안내 문서' });
      act(() => {
        link.focus();
      });
      expect(screen.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts[0]).toBe(link);
      expect(expandedAtScroll).toEqual(['true']);
      // 펼치며 안내문을 다시 만들면 누르던 링크가 사라져 포커스도 첫 누름도 잃는다.
      expect(link).toHaveFocus();
    } finally {
      scrollHeight.mockRestore();
      if (originalScrollIntoView === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
    }
  });

  it('제출 확인 창의 설명은 띄어쓰기 없는 긴 제목도 끊어 줄바꿈한다', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const dialog = await screen.findByRole('dialog');
    // break-words 는 격자 최소 폭을 줄이지 못해 긴 토큰이 '제출' 버튼을 화면 밖으로 민다 — anywhere 여야 한다.
    expect(within(dialog).getByText('테스트 모집 · 문항 1개 · 제출 후에는 수정할 수 없어요.')).toHaveClass(
      '[overflow-wrap:anywhere]',
    );
  });
});

describe('ApplyForm — 상태 표시·낭독', () => {
  it('필수를 비우고 제출하면 레일의 그 문항이 확인 필요로 바뀌고, 답하면 원래 상태로 돌아온다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    const panel = screen.getByRole('region', { name: '작성 현황' });
    const railRow = (name: RegExp) => within(panel).getByRole('button', { name });

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(railRow(/^지원 동기는\?/)).toHaveAccessibleName('지원 동기는?, 확인 필요');
    expect(railRow(/^주 활동 요일은\?/)).toHaveAccessibleName('주 활동 요일은?, 확인 필요');

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(railRow(/^지원 동기는\?/)).toHaveAccessibleName('지원 동기는?, 답함');
    expect(railRow(/^주 활동 요일은\?/)).toHaveAccessibleName('주 활동 요일은?, 확인 필요');

    await user.click(screen.getByRole('radio', { name: '월요일' }));
    expect(railRow(/^주 활동 요일은\?/)).toHaveAccessibleName('주 활동 요일은?, 답함');
    expect(railRow(/^관심 분야를 모두 고르세요/)).toHaveAccessibleName(/^관심 분야를 모두 고르세요, 다음에 쓸 문항, ?선택$/);
  });

  it('검증 실패 때 문항마다 alert 를 넣지 않고, 다중 선택 컨테이너는 문항 제목을 이름으로 하는 group 이다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: REQUIRED_MULTI_QUESTION_ITEMS });
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const errorText = document.getElementById(`q-${MULTI_QUESTION_ID}-error`);
    expect(errorText).not.toBeNull();
    expect(errorText).not.toHaveAttribute('role');
    expect(screen.queryAllByRole('alert')).toHaveLength(0);

    // 첫 위반으로 포커스가 가는 컨테이너가 이름(문항 제목)과 설명(오류)을 함께 읽힌다.
    const choiceGroup = document.getElementById(`q-${MULTI_QUESTION_ID}`);
    expect(choiceGroup).toHaveFocus();
    expect(choiceGroup).toHaveAttribute('role', 'group');
    expect(choiceGroup).toHaveAttribute('aria-labelledby', `q-${MULTI_QUESTION_ID}-legend`);
    expect(choiceGroup).toHaveAccessibleName(/관심 분야를 모두 고르세요/);
    expect(choiceGroup).toHaveAttribute('aria-describedby', `q-${MULTI_QUESTION_ID}-error`);
  });

  it('검증 요약은 처음부터 있는 낭독 영역이 알리고, 같은 상태로 다시 제출해도 새 글로 다시 알리며, 통과하면 비운다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    const announcer = screen.getByTestId('apply-validation-announcer');
    expect(announcer).toHaveAttribute('aria-live', 'polite');
    expect(announcer).toHaveClass('sr-only');
    expect(announcer).toBeEmptyDOMElement();

    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(announcer).toHaveTextContent(/^확인이 필요한 문항이 2개 있어요$/);
    const firstMessage = announcer.firstElementChild;
    expect(firstMessage).not.toBeNull();

    // 글이 같아도 안쪽 노드를 새로 만들어야 낭독기가 다시 읽는다 — 영역 자체는 그대로다.
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(screen.getByTestId('apply-validation-announcer')).toBe(announcer);
    expect(announcer.children).toHaveLength(1);
    expect(announcer.firstElementChild).not.toBe(firstMessage);
    expect(announcer).toHaveTextContent(/^확인이 필요한 문항이 2개 있어요$/);

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(announcer).toBeEmptyDOMElement();
  });

  it('검증에 걸린 문항을 모두 고치면 다시 제출하지 않아도 검증 요약을 비운다', async () => {
    // 낭독 영역에 남은 글은 탐색 중 다시 읽힐 수 있다 — 고칠 것이 없는데 'N개 있어요' 가 남지 않게.
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    const announcer = screen.getByTestId('apply-validation-announcer');
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
    expect(announcer).toHaveTextContent(/^확인이 필요한 문항이 2개 있어요$/);

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    expect(announcer).not.toBeEmptyDOMElement();
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    expect(announcer).toBeEmptyDOMElement();
  });

  it('자동저장 실패 문구만 처음부터 있는 낭독 영역에 두고, 다시 저장하는 동안 글을 바꾸지 않으며, 저장되면 비운다', async () => {
    let draftPutCount = 0;
    let releaseRetry: () => void = () => {};
    const retryGate = new Promise<void>((resolve) => {
      releaseRetry = resolve;
    });
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, async () => {
        draftPutCount += 1;
        if (draftPutCount === 1) {
          return HttpResponse.json(
            { ok: false, data: null, message: '일시적인 오류가 발생했습니다.' },
            { status: 500 },
          );
        }
        await retryGate;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderForm();
    const announcer = screen.getByTestId('apply-autosave-announcer');
    expect(announcer).toHaveAttribute('aria-live', 'polite');
    expect(announcer).toHaveClass('sr-only');
    expect(announcer).toBeEmptyDOMElement();

    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await waitFor(() => expect(announcer).toHaveTextContent(AUTOSAVE_FAILED_TEXT), { timeout: 4000 });
    const failedTextNode = announcer.firstChild;

    // 재시도 저장 중 — 스피너는 시각 전용(상태 낭독 없음)이고, 낭독 영역의 글 노드는 그대로라 다시 읽히지 않는다.
    await waitFor(() => expect(draftPutCount).toBe(2), { timeout: 4000 });
    await waitFor(() => expect(autosaveSpinnerIn(screen.getByRole('banner'))).not.toBeNull());
    expect(document.querySelector('[role="status"]')).toBeNull();
    expect(screen.queryByLabelText('저장 중')).not.toBeInTheDocument();
    expect(announcer.firstChild).toBe(failedTextNode);
    expect(announcer).toHaveTextContent(AUTOSAVE_FAILED_TEXT);

    releaseRetry();
    expect(await within(screen.getByRole('banner')).findByText(/^마지막 저장 /, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(announcer).toBeEmptyDOMElement();
  }, 15_000);

  it('자동저장이 마감(410)이면 자동저장 낭독 영역은 마감을 말하지 않는다 — 마감 배너(alert)가 알린다', async () => {
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({ ok: false, data: null, message: '마감된 모집 공고입니다.' }, { status: 410 }),
      ),
    );
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');

    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(CLOSED_BANNER_TEXT);
    expect(screen.getByTestId('apply-autosave-announcer')).toBeEmptyDOMElement();
  }, 10_000);

  it('자동저장 실패 문구가 남은 채 제출이 마감(409)으로 막히면 자동저장 낭독 영역을 비운다 — 마감 배너(alert)가 알린다', async () => {
    // 제출로 막히면 자동저장이 꺼질 뿐 직전 상태(오류)는 그대로다 — 낭독 영역을 비우는 것은 마감 가드다.
    server.use(
      http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () =>
        HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 }),
      ),
      mockSubmitClosedHandler(),
    );
    const user = userEvent.setup();
    renderForm();
    const announcer = screen.getByTestId('apply-autosave-announcer');
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await waitFor(() => expect(announcer).toHaveTextContent(AUTOSAVE_FAILED_TEXT), { timeout: 4000 });

    await submitAndConfirm(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_BANNER_TEXT);
    expect(announcer).toBeEmptyDOMElement();
  }, 10_000);
});

// jsdom 은 미디어 조건·고대비를 그리지 않는다 — 클래스로 고정하고 실제 배치·색은 브라우저 QA 에서 본다.
describe('ApplyForm — 문구·시각', () => {
  // 1024 미만 그리고 높이 400 이하 — max-lg: 에 높이 조건을 겹친다(Tailwind 는 글자 그대로 쓴 클래스만 만든다).
  const SHORT_SCREEN_STATIC = 'max-lg:[@media(max-height:400px)]:static';
  const SHORT_SCREEN_NO_SCROLL_MARGIN = 'max-lg:[@media(max-height:400px)]:scroll-m-0';
  // 키보드 포커스에만 건 여백은 같은 focus-visible 을 겹쳐야 0 이 우선순위에서 이긴다.
  const SHORT_SCREEN_NO_FOCUS_SCROLL_MARGIN = 'max-lg:[@media(max-height:400px)]:focus-visible:scroll-m-0';

  it('짧은 화면에서는 상단·하단 고정 바를 흐름에 두고, 바 몫 하단 여백과 포커스 대상의 scroll-margin 을 0 으로 한다', () => {
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
    try {
      renderForm({ questionItems: MIXED_QUESTION_ITEMS, content: '[안내 링크](https://example.com)' }, { restoredDraft: true });

      expect(screen.getByRole('banner')).toHaveClass('sticky', SHORT_SCREEN_STATIC);
      expect(screen.getByRole('region', { name: '작성 현황' })).toHaveClass('fixed', SHORT_SCREEN_STATIC);
      expect(screen.getByRole('main')).toHaveClass('pb-[calc(6.5rem+env(safe-area-inset-bottom))]', 'max-lg:[@media(max-height:400px)]:pb-0');

      // 상시 여백(문항 칸·선택 그룹·제목·안내 h2)은 평소 값을 두고 짧은 화면에서만 0.
      [
        screen.getByRole('textbox', { name: /지원 동기/ }),
        screen.getByRole('radiogroup', { name: /주 활동 요일/ }),
        document.getElementById(`q-${MULTI_QUESTION_ID}`),
        document.getElementById(`q-${TEXT_QUESTION_ID}-legend`),
        screen.getByRole('heading', { level: 2, name: '모집 안내' }),
      ].forEach((target) => expect(target).toHaveClass('scroll-mt-28', 'scroll-mb-28', SHORT_SCREEN_NO_SCROLL_MARGIN));

      // 키보드 포커스 여백(선택 input·안내 토글·복원 안내 닫기)은 focus-visible 을 겹친 0.
      [
        ...screen.getAllByRole('radio'),
        ...screen.getAllByRole('checkbox'),
        screen.getByRole('button', { name: '모두 보기' }),
        screen.getByRole('button', { name: '임시저장 안내 닫기' }),
      ].forEach((target) =>
        expect(target).toHaveClass('focus-visible:scroll-mt-28', 'focus-visible:scroll-mb-28', SHORT_SCREEN_NO_FOCUS_SCROLL_MARGIN),
      );

      // 안내 링크 여백은 마크다운 루트의 [&_a:focus-visible] 로 걸린다 — 0 도 같은 선택자를 겹친다.
      const guideToggle = screen.getByRole('button', { name: '모두 보기' });
      const guideBody = document.getElementById(guideToggle.getAttribute('aria-controls') ?? '');
      expect(within(guideBody ?? document.body).getByRole('link', { name: '안내 링크' })).toBeInTheDocument();
      expect(guideBody?.firstElementChild).toHaveClass(
        '[&_a:focus-visible]:scroll-mt-28',
        'max-lg:[@media(max-height:400px)]:[&_a:focus-visible]:scroll-m-0',
      );
    } finally {
      scrollHeight.mockRestore();
    }
  });

  it('마감 배너도 짧은 화면에서는 scroll-margin 을 0 으로 한다', async () => {
    server.use(mockSubmitClosedHandler());
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);

    expect(await screen.findByRole('alert')).toHaveClass('scroll-mt-28', SHORT_SCREEN_NO_SCROLL_MARGIN);
  });

  it('마감 문장(배너·레일)은 어절 단위로 줄을 바꾼다 — 한 음절만 다음 줄로 넘어가지 않게', async () => {
    server.use(mockSubmitClosedHandler());
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
    await submitAndConfirm(user);

    expect(within(await screen.findByRole('alert')).getByText(CLOSED_BANNER_TEXT)).toHaveClass('break-keep');
    expect(
      within(screen.getByRole('region', { name: '작성 현황' })).getByText('모집 마감 — 임시저장과 제출을 할 수 없어요'),
    ).toHaveClass('break-keep');
  });

  it('선택 input 은 기본 포커스 링을 끄고 타일 외곽선 한 겹만 남긴다', () => {
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    // outline-none 은 '2px 투명 외곽선'이라 고대비에서 다시 보인다 — 외곽선 자체를 없앤다.
    // 타일 외곽선은 :has() 로 그려진다 — 미지원 브라우저(Firefox 111~120)에서는 기본 링을 남겨 포커스가 보이게 한다.
    [...screen.getAllByRole('radio'), ...screen.getAllByRole('checkbox')].forEach((input) => {
      expect(input).toHaveClass('supports-[selector(:has(*))]:focus-visible:[outline:none]');
      expect(input).not.toHaveClass('focus-visible:[outline:none]');
      expect(input).not.toHaveClass('outline-none');
      expect(input.closest('label')).toHaveClass('has-[:focus-visible]:outline');
    });
  });

  it('고대비에서 오류 카드는 굵은 외곽선, 고른 타일은 Highlight 바탕으로 포커스 외곽선과 따로 구분된다', async () => {
    const user = userEvent.setup();
    renderForm({ questionItems: MIXED_QUESTION_ITEMS });
    await user.click(screen.getByRole('radio', { name: '월요일' }));
    await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));

    const errorCard = screen.getByRole('group', { name: /지원 동기/ }).parentElement;
    expect(errorCard).toHaveClass('border-coral', 'forced-colors:outline', 'forced-colors:outline-2');
    const answeredCard = screen.getByRole('radiogroup', { name: /주 활동 요일/ }).closest('fieldset')?.parentElement;
    expect(answeredCard).not.toHaveClass('forced-colors:outline');

    // 외곽선은 강제 색에서 글자색(HighlightText)을 따라가 바깥과 같아진다 — 고른 타일은 CanvasText 로 되돌려 고름·포커스가 함께 보이게.
    expect(screen.getByRole('radio', { name: '월요일' }).closest('label')).toHaveClass(
      'forced-colors:has-[:checked]:bg-[Highlight]',
      'forced-colors:has-[:checked]:text-[HighlightText]',
      'forced-colors:has-[:checked]:outline-[CanvasText]',
    );
    // 강제 색이 글자 뒤에 까는 Canvas 받침이 흰 글자를 가린다 — 고른 타일의 글자만 강제 색 조정을 뺀다(타일·input 은 그대로 받는다).
    expect(screen.getByText('월요일')).toHaveClass('forced-colors:[label:has(:checked)>&]:[forced-color-adjust:none]');
  });
});

describe('ApplyForm — 포커스·스크롤 후속', () => {
  type MediaQueryStubOptions = { desktop: boolean; short?: boolean };

  /** jsdom 에는 matchMedia 가 없다 — 1024px 이상·높이 400px 이하 여부만 정해 스텁한다. 걷기는 호출처가 Reflect.deleteProperty 로. */
  function stubDesktopMediaQuery({ desktop, short = false }: MediaQueryStubOptions) {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: (query === '(min-width: 1024px)' && desktop) || (query === '(max-height: 400px)' && short),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  }

  /** jsdom 에는 scrollIntoView 가 없다 — 테스트 동안만 두고 돌려받은 restore 로 원래대로 되돌린다. */
  function stubScrollIntoView() {
    const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    const scrollIntoView = vi.fn((_options?: boolean | ScrollIntoViewOptions) => {});
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    return {
      scrollIntoView,
      restore() {
        if (originalScrollIntoView === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
        else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
      },
    };
  }

  type GuideLayout = { toggleTop: number; headerBottom: number };

  /** 안내 토글·상단 바의 화면 위치를 정한다 — jsdom 은 배치를 계산하지 않아 모두 0 이다. */
  function mockGuideLayout(layout: GuideLayout) {
    return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.hasAttribute('data-apply-sticky-header')) return new DOMRect(0, layout.headerBottom - 60, 390, 60);
      if (this.matches('button[aria-controls]')) return new DOMRect(0, layout.toggleTop, 120, 44);
      return new DOMRect(0, 0, 0, 0);
    });
  }

  describe('긴 안내 접기', () => {
    it.each([
      ['화면 위로 사라지면', { toggleTop: -333, headerBottom: 60 }, -333 - 60 - 12],
      ['상단 바에 반쯤 가리면', { toggleTop: 30, headerBottom: 60 }, 30 - 60 - 12],
      // 짧은 화면에서 상단 바가 문서 흐름에 있어 화면 위로 지나가면 아래쪽이 0 이하다 — 화면 위 끝이 기준이다.
      ['상단 바가 흐름에 있어 화면 위로 지나갔으면(아래쪽 ≤ 0) 화면 위 끝 기준으로', { toggleTop: -333, headerBottom: -500 }, -333 - 12],
    ])('접은 뒤 토글이 %s 상단 바 아래 12px 자리로 스크롤한다', async (_caseName, layout, expectedScrollTop) => {
      const user = userEvent.setup();
      const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const rect = mockGuideLayout(layout);
      try {
        renderForm({ content: '## 환영합니다\n\n- OT 9/30\n- 회비 2만 원' });
        await user.click(await screen.findByRole('button', { name: '모두 보기' }));
        await user.click(screen.getByRole('button', { name: '접기' }));

        expect(screen.getByRole('button', { name: '모두 보기' })).toHaveAttribute('aria-expanded', 'false');
        expect(scrollBy).toHaveBeenCalledTimes(1);
        expect(scrollBy).toHaveBeenCalledWith({ top: expectedScrollTop });
      } finally {
        rect.mockRestore();
        scrollHeight.mockRestore();
        scrollBy.mockRestore();
      }
    });

    it('접은 뒤 토글이 상단 바 아래 화면 안에 있으면 스크롤하지 않는다', async () => {
      const user = userEvent.setup();
      const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const rect = mockGuideLayout({ toggleTop: 200, headerBottom: 60 });
      try {
        renderForm({ content: '## 환영합니다\n\n- OT 9/30\n- 회비 2만 원' });
        await user.click(await screen.findByRole('button', { name: '모두 보기' }));
        await user.click(screen.getByRole('button', { name: '접기' }));

        expect(screen.getByRole('button', { name: '모두 보기' })).toBeInTheDocument();
        expect(scrollBy).not.toHaveBeenCalled();
      } finally {
        rect.mockRestore();
        scrollHeight.mockRestore();
        scrollBy.mockRestore();
      }
    });

    it('펼칠 때는 토글이 화면 위에 있어도 스크롤하지 않는다', async () => {
      const user = userEvent.setup();
      const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const rect = mockGuideLayout({ toggleTop: -333, headerBottom: 60 });
      try {
        renderForm({ content: '## 환영합니다\n\n- OT 9/30\n- 회비 2만 원' });
        await user.click(await screen.findByRole('button', { name: '모두 보기' }));

        expect(screen.getByRole('button', { name: '접기' })).toBeInTheDocument();
        expect(scrollBy).not.toHaveBeenCalled();
      } finally {
        rect.mockRestore();
        scrollHeight.mockRestore();
        scrollBy.mockRestore();
      }
    });
  });

  describe('주관식 칸 Tab 진입', () => {
    /** 제출 버튼 앞 마지막 칸(주관식)으로 Shift+Tab — 열기 버튼(작성 현황 보기)에서 한 칸 뒤로 간다. */
    async function shiftTabIntoTextarea(user: ReturnType<typeof userEvent.setup>) {
      act(() => {
        screen.getByRole('button', { name: /작성 현황 보기/ }).focus();
      });
      await user.tab({ shift: true });
      const textarea = screen.getByRole('textbox', { name: /지원 동기/ });
      expect(textarea).toHaveFocus();
      return textarea;
    }

    it('1024px 미만에서 키보드로 들어오면 칸을 가장 가까운 자리로 들인다', async () => {
      stubDesktopMediaQuery({ desktop: false });
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const user = userEvent.setup();
        renderForm();
        const textarea = await shiftTabIntoTextarea(user);

        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        expect(scrollIntoView.mock.contexts[0]).toBe(textarea);
      } finally {
        restore();
        Reflect.deleteProperty(window, 'matchMedia');
      }
    });

    it('1024px 이상이면 키보드로 들어와도 스크롤하지 않는다', async () => {
      stubDesktopMediaQuery({ desktop: true });
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const user = userEvent.setup();
        renderForm();
        await shiftTabIntoTextarea(user);

        expect(scrollIntoView).not.toHaveBeenCalled();
      } finally {
        restore();
        Reflect.deleteProperty(window, 'matchMedia');
      }
    });

    it('matchMedia 가 없으면 키보드로 들어와도 스크롤하지 않는다', async () => {
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const user = userEvent.setup();
        renderForm();
        await shiftTabIntoTextarea(user);

        expect(scrollIntoView).not.toHaveBeenCalled();
      } finally {
        restore();
      }
    });

    it('1024px 미만이어도 눌러서(마우스·터치) 들어오면 스크롤하지 않는다', async () => {
      stubDesktopMediaQuery({ desktop: false });
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const user = userEvent.setup();
        renderForm();
        await user.click(screen.getByRole('textbox', { name: /지원 동기/ }));
        await user.keyboard('열정');

        expect(screen.getByRole('textbox', { name: /지원 동기/ })).toHaveFocus();
        expect(scrollIntoView).not.toHaveBeenCalled();
      } finally {
        restore();
        Reflect.deleteProperty(window, 'matchMedia');
      }
    });
  });

  describe('짧은 화면의 임시저장 실패 알림', () => {
    afterEach(() => {
      Reflect.deleteProperty(window, 'matchMedia');
    });

    /** 자동저장이 늘 500 으로 실패하게 하고 몇 번 보냈는지 센다. */
    function mockFailingDraftSave() {
      const draftSave = { count: 0 };
      server.use(
        http.put(`*/recruitments/${RECRUITMENT_ID}/draft`, () => {
          draftSave.count += 1;
          return HttpResponse.json({ ok: false, data: null, message: '일시적인 오류가 발생했습니다.' }, { status: 500 });
        }),
      );
      return draftSave;
    }

    it('상단 바가 흐름에 놓이는 화면이면 실패로 바뀔 때 토스트로 한 번만 알리고, 낭독 영역은 비워 두 번 읽히지 않게 한다', async () => {
      stubDesktopMediaQuery({ desktop: false, short: true });
      const draftSave = mockFailingDraftSave();
      const user = userEvent.setup();
      renderForm();

      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(AUTOSAVE_FAILED_TEXT);
      expect(screen.getByTestId('apply-autosave-announcer')).toBeEmptyDOMElement();
      expect(within(screen.getByRole('banner')).getByText(AUTOSAVE_FAILED_TEXT)).toBeInTheDocument();

      // 떠 있는 동안은 토스트가 같은 문구를 스스로 거른다 — 닫은 뒤 다시 실패할 때 새로 뜨지 않는지 본다.
      await user.click(screen.getByRole('button', { name: '알림 닫기' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      const failedCountAtClose = draftSave.count;
      await waitFor(() => expect(draftSave.count).toBe(failedCountAtClose + 2), { timeout: 7000 });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('apply-autosave-announcer')).toBeEmptyDOMElement();
    }, 15_000);

    it('토스트를 띄울 수 없으면(프로바이더 밖) 짧은 화면이어도 낭독 영역으로 알린다', async () => {
      stubDesktopMediaQuery({ desktop: false, short: true });
      mockFailingDraftSave();
      const user = userEvent.setup();
      renderForm({}, { withToastProvider: false });

      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await waitFor(
        () => expect(screen.getByTestId('apply-autosave-announcer')).toHaveTextContent(AUTOSAVE_FAILED_TEXT),
        { timeout: 4000 },
      );
    }, 10_000);

    it.each([
      ['높이가 400px 를 넘으면', { desktop: false, short: false }],
      ['폭이 1024px 이상이면', { desktop: true, short: true }],
    ])('%s 토스트 없이 낭독 영역으로만 알린다', async (_screenSize, mediaQueries) => {
      stubDesktopMediaQuery(mediaQueries);
      mockFailingDraftSave();
      const user = userEvent.setup();
      renderForm();

      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await waitFor(
        () => expect(screen.getByTestId('apply-autosave-announcer')).toHaveTextContent(AUTOSAVE_FAILED_TEXT),
        { timeout: 4000 },
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }, 10_000);
  });

  describe('제출 확인 창이 닫힐 때 포커스', () => {
    it('제출이 마감(409)으로 닫히면 비활성 제출 버튼 대신 마감 배너로 포커스가 간다', async () => {
      server.use(mockSubmitClosedHandler());
      const user = userEvent.setup();
      renderForm();
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await submitAndConfirm(user);

      const banner = await screen.findByRole('alert');
      expect(screen.getByRole('button', { name: '지원서 제출하기' })).toBeDisabled();
      await waitFor(() => expect(banner).toHaveFocus());
      expect(banner).toHaveAttribute('tabindex', '-1');
    });

    it('창이 열린 동안 자동저장이 410 을 받으면 취소해도 마감 배너로 포커스가 간다', async () => {
      const draftClosed = mockHeldDraftClosedHandler();
      server.use(draftClosed.handler);
      const user = userEvent.setup();
      renderForm();
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
      const dialog = await screen.findByRole('dialog');
      draftClosed.release();

      // 창이 열린 동안 배너는 창 바깥(aria-hidden) 이라 hidden 으로 찾는다.
      const banner = await screen.findByRole('alert', { hidden: true }, { timeout: 4000 });
      await user.click(within(dialog).getByRole('button', { name: '취소' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(banner).toHaveFocus());
    }, 10_000);

    it('마감이 아니면 취소했을 때 기존처럼 제출 버튼으로 돌아간다', async () => {
      const user = userEvent.setup();
      renderForm();
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      const submitButton = screen.getByRole('button', { name: '지원서 제출하기' });
      await user.click(submitButton);
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: '취소' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(submitButton).toHaveFocus());
    });
  });

  describe('임시저장 복원 안내 닫기', () => {
    it('모집 안내가 있으면 그 제목으로 포커스를 보내고, 임시 tabindex 는 포커스가 떠나면 걷는다', async () => {
      const user = userEvent.setup();
      renderForm({ content: '짧은 안내' }, { restoredDraft: true });
      const guideHeading = screen.getByRole('heading', { level: 2, name: '모집 안내' });
      expect(guideHeading).not.toHaveAttribute('tabindex');

      await user.click(screen.getByRole('button', { name: '임시저장 안내 닫기' }));

      expect(screen.queryByText('임시저장한 답변을 불러왔어요')).not.toBeInTheDocument();
      expect(guideHeading).toHaveFocus();
      expect(guideHeading).toHaveAttribute('tabindex', '-1');
      act(() => {
        guideHeading.blur();
      });
      expect(guideHeading).not.toHaveAttribute('tabindex');
    });

    it('모집 안내가 없으면 첫 문항 제목으로 포커스를 보내고, 임시 tabindex 는 포커스가 떠나면 걷는다', async () => {
      const user = userEvent.setup();
      renderForm({ questionItems: MIXED_QUESTION_ITEMS }, { restoredDraft: true });
      const firstLegend = document.getElementById(`q-${TEXT_QUESTION_ID}-legend`);
      expect(firstLegend).not.toHaveAttribute('tabindex');

      await user.click(screen.getByRole('button', { name: '임시저장 안내 닫기' }));

      expect(firstLegend).toHaveFocus();
      expect(firstLegend).toHaveAttribute('tabindex', '-1');
      act(() => {
        firstLegend?.blur();
      });
      expect(firstLegend).not.toHaveAttribute('tabindex');
    });

    it('첫 문항 제목에 머무는 사이 마감되면 포커스가 떠나도 제목의 tabindex=-1 을 남긴다', async () => {
      // 마감 뒤 문항 이동은 비활성 입력칸 대신 제목으로 포커스를 보낸다 — 그 -1 을 지우면 이동이 body 로 빠진다.
      const draftClosed = mockHeldDraftClosedHandler();
      server.use(draftClosed.handler);
      const user = userEvent.setup();
      renderForm({}, { restoredDraft: true });
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await user.click(screen.getByRole('button', { name: '임시저장 안내 닫기' }));
      const firstLegend = document.getElementById(`q-${TEXT_QUESTION_ID}-legend`);
      expect(firstLegend).toHaveFocus();
      draftClosed.release();

      await screen.findByRole('alert', {}, { timeout: 4000 });
      expect(screen.getByRole('textbox', { name: /지원 동기/ })).toBeDisabled();
      act(() => {
        firstLegend?.blur();
      });
      expect(firstLegend).toHaveAttribute('tabindex', '-1');
    }, 10_000);
  });

  // 확인 창 닫힘이 회수하는 history.back() 을 막고 popstate 를 테스트가 직접 보낸다. 막힌 회수가 backDismiss 모듈 상태를 남기므로 파일 맨 끝에 둔다.
  describe('마감으로 닫힌 확인 창 뒤 배너 다시 들이기', () => {
    /** 창이 열린 동안 자동저장 410 으로 마감시킨 뒤, 가짜 타이머로 바꿔 '취소'로 닫는다 — 닫힘 포커스(Radix setTimeout(0))까지 흘린다. */
    async function closeConfirmAfterAutosaveClosed() {
      const draftClosed = mockHeldDraftClosedHandler();
      server.use(draftClosed.handler);
      const user = userEvent.setup();
      renderForm();
      await user.type(screen.getByRole('textbox', { name: /지원 동기/ }), '열정');
      await user.click(screen.getByRole('button', { name: '지원서 제출하기' }));
      const dialog = await screen.findByRole('dialog');
      draftClosed.release();
      const banner = await screen.findByRole('alert', { hidden: true }, { timeout: 4000 });

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
      // 회수 history.back() 은 닫힘 커밋의 마이크로태스크라 브라우저에서는 닫힘 포커스(setTimeout(0))보다 먼저 돈다 — 같은 순서로 흘린다.
      await Promise.resolve();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(banner).toHaveFocus();
      return banner;
    }

    /** 마커 없는 페이지 엔트리로 돌아온 popstate 를 보낸다 — state 를 비워 backDismiss 가 죽은 엔트리 건너뛰기 back 을 잇지 않게 한다. */
    function dispatchPageEntryPopState() {
      const historyState = vi.spyOn(window.history, 'state', 'get').mockReturnValue(null);
      window.dispatchEvent(new PopStateEvent('popstate'));
      historyState.mockRestore();
    }

    it('회수 popstate 가 닫힘 포커스보다 먼저 오면 400ms 폴백을 기다리지 않고 다음 프레임에 배너를 다시 들인다', async () => {
      // 앞선 테스트가 남긴 자기 이동 수를 비운다 — jsdom 은 pushState 때 대기 중인 이동 태스크를 지워, 회수 back() 직후 다시 연 창이
      // 그 popstate 를 없앤다. 남아 있으면 기다릴 popstate 가 있는 것으로 본다.
      while (hasPendingSelfTraversal()) dispatchPageEntryPopState();
      // 브라우저는 회수 back() 의 popstate 를 닫힘 포커스보다 먼저 보낸다(실측: 보통 모션 약 135ms, 동작 줄이기 1ms 전) — back() 안에서 바로 보낸다.
      const historyBack = vi.spyOn(window.history, 'back').mockImplementation(dispatchPageEntryPopState);
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const banner = await closeConfirmAfterAutosaveClosed();
        expect(historyBack).toHaveBeenCalledTimes(1);

        act(() => {
          vi.advanceTimersByTime(16);
        });
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        expect(scrollIntoView.mock.contexts[0]).toBe(banner);
        act(() => {
          vi.advanceTimersByTime(1000);
        });
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
        historyBack.mockRestore();
        restore();
      }
    }, 10_000);

    it.each([
      ['휠', (banner: HTMLElement) => fireEvent.wheel(banner, { deltaY: 450 })],
      ['터치 이동', (banner: HTMLElement) => fireEvent.touchMove(banner)],
      ['키보드 스크롤 키', (banner: HTMLElement) => fireEvent.keyDown(banner, { key: 'PageDown' })],
      ['포인터 누름', (banner: HTMLElement) => fireEvent.pointerDown(banner)],
    ])('배너를 다시 들이기 전에 사용자가 직접 조작하면(%s) 다시 들이지 않는다', async (_inputName, userInput) => {
      const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const banner = await closeConfirmAfterAutosaveClosed();
        userInput(banner);

        act(() => {
          window.dispatchEvent(new PopStateEvent('popstate'));
          vi.advanceTimersByTime(1000);
        });
        expect(scrollIntoView).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
        historyBack.mockRestore();
        restore();
      }
    }, 10_000);

    it('회수 popstate 가 오면 다음 프레임에 배너를 가장 가까운 자리로 다시 들인다', async () => {
      const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const banner = await closeConfirmAfterAutosaveClosed();
        expect(scrollIntoView).not.toHaveBeenCalled();

        act(() => {
          window.dispatchEvent(new PopStateEvent('popstate'));
        });
        expect(scrollIntoView).not.toHaveBeenCalled();
        act(() => {
          vi.advanceTimersByTime(16);
        });
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        expect(scrollIntoView.mock.contexts[0]).toBe(banner);
        // popstate 로 들였으면 폴백은 걷혀 다시 부르지 않는다.
        act(() => {
          vi.advanceTimersByTime(1000);
        });
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
        historyBack.mockRestore();
        restore();
      }
    }, 10_000);

    it('회수 popstate 가 오지 않으면 400ms 폴백 뒤 다음 프레임에 배너를 다시 들인다', async () => {
      const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      const { scrollIntoView, restore } = stubScrollIntoView();
      try {
        const banner = await closeConfirmAfterAutosaveClosed();

        act(() => {
          vi.advanceTimersByTime(398);
        });
        expect(scrollIntoView).not.toHaveBeenCalled();
        act(() => {
          vi.advanceTimersByTime(50);
        });
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
        expect(scrollIntoView.mock.contexts[0]).toBe(banner);
      } finally {
        vi.useRealTimers();
        historyBack.mockRestore();
        restore();
      }
    }, 10_000);
  });
});
