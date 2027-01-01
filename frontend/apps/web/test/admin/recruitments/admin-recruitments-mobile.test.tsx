import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminApplicantList, AdminRecruitmentDetail, AdminRecruitmentListItem } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { AdminRecruitmentDetailPage } from '@/app/admin/recruitments/_pages/AdminRecruitmentDetailPage';
import { AdminRecruitmentsPage } from '@/app/admin/recruitments/_pages/AdminRecruitmentsPage';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/admin/recruitments',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 모집 관리의 모바일(768px 미만) 모양 — 카드 목록·선택칸·지원자 줄·막 열린 창. 데스크탑 표는 admin-recruitments-list.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeListItem = (overrides: Partial<AdminRecruitmentListItem> = {}): AdminRecruitmentListItem => ({
  recruitmentId: 71, clubId: 11, clubName: '새벽별', title: '겨울 신입 부원 모집', applicationMode: 'SELF',
  status: 'OPEN', displayStatus: 'CLOSED', closedAt: null, applicantCount: 12, startDate: '2026-12-01',
  endDate: '2026-12-19', updatedAt: '2026-12-15T02:00:00Z', pendingApplicationCount: 5,
  oldestPendingSubmittedAt: '2026-12-19T03:00:00Z', operatorsLastActiveAt: '2026-12-25T03:00:00Z',
  autoClose: { closesOn: '2026-12-27', gracePeriodOver: true, undecidedApplicationCount: 5, inProgressRoundCount: 0 },
  ...overrides,
});
const DETAIL: AdminRecruitmentDetail = {
  recruitmentId: 71, clubId: 11, clubName: '새벽별', title: '겨울 신입 부원 모집', applicationMode: 'SELF',
  status: 'OPEN', displayStatus: 'CLOSED', closedAt: null, applicantCount: 1, startDate: '2026-12-01',
  endDate: '2026-12-19', updatedAt: '2026-12-15T02:00:00Z', externalFormUrl: null, joinLink: null,
};
const APPLICANTS: AdminApplicantList = {
  total: 1,
  statusCounts: { SUBMITTED: 1 },
  applicants: [
    {
      applicationId: 501, userName: '이준호', studentId: '20269102', college: 'IT_ENGINEERING', major: '전자공학부',
      status: 'SUBMITTED', submittedAt: '2026-12-12T03:10:00Z',
    },
  ],
};
const APPLICATION = {
  applicationId: 501, recruitmentId: 71, recruitmentTitle: '겨울 신입 부원 모집', clubId: 11, clubName: '새벽별',
  applicant: { name: '이준호', studentId: '20269102', college: 'IT_ENGINEERING', major: '전자공학부' },
  status: 'SUBMITTED', submittedAt: '2026-12-12T03:10:00Z', statusHistory: [],
  answers: [{ question: '지원 동기를 적어 주세요.', answer: '별을 좋아합니다.' }],
};

