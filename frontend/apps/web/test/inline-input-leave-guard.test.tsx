import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type {
  AdminClubJoinCode,
  AdminFederationInquiryDetail,
  AdminProfileCheck,
  AdminUserSearchResult,
} from '@duing/types';

import { AdminAssignLeaderCard } from '@/app/admin/clubs/[clubId]/_components/AdminAssignLeaderCard';
import { AdminClubJoinCodesTable } from '@/app/admin/clubs/[clubId]/join-codes/_components/AdminClubJoinCodesTable';
import { FeeAuditCommentPanel } from '@/app/admin/fees/_components/FeeAuditCommentPanel';
import { AdminInquiryDetailPage } from '@/app/admin/inquiries/[inquiryId]/_pages/AdminInquiryDetailPage';
import { AdminProfileCheckPage } from '@/app/admin/profile-check/_pages/AdminProfileCheckPage';
import { InquiryDetailPage } from '@/app/me/inquiries/[inquiryId]/_pages/InquiryDetailPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/HomeNav', () => ({ HomeNav: () => null }));

/** 창이 아니라 화면 안에 있는 입력칸 — 적은 내용이 있으면 떠나기 전에 묻는다(#1952 2번). */
const LEAVE_TITLE = '저장하지 않은 변경이 있어요';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (payload: unknown) => HttpResponse.json({ ok: true, message: null, data: payload });
const fail = (status: number) => () => HttpResponse.json({ ok: false, message: '실패', data: null }, { status });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const ANSWER = { content: '기존 답변', answeredAt: '2026-12-27T06:00:00Z', updatedAt: '2026-12-27T06:00:00Z' };
const LEADER: AdminUserSearchResult = {
  id: 5, studentId: '20261234', name: '김회장', role: 'STUDENT', grade: 'FRESHMAN', college: 'IT_ENGINEERING', major: '컴퓨터공학과',
};
const JOIN_CODE: AdminClubJoinCode = {
  joinCodeId: 42, linkType: 'CLUB_INVITE', code: 'ABC123', recruitmentId: null, recruitmentTitle: null, generation: null,
  maxUses: 30, usedCount: 4, totalRequestCount: 5, pendingCount: 1, autoApprove: true, joinWindowDays: 0,
  joinExpiresAt: '2027-09-10T03:00:00Z', inviteExpiresAt: '2027-09-10T03:00:00Z', status: 'ACTIVE',
  createdAt: '2026-09-08T03:00:00Z', createdById: 7, createdByName: '운영진', revokedAt: null, revokedById: null, revokedByName: null,
};
const makeInquiry = (overrides: Partial<AdminFederationInquiryDetail> = {}): AdminFederationInquiryDetail => ({
  id: 7, title: '대관 문의', content: '기존 문의', status: 'RECEIVED', version: 3, authorName: '이준호', authorStudentId: '20269102',
  createdAt: '2026-12-27T05:20:00Z', answeredAt: null, closedReason: null, answer: null, attachments: [], ...overrides,
});
const makeProfileCheck = (): AdminProfileCheck => ({
  enabled: true, semesterYear: 2027, semesterTerm: 1, currentSemesterYear: 2027, currentSemesterTerm: 1,
  title: '제목', message: '기존 문구', targetCount: 10, confirmedCount: 3, unconfirmedCount: 7,
});

let inquiry = makeInquiry();
let profileCheck = makeProfileCheck();
/** 저장은 끝났는데 그 뒤의 재조회가 아직 오지 않은 순간을 붙잡아 둔다. */
let holdsInquiryRefetch = false;
let isDesktop = true;
const widthListeners = new Set<() => void>();

const getInquiry = async () => {
  if (holdsInquiryRefetch) await delay('infinite');
  return json(inquiry);
};
const saveInquiry = (toChanges: (body: Record<string, unknown>) => Partial<AdminFederationInquiryDetail>) =>
  async ({ request }: { request: Request }) => {
    const body: unknown = await request.json();
    if (isRecord(body)) inquiry = { ...inquiry, ...toChanges(body) };
    return json(ANSWER);
  };
const answerOf = (body: Record<string, unknown>) => ({ ...ANSWER, content: String(body.content) });

