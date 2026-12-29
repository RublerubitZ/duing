import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';

import type { ApplicationStatus, RecruitmentStatus } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ApplicantDetailPage } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/applicants/[applicationId]/_components/ApplicantDetailPage';

const { navigation, search } = vi.hoisted(() => ({
  navigation: { push: vi.fn() },
  search: { term: '' },
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('status=SUBMITTED&college=IT_ENGINEERING'),
  usePathname: () => '/manage/clubs/1/recruitments/10/applicants/100',
  useRouter: () => ({ push: navigation.push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/applicants/_lib/applicantSearch', () => ({
  useApplicantSearch: () => [search.term, vi.fn()],
}));

/** 지원자 상세의 모바일(768px 미만) 모양 — 이름 제목·아래 고정 바·상태 변경 시트. 전이 규칙과 데스크탑 버튼은 status-action-bar.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

let status: ApplicationStatus = 'SUBMITTED';
let useInterview = true;
let recruitmentStatus: RecruitmentStatus = 'OPEN';
let neighbors: { prevApplicationId: number | null; nextApplicationId: number | null };
let statusRequests: unknown[] = [];
let neighborSearches: string[] = [];
let shouldFail = false;
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/recruitments/10', () => json({ id: 10, clubId: 1, title: '신입 모집', status: recruitmentStatus, useInterview })),
  http.get('*/leader/applications/100', () =>
    json({
      applicationId: 100, recruitmentId: 10, recruitmentTitle: '신입 모집', clubId: 1, clubName: '두잉',
      applicant: {
        userId: 5, name: '정하늘', studentId: '20269105', college: 'IT_ENGINEERING',
        major: '컴퓨터정보공학부', grade: 'FRESHMAN', phoneMasked: '010-****-0005',
      },
      answers: [{ question: '지원 동기', answer: '꾸준히 하고 싶어요' }],
      status, interview: null, submittedAt: '2026-12-20T10:00:00', myEvaluation: null, otherEvaluations: [],
      statusHistory: [], interviewAvailabilities: [], assignedSlot: null, interviewRound: null,
    }),
  ),
  http.get('*/leader/recruitments/10/applications/100/neighbors', ({ request }) => {
    neighborSearches.push(new URL(request.url).search);
    return json(neighbors);
  }),
  http.patch('*/leader/applications/100/status', async ({ request }) => {
    const payload: unknown = await request.json();
    statusRequests.push(payload);
    await delay(30);
    if (shouldFail) return HttpResponse.json({ ok: false, message: '이미 처리된 지원입니다', data: null }, { status: 409 });
    if (JSON.stringify(payload).includes('ACCEPTED')) status = 'ACCEPTED';
    if (JSON.stringify(payload).includes('ON_HOLD')) status = 'ON_HOLD';
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  status = 'SUBMITTED';
  useInterview = true;
  recruitmentStatus = 'OPEN';
  neighbors = { prevApplicationId: null, nextApplicationId: 101 };
  statusRequests = [];
  neighborSearches = [];
  shouldFail = false;
  isDesktop = false;
  search.term = '';
  navigation.push.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  widthListeners.clear();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

let queryClient: QueryClient;
async function renderDetail() {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <ApplicantDetailPage clubId={1} recruitmentId={10} applicationId={100} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: '정하늘' });
  // 모집 정보가 와야 면접 유무와 마감이 정해진다.
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

const bar = () => screen.getByRole('region', { name: '지원자 이동과 상태 변경' });
const statusButton = () => within(bar()).getByRole('button', { name: '상태 변경' });
async function openSheet() {
  fireEvent.click(statusButton());
  const sheet = await screen.findByRole('dialog', { name: '정하늘 상태 변경' });
  passDoubleTapWindow();
  return sheet;
}
const itemLabels = (sheet: HTMLElement) =>
  within(sheet).getAllByRole('listitem').map((item) => item.textContent?.split(' ')[0]);

describe('지원자 상세 — 모바일', () => {
  it('탐색 카드 없이 이름이 제목이고, 상태 배지는 한 번만 보인다', async () => {
    await renderDetail();
    // 토스트가 이 표시를 보고 바 위로 비켜 뜬다.
    expect(bar()).toHaveAttribute('data-bottom-bar');

    expect(screen.queryByRole('navigation', { name: '지원자 탐색' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '지원자 정보' })).not.toBeInTheDocument();
    expect(screen.getAllByText('정하늘')).toHaveLength(1);
    expect(within(screen.getByRole('heading', { name: '정하늘' }).closest('section')!).getByText('지원 완료')).toHaveClass('pill');
    expect(screen.queryByRole('region', { name: '상태 변경 액션' })).not.toBeInTheDocument();
  });

  it('다음은 조건을 유지해 이동하고 검색어는 주소에 싣지 않는다 — 첫 지원자면 이전은 눌리지 않는다', async () => {
    search.term = '정하늘';
    await renderDetail();
    const next = within(bar()).getByRole('button', { name: '다음 지원자' });
    expect(next).toBeEnabled();

    expect(within(bar()).getByRole('button', { name: '이전 지원자' })).toBeDisabled();
    expect(decodeURIComponent(neighborSearches[0] ?? '')).toContain('q=정하늘');
    fireEvent.click(next);
    expect(navigation.push).toHaveBeenCalledWith(
      '/manage/clubs/1/recruitments/10/applicants/101?status=SUBMITTED&college=IT_ENGINEERING',
    );
  });

  it('이미 결과가 정해진 지원자는 이전·다음만 남고, 앞뒤가 없으면 둘 다 꺼진 채 남는다', async () => {
    status = 'REJECTED';
    neighbors = { prevApplicationId: null, nextApplicationId: null };
    await renderDetail();

    const buttons = within(bar()).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['이전', '다음']);
    buttons.forEach((button) => expect(button).toBeDisabled());
    // 처음부터 없던 버튼이라 초점을 가져가지 않는다.
    expect(document.body).toHaveFocus();
  });

  it('저장하지 않은 평가가 있으면 다음으로 넘기기 전에 묻는다', async () => {
    await renderDetail();
    fireEvent.change(screen.getByLabelText(/메모/), { target: { value: '좋은 지원자' } });

    fireEvent.click(within(bar()).getByRole('button', { name: '다음 지원자' }));

    expect(navigation.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it.each<[ApplicationStatus, boolean, RecruitmentStatus, string[]]>([
    ['SUBMITTED', true, 'OPEN', ['면접', '보류', '불합격']],
    ['SUBMITTED', false, 'OPEN', ['합격', '보류', '불합격']],
    ['ON_HOLD', true, 'OPEN', ['면접', '불합격']],
    ['INTERVIEW_PENDING', true, 'OPEN', ['합격', '불합격']],
    ['SUBMITTED', true, 'CLOSED', ['합격', '불합격']],
  ])('시트 항목은 전이 규칙과 같다 — %s · 면접 %s · %s', async (current, interview, recruitment, expected) => {
    status = current;
    useInterview = interview;
    recruitmentStatus = recruitment;
    await renderDetail();
    const sheet = await openSheet();

    expect(itemLabels(sheet)).toEqual(expected);
    expect(sheet).toHaveAccessibleDescription(
      recruitment === 'CLOSED' ? /마감된 모집이라 최종 결과만/ : '바꿀 상태를 고르세요.',
    );
  });

  it('보류는 시트를 닫고 바로 바꾼다 — 보내는 동안 다시 열거나 다음으로 넘기지 못하고 초점은 버튼으로 돌아온다', async () => {
    await renderDetail();
    statusButton().focus();
    const sheet = await openSheet();

    fireEvent.click(within(sheet).getByRole('button', { name: /^보류/ }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(statusButton()).toHaveAttribute('aria-disabled', 'true'));
    passDoubleTapWindow();
    fireEvent.click(statusButton());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(within(bar()).getByRole('button', { name: '다음 지원자' }));
    expect(navigation.push).not.toHaveBeenCalled();
    expect(await screen.findByText('상태를 변경했습니다.')).toBeInTheDocument();
    expect(statusRequests).toEqual([{ status: 'ON_HOLD' }]);
    expect(statusButton()).toHaveFocus();
  });

  it('면접 대상도 시트를 둔 채 확인을 거쳐야 요청이 나가고, 끝나면 초점이 버튼으로 돌아온다', async () => {
    await renderDetail();
    statusButton().focus();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^면접 대상/ }));
    const confirmButton = await screen.findByRole('button', { name: '면접 대상 선정' });
    expect(sheet).toBeInTheDocument();
    // 막 열린 창을 두 번 두드린 것으로 보고 삼킨다 — 클릭 직후 단정은 늘 통과하므로 요청이 닿을 틈을 준다.
    fireEvent.click(confirmButton);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(statusRequests).toEqual([]);

    passDoubleTapWindow();
    fireEvent.click(confirmButton);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(statusRequests).toEqual([{ status: 'INTERVIEW_PENDING' }]);
    await waitFor(() => expect(statusButton()).toHaveFocus());
  });

  it('합격은 확인을 거친다 — 취소하면 시트로 돌아오고, 확정하면 둘 다 닫히고 바가 초점을 받는다', async () => {
    status = 'INTERVIEW_PENDING';
    await renderDetail();
    statusButton().focus();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^합격/ }));
    passDoubleTapWindow();
    fireEvent.click(await screen.findByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog', { name: /합격 처리/ })).not.toBeInTheDocument();
    expect(statusRequests).toEqual([]);

    passDoubleTapWindow();
    fireEvent.click(within(screen.getByRole('dialog', { name: '정하늘 상태 변경' })).getByRole('button', { name: /^합격/ }));
    passDoubleTapWindow();
    fireEvent.click(await screen.findByRole('button', { name: '합격 처리' }));
    // 보내는 동안에는 뒤에 남은 시트도 닫히거나 눌리지 않는다.
    await waitFor(() => expect(within(sheet).getByRole('button', { name: /^불합격/, hidden: true })).toBeDisabled());
    expect(within(sheet).getByRole('button', { name: '창 닫기', hidden: true })).toBeDisabled();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(within(bar()).queryByRole('button', { name: '상태 변경' })).not.toBeInTheDocument());
    expect(statusRequests).toEqual([{ status: 'ACCEPTED' }]);
    expect(within(bar()).getByRole('button', { name: '다음 지원자' })).toHaveTextContent('다음');
    expect(screen.getByText('더 이상 변경 가능한 상태가 없습니다.')).toBeInTheDocument();
    expect(bar()).toHaveFocus();
  });

  it('실패하면 까닭을 알리고 둘 다 닫힌다', async () => {
    shouldFail = true;
    status = 'INTERVIEW_PENDING';
    await renderDetail();
    const sheet = await openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^불합격/ }));
    passDoubleTapWindow();
    fireEvent.click(await screen.findByRole('button', { name: '불합격 처리' }));

    expect(await screen.findByText('이미 처리된 지원입니다')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(statusButton()).toBeInTheDocument();
  });

  it('시트를 연 사이 다른 운영진이 결과를 정하면 시트가 닫히고 바가 초점을 받는다', async () => {
    await renderDetail();
    await openSheet();

    status = 'REJECTED';
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(bar()).queryByRole('button', { name: '상태 변경' })).not.toBeInTheDocument();
    await waitFor(() => expect(bar()).toHaveFocus());
  });

  it('막 열린 시트와 확인 창은 두 번째 두드림을 흘려보낸다', async () => {
    await renderDetail();
    fireEvent.click(statusButton());
    const sheet = await screen.findByRole('dialog', { name: '정하늘 상태 변경' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^보류/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^불합격/ }));
    expect(statusRequests).toEqual([]);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    passDoubleTapWindow();
    fireEvent.click(within(sheet).getByRole('button', { name: /^불합격/ }));
    const confirm = await screen.findByRole('button', { name: '불합격 처리' });
    fireEvent.click(confirm);
    // 요청은 조금 뒤에 나간다 — 바로 보면 막지 않아도 비어 있다.
    await act(() => delay(50));
    expect(statusRequests).toEqual([]);

    passDoubleTapWindow();
    fireEvent.click(confirm);
    await waitFor(() => expect(statusRequests).toEqual([{ status: 'REJECTED' }]));
  });

  it('시트를 연 채 화면을 돌려도 시트가 남고, 바는 데스크탑 모양으로 바뀐다', async () => {
    await renderDetail();
    await openSheet();

    isDesktop = true;
    act(() => widthListeners.forEach((listener) => listener()));

    expect(screen.getByRole('dialog', { name: '정하늘 상태 변경' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '지원자 이동과 상태 변경', hidden: true })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '상태 변경 액션', hidden: true })).toBeInTheDocument();
  });
});