let recruitments: AdminRecruitmentListItem[] = [];
let listRequests: string[] = [];
let closeRequests: unknown[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/admin/recruitments', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return json(recruitments);
  }),
  http.get('*/admin/recruitments/71', () => json(DETAIL)),
  http.get('*/admin/recruitments/71/applications', () => json(APPLICANTS)),
  http.get('*/admin/applications/501', () => json(APPLICATION)),
  http.patch('*/admin/recruitments/71/close', async ({ request }) => {
    closeRequests.push(await request.json());
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  recruitments = [makeListItem()];
  listRequests = [];
  closeRequests = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  // 내려간 창이 남긴 '누름 삼키기' 는 때가 지난 뒤 첫 누름에서 떨어진다 — 시계를 되감는 다음 테스트로 넘기지 않는다.
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderPage = (page: ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{page}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const pressOutside = async () => {
  // Radix 는 열린 다음 틱부터 바깥 누름을 듣는다 — 기다리지 않으면 막지 않아도 통과한다.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  fireEvent.pointerDown(document.body);
};
const lastRequest = () => new URLSearchParams(listRequests.at(-1));

describe('모집 목록 — 모바일', () => {
  it('표 대신 카드 하나가 상세 링크이고 표에 있던 값을 모두 보여 준다', async () => {
    renderPage(<AdminRecruitmentsPage />);

    const card = await screen.findByRole('link');
    expect(card).toHaveAttribute('href', '/admin/recruitments/71');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const text = card.textContent;
    [
      '겨울 신입 부원 모집', '기간 종료', '새벽별 · 자체 지원', '운영 개입 필요', '결과 없는 지원 5건', '지원자 12명',
      '미처리 5건 · 9일째', '기간 2026-12-01 ~ 2026-12-19', '운영진 접속 3일 전', '마지막 수정 2026.12.15 11:00',
    ].forEach((value) => expect(text).toContain(value));
  });

  it('외부 폼은 지원자와 미처리를 0 이 아니라 — 로, 자동 마감될 모집은 날짜와 함께 적는다', async () => {
    recruitments = [
      makeListItem({
        recruitmentId: 72, applicationMode: 'EXTERNAL', applicantCount: null, pendingApplicationCount: null,
        oldestPendingSubmittedAt: null,
        autoClose: { closesOn: '2026-12-30', gracePeriodOver: false, undecidedApplicationCount: 0, inProgressRoundCount: 0 },
      }),
    ];
    renderPage(<AdminRecruitmentsPage />);

    const card = await screen.findByRole('link');
    ['새벽별 · 외부 폼', '지원자 —', '미처리 —', '자동 마감 예정 · 12월 30일 새벽'].forEach((value) =>
      expect(card.textContent).toContain(value),
    );
  });

  it('상태는 알약, 방식과 정렬은 선택칸으로 골라 요청에 싣고, 화면을 돌려도 고른 값이 남는다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentsPage />);
    await screen.findByRole('link');

    await user.click(screen.getByRole('button', { name: '마감 전' }));
    await user.selectOptions(screen.getByRole('combobox', { name: '지원 방식 필터' }), '외부 폼');
    await user.selectOptions(screen.getByRole('combobox', { name: '정렬' }), 'DEADLINE');
    await waitFor(() => expect(lastRequest().get('sort')).toBe('DEADLINE'));
    expect(lastRequest().get('mode')).toBe('EXTERNAL');
    expect(lastRequest().get('status')).toBe('OPEN');

    resizeTo(true);
    expect(screen.getByRole('button', { name: '외부 폼' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: '정렬' })).toHaveValue('DEADLINE');
    resizeTo(false);
    const modeSelect = screen.getByRole('combobox', { name: '지원 방식 필터' });
    expect(modeSelect).toHaveValue('EXTERNAL');

    await user.selectOptions(modeSelect, '전체 방식');
    await waitFor(() => expect(lastRequest().has('mode')).toBe(false));
  });

  it('미처리가 무엇인지는 목록 아래에 한 번만 적는다', async () => {
    renderPage(<AdminRecruitmentsPage />);
    const card = await screen.findByRole('link');

    const definition = screen.getByText(/^미처리는 아직/);
    expect(card.compareDocumentPosition(definition) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('조건에 맞는 모집이 없으면 안내만 보인다', async () => {
    recruitments = [];
    renderPage(<AdminRecruitmentsPage />);

    expect(await screen.findByText('조회 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText(/^미처리는 아직/)).not.toBeInTheDocument();
  });
});

describe('모집 상세 — 모바일', () => {
  it('지원자는 줄 전체가 버튼이고, 누르면 지원서가 열린다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);

    const row = await screen.findByRole('button', { name: /이준호/ });
    ['지원 완료', '20269102 · IT·공과대학 · 전자공학부', '지원일 2026.12.12 12:10'].forEach((value) =>
      expect(row.textContent).toContain(value),
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    await user.click(row);
    expect(await screen.findByText('지원 동기를 적어 주세요.')).toBeInTheDocument();
  });

  it('막 열린 지원서는 닫기도 바깥도 눌리지 않고, 닫은 직후의 누름도 아래 화면에 닿지 않는다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);
    await user.click(await screen.findByRole('button', { name: /이준호/ }));
    const sheet = await screen.findByRole('dialog');

    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await pressOutside();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /이준호/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.click(screen.getByRole('button', { name: /이준호/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('막 열린 지원서도 Esc 로는 닫히고, 화면을 돌려도 열린 채다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);
    await user.click(await screen.findByRole('button', { name: /이준호/ }));
    await screen.findByText('지원 동기를 적어 주세요.');

    resizeTo(true);
    resizeTo(false);
    expect(screen.getByText('지원 동기를 적어 주세요.')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('삼킨 누름은 문서에서 듣는 이동 감지에도 닿지 않는다', async () => {
    const heard = vi.fn();
    document.addEventListener('click', heard, true);
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);
    await user.click(await screen.findByRole('button', { name: /이준호/ }));
    const sheet = await screen.findByRole('dialog');
    heard.mockClear();

    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    document.removeEventListener('click', heard, true);
    expect(heard).not.toHaveBeenCalled();
  });

  it('강제 마감은 막 열렸을 때 두 번 눌러도 나가지 않고, 그 뒤 사유와 함께 한 번 나간다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);
    await user.click(await screen.findByRole('button', { name: '강제 마감' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: '강제 마감' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await pressOutside();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // 나갔다면 보내는 중이라 꺼져 있다 — 요청이 도착하는 때와 무관하게 가른다.
    expect(within(dialog).getByRole('button', { name: '강제 마감' })).toBeEnabled();
    expect(closeRequests).toHaveLength(0);

    passDoubleTapWindow();
    await user.type(within(dialog).getByRole('textbox', { name: /마감 사유/ }), '방치된 모집');
    resizeTo(true);
    resizeTo(false);
    expect(within(dialog).getByRole('textbox', { name: /마감 사유/ })).toHaveValue('방치된 모집');

    fireEvent.click(within(dialog).getByRole('button', { name: '강제 마감' }));
    await waitFor(() => expect(closeRequests).toEqual([{ reason: '방치된 모집' }]));
  });

  it('데스크탑 폭에서는 막 열리거나 닫힌 직후에도 바로 눌린다', async () => {
    isDesktop = true;
    const user = userEvent.setup();
    renderPage(<AdminRecruitmentDetailPage recruitmentId={71} />);
    expect(await screen.findByRole('table')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '강제 마감' }));

    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: '강제 마감' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '강제 마감' }));
    await waitFor(() => expect(closeRequests).toHaveLength(1));
  });
});