const server = setupServer(
  http.get('*/admin/federation/inquiries/7', getInquiry),
  http.post('*/admin/federation/inquiries/7/answer', saveInquiry((body) => ({ status: 'ANSWERED', answer: answerOf(body) }))),
  http.patch('*/admin/federation/inquiries/7/answer', saveInquiry((body) => ({ answer: answerOf(body) }))),
  http.patch('*/admin/federation/inquiries/7/status', saveInquiry((body) => ({ status: body.status === 'CLOSED' ? 'CLOSED' : 'RECEIVED' }))),
  http.get('*/api/v1/federation/inquiries/7', getInquiry),
  http.patch('*/api/v1/federation/inquiries/7', saveInquiry((body) => ({ title: String(body.title), content: String(body.content) }))),
  http.get('*/admin/fees/7/audit-comments', () => json([])),
  http.post('*/admin/fees/7/audit-comments', () => json(99)),
  http.get('*/admin/users', () => json({ content: [LEADER], page: 0, size: 8, totalElements: 1, totalPages: 1, hasNext: false })),
  http.post('*/admin/clubs/1/leader', () => json(null)),
  http.get('*/admin/clubs/1/join-codes', () => json([JOIN_CODE])),
  http.patch('*/admin/clubs/1/join-codes/42/revoke', () => new HttpResponse(null, { status: 204 })),
  http.get('*/admin/profile-check', () => json(profileCheck)),
  http.put('*/admin/profile-check', async ({ request }) => {
    const body: unknown = await request.json();
    if (isRecord(body)) profileCheck = { ...profileCheck, message: String(body.message) };
    return new HttpResponse(null, { status: 204 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  inquiry = makeInquiry();
  profileCheck = makeProfileCheck();
  holdsInquiryRefetch = false;
  isDesktop = true;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

/** 다른 메뉴 링크에 닿은 클릭 — 가드가 막으면 불리지 않는다. */
const onMenuClick = vi.fn((event: React.MouseEvent) => event.preventDefault());

function renderScreen(page: ReactElement) {
  onMenuClick.mockClear();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <a href="/other" onClick={onMenuClick}>다른 메뉴</a>
          {page}
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

function isUnloadBlocked(): boolean {
  const unloadEvent = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unloadEvent);
  return unloadEvent.defaultPrevented;
}

// 폐기 사유는 확인 창 안이라 창 밖 링크가 aria-hidden·pointer-events: none 이다 — 이름 대신 글자로 찾아 바로 누른다.
const clickOtherMenu = () => fireEvent.click(screen.getByText('다른 메뉴'));
const leaveDialog = () => screen.queryByRole('dialog', { name: LEAVE_TITLE });
const clickButton = async (user: UserEvent, name: string | RegExp) =>
  user.click(await screen.findByRole('button', { name }));

type Scenario = {
  name: string;
  prepare?: () => void;
  page: ReactElement;
  /** 입력칸을 여는 조작(수정 버튼·폐기 버튼). */
  open?: (user: UserEvent) => Promise<void>;
  findInput: () => Promise<HTMLElement>;
  save: (user: UserEvent) => Promise<void>;
  saveRequest: { method: 'post' | 'patch' | 'put'; url: string };
};

const scenarios: Scenario[] = [
  {
    name: '총동연 문의 답변 작성',
    prepare: () => {
      inquiry = makeInquiry({ status: 'IN_PROGRESS' });
    },
    page: <AdminInquiryDetailPage inquiryId={7} />,
    findInput: () => screen.findByLabelText('답변 내용'),
    save: (user) => clickButton(user, '답변 등록'),
    saveRequest: { method: 'post', url: '*/admin/federation/inquiries/7/answer' },
  },
  {
    name: '총동연 문의 답변 수정',
    prepare: () => {
      inquiry = makeInquiry({ status: 'ANSWERED', answer: ANSWER });
    },
    page: <AdminInquiryDetailPage inquiryId={7} />,
    open: (user) => clickButton(user, '답변 수정'),
    findInput: () => screen.findByLabelText('답변 내용'),
    save: (user) => clickButton(user, '저장'),
    saveRequest: { method: 'patch', url: '*/admin/federation/inquiries/7/answer' },
  },
  {
    name: '회비 감사 의견',
    page: <FeeAuditCommentPanel clubId={7} />,
    findInput: () => screen.findByLabelText('감사 의견 작성'),
    save: (user) => clickButton(user, '등록'),
    saveRequest: { method: 'post', url: '*/admin/fees/7/audit-comments' },
  },
  {
    name: '회장 지정 사유',
    page: <AdminAssignLeaderCard clubId={1} currentLeaderName="홍길동" />,
    findInput: () => screen.findByPlaceholderText(/^강제 교체 사유/),
    save: async (user) => {
      await user.type(screen.getByRole('combobox'), '김회장');
      await user.click(await screen.findByRole('option'));
      await clickButton(user, '강제 교체');
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '강제 교체' }));
    },
    saveRequest: { method: 'post', url: '*/admin/clubs/1/leader' },
  },
  {
    name: '가입 링크 폐기 사유',
    page: <AdminClubJoinCodesTable clubId={1} />,
    open: (user) => clickButton(user, /링크 강제 폐기$/),
    findInput: () => screen.findByLabelText(/^폐기 사유/),
    save: (user) => clickButton(user, '강제 폐기'),
    saveRequest: { method: 'patch', url: '*/admin/clubs/1/join-codes/42/revoke' },
  },
  {
    name: '정보 확인 설정',
    page: <AdminProfileCheckPage />,
    findInput: () => screen.findByLabelText('안내 문구'),
    save: (user) => clickButton(user, '변경사항 저장'),
    saveRequest: { method: 'put', url: '*/admin/profile-check' },
  },
  {
    name: '내 문의 수정',
    page: <InquiryDetailPage inquiryId={7} />,
    open: (user) => clickButton(user, '수정'),
    findInput: () => screen.findByLabelText('내용'),
    save: (user) => clickButton(user, '저장'),
    saveRequest: { method: 'patch', url: '*/api/v1/federation/inquiries/7' },
  },
];

async function openInput({ prepare, page, open, findInput }: Scenario) {
  const user = userEvent.setup();
  prepare?.();
  const queryClient = renderScreen(page);
  await open?.(user);
  const input = await findInput();
  return { user, queryClient, input };
}

describe.each(scenarios)('$name', (scenario) => {
  it('적지 않았으면 다른 메뉴로 바로 간다', async () => {
    await openInput(scenario);
    expect(isUnloadBlocked()).toBe(false);
    clickOtherMenu();
    expect(onMenuClick).toHaveBeenCalledOnce();
    expect(leaveDialog()).not.toBeInTheDocument();
  });

  it('적은 뒤 다른 메뉴를 누르면 묻고, 머무르면 글이 남는다 — 되돌리면 묻지 않는다', async () => {
    const { user, input } = await openInput(scenario);
    if (!(input instanceof HTMLTextAreaElement)) throw new Error('입력칸을 찾지 못했습니다.');
    const initialText = input.value;
    await user.type(input, ' 새로 적은 글');
    expect(isUnloadBlocked()).toBe(true);

    clickOtherMenu();
    expect(onMenuClick).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('dialog', { name: LEAVE_TITLE })).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(leaveDialog()).not.toBeInTheDocument());
    expect(await scenario.findInput()).toHaveValue(`${initialText} 새로 적은 글`);

    fireEvent.change(input, { target: { value: initialText } });
    expect(isUnloadBlocked()).toBe(false);
  });

  it('저장에 성공하면 묻지 않는다', async () => {
    const { user, input } = await openInput(scenario);
    await user.type(input, ' 새로 적은 글');
    expect(isUnloadBlocked()).toBe(true);
    await scenario.save(user);
    await waitFor(() => expect(isUnloadBlocked()).toBe(false));
    clickOtherMenu();
    expect(onMenuClick).toHaveBeenCalledOnce();
    expect(leaveDialog()).not.toBeInTheDocument();
  });

  it('저장에 실패하면 계속 묻는다', async () => {
    const { user, input } = await openInput(scenario);
    const onSave = vi.fn(fail(500));
    server.use(http[scenario.saveRequest.method](scenario.saveRequest.url, onSave));
    await user.type(input, ' 새로 적은 글');
    await scenario.save(user);
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(await screen.findByText(/^(실패|저장하지 못했어요.*)$/)).toBeInTheDocument();
    expect(isUnloadBlocked()).toBe(true);
  });
});

const scenarioOf = (name: string) => {
  const scenario = scenarios.find((candidate) => candidate.name === name);
  if (scenario === undefined) throw new Error(`${name} 화면이 없습니다.`);
  return scenario;
};

describe('저장 직후 — 재조회가 끝나기 전', () => {
  it.each(['총동연 문의 답변 작성', '총동연 문의 답변 수정', '내 문의 수정'])(
    '%s — 저장됐으면 폼이 닫히기 전에 떠나도 묻지 않는다',
    async (name) => {
      const scenario = scenarioOf(name);
      const { user, input } = await openInput(scenario);
      await user.type(input, ' 새로 적은 글');
      expect(isUnloadBlocked()).toBe(true);
      holdsInquiryRefetch = true;
      await scenario.save(user);
      await waitFor(() => expect(isUnloadBlocked()).toBe(false));
      expect(input).toBeInTheDocument();
    },
  );

  it.each(['총동연 문의 답변 수정', '내 문의 수정'])('%s — 저장한 뒤 다시 고치면 다시 묻는다', async (name) => {
    const scenario = scenarioOf(name);
    const { user, input } = await openInput(scenario);
    await user.type(input, ' 새로 적은 글');
    await scenario.save(user);
    await waitFor(() => expect(input).not.toBeInTheDocument());

    await scenario.open?.(user);
    expect(isUnloadBlocked()).toBe(false);
    await user.type(await scenario.findInput(), ' 또 고친 글');
    expect(isUnloadBlocked()).toBe(true);
  });
});

describe('재조회 실패로 오류 화면이 떠도 링크가 죽지 않는다', () => {
  it.each([
    ['총동연 문의 답변 작성', '*/admin/federation/inquiries/7', '문의를 찾을 수 없습니다'],
    ['가입 링크 폐기 사유', '*/admin/clubs/1/join-codes', '가입 링크를 불러오지 못했어요.'],
    ['내 문의 수정', '*/api/v1/federation/inquiries/7', '문의를 찾을 수 없습니다.'],
  ])('%s — 적던 글이 있으면 확인 창이 뜬다', async (name, url, errorText) => {
    const { user, input, queryClient } = await openInput(scenarioOf(name));
    await user.type(input, ' 새로 적은 글');
    server.use(http.get(url, fail(404)));
    void queryClient.invalidateQueries();
    expect(await screen.findByText(errorText)).toBeInTheDocument();

    clickOtherMenu();
    expect(await screen.findByRole('dialog', { name: LEAVE_TITLE })).toBeInTheDocument();
  });
});

describe('총동연 문의 답변 — 상태·폭이 바뀔 때', () => {
  it('접수로 되돌려 폼이 닫혀도 초안이 남아 있으므로 묻고, 문의를 종료하면 묻지 않는다', async () => {
    const { user, input } = await openInput(scenarioOf('총동연 문의 답변 작성'));
    await user.type(input, '쓰다 만 답변');
    await clickButton(user, '접수로 되돌리기');
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(isUnloadBlocked()).toBe(true);

    await clickButton(user, '종료');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /종료/ }));
    await waitFor(() => expect(isUnloadBlocked()).toBe(false));
  });

  it('휴대폰 폭에서도 묻고, 폭이 바뀌어도 적던 글과 경고가 그대로다', async () => {
    isDesktop = false;
    const { user, input } = await openInput(scenarioOf('총동연 문의 답변 작성'));
    await user.type(input, '쓰다 만 답변');
    expect(isUnloadBlocked()).toBe(true);

    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));
    expect(screen.getByLabelText('답변 내용')).toHaveValue('쓰다 만 답변');
    clickOtherMenu();
    expect(await screen.findByRole('dialog', { name: LEAVE_TITLE })).toBeInTheDocument();
  });
});

describe('글이 아닌 입력', () => {
  it('회장 지정 — 신규 회장만 골라도 묻고, 지우면 묻지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen(<AdminAssignLeaderCard clubId={1} currentLeaderName={null} />);
    await user.type(screen.getByRole('combobox'), '김회장');
    await user.click(await screen.findByRole('option'));
    expect(isUnloadBlocked()).toBe(true);

    await clickButton(user, '변경');
    expect(isUnloadBlocked()).toBe(false);
  });

  it('정보 확인 설정 — 스위치만 바꿔도 묻는다', async () => {
    const { user } = await openInput(scenarioOf('정보 확인 설정'));
    await user.click(screen.getByRole('switch', { name: '사용자에게 보여주기' }));
    expect(isUnloadBlocked()).toBe(true);
  });

  it('내 문의 수정 — 새 첨부를 올리는 중에도 묻는다', async () => {
    server.use(
      http.post('*/files', async () => {
        await delay('infinite');
        return json(null);
      }),
    );
    const { user } = await openInput(scenarioOf('내 문의 수정'));
    await clickButton(user, '첨부 변경');
    expect(isUnloadBlocked()).toBe(false);

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (fileInput === null) throw new Error('파일 입력을 찾지 못했습니다.');
    await user.upload(fileInput, new File(['x'], 'a.png', { type: 'image/png' }));
    expect(isUnloadBlocked()).toBe(true);
  });

  it('회비 감사 의견 — 공백만 적은 것은 묻지 않는다', async () => {
    const { user, input } = await openInput(scenarioOf('회비 감사 의견'));
    await user.type(input, '   ');
    expect(isUnloadBlocked()).toBe(false);
  });
});
