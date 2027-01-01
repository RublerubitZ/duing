import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubRegistrationQueryKeys } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { MyClubRegistrationSummary } from '@duing/types';

import { APPLICANT, PASTED_ROSTER_TEXT, detailOf, summaryOf } from './club-registration.data';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
// 페이지가 공통 상단바를 품는다 — 상단바는 세션·알림 훅을 쓰므로 이 파일에서는 자리만 둔다(문의 작성 테스트와 같다).
vi.mock('@/app/_components/HomeNav', () => ({
  HomeNav: () => (
    <nav data-testid="home-nav">
      <a href="/clubs">동아리 찾기</a>
    </nav>
  ),
}));

// 명단 행이 다시 그려졌는지 세는 자리 — 행은 그릴 때마다 칸 id 를 만든다. 동작은 원래 함수 그대로다.
vi.mock('@/app/me/club-registration/_lib/registrationForm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/me/club-registration/_lib/registrationForm')>();
  return { ...actual, registrationFieldId: vi.fn(actual.registrationFieldId) };
});

import { ClubRegistrationPage } from '@/app/me/club-registration/_pages/ClubRegistrationPage';
import { registrationFieldId } from '@/app/me/club-registration/_lib/registrationForm';

type UserEventInstance = ReturnType<typeof userEvent.setup>;

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
let summaryResponse: MyClubRegistrationSummary | null = null;
const submittedBodies: unknown[] = [];

const server = setupServer(
  http.get('*/users/me', () => HttpResponse.json({ ok: true, data: APPLICANT, message: null })),
  http.get('*/me/club-registration', () => HttpResponse.json({ ok: true, data: summaryResponse, message: null })),
  http.get('*/me/club-registration/details', () => HttpResponse.json({ ok: true, data: null, message: null })),
  http.get('*/club-registrations/name-availability', () =>
    HttpResponse.json({ ok: true, data: { available: true }, message: null }),
  ),
  http.post('*/club-registrations', async ({ request }) => {
    submittedBodies.push(await request.json());
    summaryResponse = summaryOf('PENDING_APPROVAL');
    return HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  summaryResponse = null;
  submittedBodies.length = 0;
  act(() => useAuthStore.setState({ status: 'authenticated', user: null }));
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }
  render(<ClubRegistrationPage />, { wrapper: Wrapper });
  return queryClient;
}

// 카드 미리보기(aria-hidden)의 로고 aria-label 과 겹치지 않게 입력은 역할·접근 이름으로 찾는다.
async function agree(user: UserEventInstance) {
  await user.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ }));
  await user.click(screen.getByRole('checkbox', { name: /제공하는 데 동의해요/ }));
  await user.click(screen.getByRole('checkbox', { name: /미리 알렸/ }));
}

async function fillCommonFields(user: UserEventInstance) {
  await user.type(await screen.findByRole('textbox', { name: /^동아리 이름/ }), '두잉 코딩');
  await user.click(screen.getByRole('radio', { name: '학술' }));
  await user.type(screen.getByRole('textbox', { name: /^한 줄 소개/ }), '코드로 함께 자라요');
  await user.type(screen.getByRole('textbox', { name: /^어떤 활동을 하나요/ }), '매주 모여 코드를 써요');
  await agree(user);
}

async function fillCollegeFields(user: UserEventInstance) {
  await user.click(screen.getByRole('radio', { name: /단과대 동아리/ }));
  await user.selectOptions(screen.getByRole('combobox', { name: /^단과대학/ }), 'IT_ENGINEERING');
  await user.type(screen.getByRole('textbox', { name: /^회원 수/ }), '12');
  // 단과대로 바꾸면 동의 안내가 달라져 앞서 한 동의가 풀린다.
  await agree(user);
}

async function openConfirmDialog(user: UserEventInstance) {
  await user.click(screen.getByRole('button', { name: '신청서 제출' }));
  return screen.findByRole('dialog', { name: '총동연에 신청서를 보낼까요?' });
}

describe('ClubRegistrationPage — 신청서', () => {
  it('신청한 적이 없으면 신청서 섹션 4개와 대표자(내 계정)를 보인다', async () => {
    renderPage();
    for (const title of ['기본 정보', '동아리 소개', '심사 자료', '대표자 확인']) {
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.getByText('김두잉')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '작성 현황' })).toBeInTheDocument();
  });

  it('신청서에서는 시안의 제목·부제와 단계 칩 4개(첫 단계가 지금)를 보인다', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: '우리 동아리를 두잉에 올려 보세요' })).toBeInTheDocument();
    expect(
      screen.getByText('총동연 심사를 거쳐 승인되면, 신청한 분이 회장이 되어 동아리를 직접 운영해요.'),
    ).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: '등록 절차' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['1신청서 제출', '2총동연 심사', '3승인 · 회장 등록', '4소개 꾸미기']);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    steps.slice(1).forEach((step) => expect(step).not.toHaveAttribute('aria-current'));
  });

  it('확인 창은 시안 문구로 묻고, 더 볼게요를 누르면 보내지 않고 닫힌다', async () => {
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    expect(
      within(dialog).getByText(
        '로고 없이 보내요. 보낸 뒤에는 심사가 끝날 때까지 내용을 고칠 수 없어요. 결과가 나오기 전에는 언제든 신청을 취소할 수 있어요.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '더 볼게요' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(submittedBodies).toHaveLength(0);
  }, 20_000);

  it('다 채우기 전에는 제출 버튼을 흐리게(aria-disabled) 두고, 누르면 첫 빈 섹션 제목으로 포커스를 옮기고 오류를 보인다', async () => {
    const user = userEvent.setup();
    renderPage();
    const submit = await screen.findByRole('button', { name: '신청서 제출' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');

    await user.click(submit);

    expect(screen.getByRole('heading', { name: '기본 정보' })).toHaveFocus();
    expect(screen.getByText('동아리 이름을 입력해 주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('같은 이름의 동아리가 있으면 입력을 멈춘 뒤 이름 칸 아래에 알린다', async () => {
    server.use(
      http.get('*/club-registrations/name-availability', ({ request }) => {
        const requestedName = new URL(request.url).searchParams.get('name');
        return HttpResponse.json({ ok: true, data: { available: requestedName !== '두잉' }, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const nameInput = await screen.findByRole('textbox', { name: /^동아리 이름/ });
    await user.type(nameInput, '두잉');

    expect(await screen.findByText('이미 두잉에 있거나 심사 중인 동아리 이름이에요')).toBeInTheDocument();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  });

  it('단과대 동아리를 다 채워 신청하면 계약 모양으로 보내고 완료 화면 → 현황으로 이어진다', async () => {
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);
    expect(screen.getByRole('button', { name: '신청서 제출' })).not.toHaveAttribute('aria-disabled');

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    // 확인 창(Radix)의 닫힘 포커스 복귀는 setTimeout 뒤라, 완료 제목이 포커스를 지키는지 기다려 본다.
    const submittedHeading = await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    await waitFor(() => expect(submittedHeading).toHaveFocus());
    expect(submittedBodies).toEqual([
      {
        name: '두잉 코딩',
        category: 'ACADEMIC',
        centralClub: false,
        division: null,
        college: 'IT_ENGINEERING',
        department: null,
        tagline: '코드로 함께 자라요',
        description: '매주 모여 코드를 써요',
        logoUrl: null,
        memberCount: 12,
        members: [],
        advisor: null,
        advisorConsentConfirmed: false,
        bylawsText: null,
        bylawsCoversMembership: false,
        bylawsCoversOfficers: false,
        bylawsCoversFinance: false,
        privacyConsent: true,
        provisionConsent: true,
        noticeConsent: true,
        sensitiveConsent: false,
      },
    ]);

    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    await user.click(screen.getByRole('button', { name: '신청 현황 보기' }));
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText('심사 중')).toBeInTheDocument();
    // 누른 버튼이 사라진 자리 — 맨 위로 올리고 페이지 제목에 포커스를 둔다.
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    expect(screen.getByRole('heading', { level: 1, name: '동아리 등록 신청' })).toHaveFocus();
  }, 20_000);

  it('입력칸에서 Enter 를 눌러도 신청이 나가지 않는다 — 확인 창이 열리지 않는다', async () => {
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);
    const nameInput = screen.getByRole('textbox', { name: /^동아리 이름/ });

    // 폼의 keydown 이 Enter 를 막는다(암묵적 제출 차단) — 막히면 dispatch 결과가 false 다.
    expect(fireEvent.keyDown(nameInput, { key: 'Enter' })).toBe(false);
    await user.type(nameInput, '{Enter}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(submittedBodies).toHaveLength(0);
  }, 20_000);

  it('중앙동아리는 붙여 넣은 명단·임원·지도교수·회칙을 담아 보내고, 1행은 확인 창을 연 뒤 고친 내 정보까지 따른다', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await user.click(screen.getByRole('radio', { name: /중앙동아리/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: /^분과/ }), '학술분과');

    // 붙여넣기 상자는 표 아래 버튼을 눌러야 펼쳐진다.
    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByRole('textbox', { name: '스프레드시트에서 붙여넣기' }));
    await user.paste(PASTED_ROSTER_TEXT);
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));
    expect(screen.getByText('24명 추가')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /^부회장/ }), '2. 회원2 · 20260002');
    await user.selectOptions(screen.getByRole('combobox', { name: /^총무/ }), '3. 회원3 · 20260003');
    await user.type(screen.getByRole('textbox', { name: /^성함/ }), '이교수');
    await user.type(screen.getByRole('textbox', { name: /^소속/ }), '컴퓨터공학과');
    await user.click(screen.getByRole('checkbox', { name: /지도교수님께 지도를 맡아 주시겠다는 승낙을 받았어요/ }));
    await user.type(screen.getByRole('textbox', { name: /^회칙/ }), '제1조 목적');
    for (const item of ['회원의 자격 및 의무', '임원의 구성 및 역할', '동아리 재정 및 회계 관리']) {
      await user.click(screen.getByRole('checkbox', { name: item }));
    }

    const dialog = await openConfirmDialog(user);
    server.use(
      http.get('*/users/me', () =>
        HttpResponse.json({ ok: true, data: { ...APPLICANT, major: '인공지능학과' }, message: null }),
      ),
    );
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));
    await screen.findByText(/^내 정보:.*인공지능학과/);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });

    expect(submittedBodies[0]).toMatchObject({
      centralClub: true,
      division: '학술',
      college: null,
      memberCount: null,
      advisor: { name: '이교수', department: '컴퓨터공학과' },
      advisorConsentConfirmed: true,
      bylawsText: '제1조 목적',
      bylawsCoversMembership: true,
      bylawsCoversOfficers: true,
      bylawsCoversFinance: true,
    });
    expect(submittedBodies[0]).toHaveProperty('members.length', 25);
    expect(submittedBodies[0]).toHaveProperty('members.0', {
      name: '김두잉',
      studentId: '20260001',
      department: '인공지능학과',
      phone: '010-1234-5678',
      officerRole: 'LEADER',
    });
    expect(submittedBodies[0]).toHaveProperty('members.1.officerRole', 'VICE_LEADER');
    expect(submittedBodies[0]).toHaveProperty('members.2.officerRole', 'TREASURER');
    expect(submittedBodies[0]).toHaveProperty('members.3.officerRole', null);
  }, 30_000);

  it('신청이 실패하면(409) 확인 창을 닫지 않고 창 안에 서버 사유를 보인다', async () => {
    server.use(
      http.post('*/club-registrations', () =>
        HttpResponse.json({ ok: false, data: null, message: '이미 심사 중인 등록 신청이 있습니다.' }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    expect(await within(dialog).findByText('이미 심사 중인 등록 신청이 있습니다.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '총동연에 신청서를 보낼까요?' })).toBeInTheDocument();
  }, 20_000);

  it('신청 한도를 넘으면(429) 확인 창 안에 서버 사유를 그대로 보이고, 다시 보내지 않는다', async () => {
    let submitRequests = 0;
    const rateLimitMessage = '동아리 등록 신청은 24시간 동안 5번까지 할 수 있습니다. 24시간 뒤에 다시 시도해 주세요.';
    server.use(
      http.post('*/club-registrations', () => {
        submitRequests += 1;
        return HttpResponse.json({ ok: false, data: null, message: rateLimitMessage }, { status: 429 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    expect(await within(dialog).findByText(rateLimitMessage)).toBeInTheDocument();
    expect(submitRequests).toBe(1);
  }, 20_000);

  it('창 포커스로 요약을 다시 받아도(여전히 신청 없음) 적던 신청서를 그대로 둔다', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    let summaryRequests = 0;
    server.use(
      http.get('*/me/club-registration', () => {
        summaryRequests += 1;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const nameInput = await screen.findByRole('textbox', { name: /^동아리 이름/ });
    await user.type(nameInput, '두잉 코딩');
    const requestsBeforeFocus = summaryRequests;

    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    await waitFor(() => expect(summaryRequests).toBe(requestsBeforeFocus + 1));
    expect(screen.getByRole('textbox', { name: /^동아리 이름/ })).toBe(nameInput);
    expect(nameInput).toHaveValue('두잉 코딩');
  }, 20_000);

  it('신청도, 이어지는 요약 재조회도 실패하면(500) 적던 신청서와 확인 창의 오류를 그대로 둔다', async () => {
    // 제출 훅은 실패해도 요약을 다시 받는다 — 같은 장애로 그 재조회까지 실패해도(isError, data 는 남는다) 신청서를 내리지 않는다.
    let serverDown = false;
    server.use(
      http.get('*/me/club-registration', () =>
        serverDown
          ? HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 })
          : HttpResponse.json({ ok: true, data: null, message: null }),
      ),
      http.post('*/club-registrations', () => {
        serverDown = true;
        return HttpResponse.json({ ok: false, data: null, message: '잠시 후 다시 시도해 주세요.' }, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    const queryClient = renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    expect(await within(dialog).findByText('잠시 후 다시 시도해 주세요.')).toBeInTheDocument();

    // 요약 재조회가 (훅의 1회 재시도까지 거쳐) 실패로 끝난 뒤를 본다 — 알림은 한 태스크 뒤에 화면에 닿는다.
    await waitFor(() => expect(queryClient.getQueryState(clubRegistrationQueryKeys.mine)?.status).toBe('error'), {
      timeout: 5_000,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // 확인 창이 열려 있어 창 밖은 Radix hideOthers 의 aria-hidden 아래다 — 역할 조회(getByRole)로는 안 잡혀 값으로 찾는다.
    expect(screen.getByDisplayValue('두잉 코딩')).toBeInTheDocument();
    expect(within(dialog).getByText('잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText(/신청 현황을 불러오지 못했어요/)).toBeNull();
  }, 20_000);

  it('서버가 사유 없이 실패하면(본문 없는 500) 클라이언트 기본 문장 대신 다시 시도 안내를 확인 창에 보인다', async () => {
    // 본문이 없으면 API 클라이언트가 '요청 실패 (500)' 을 합성한다 — 사용자에게는 사유가 아니라 폴백 문구로 바꿔 보인다.
    server.use(http.post('*/club-registrations', () => new HttpResponse(null, { status: 500 })));
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    expect(
      await within(dialog).findByText('신청서를 보내지 못했어요. 잠시 후 다시 시도해 주세요.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('요청 실패 (500)')).toBeNull();
  }, 20_000);

  it('신청은 됐는데 이어지는 요약 재조회가 실패하면(500), 신청 현황 보기에서 빈 신청서 대신 불러오기 실패를 알린다', async () => {
    // 캐시에 남은 요약은 제출 전 값(신청 없음)이다 — 그대로 그리면 빈 신청서가 다시 떠 신청이 사라진 것처럼 보인다.
    let submitted = false;
    server.use(
      http.get('*/me/club-registration', () =>
        submitted
          ? HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 })
          : HttpResponse.json({ ok: true, data: null, message: null }),
      ),
      http.post('*/club-registrations', () => {
        submitted = true;
        return HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const queryClient = renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    // 제출이 성공하면 페이지가 요약을 비우고 다시 받는다 — 그 재조회가 (1회 재시도까지 거쳐) 실패로 끝난 뒤에 누른다.
    await waitFor(() => expect(queryClient.getQueryState(clubRegistrationQueryKeys.mine)?.status).toBe('error'), {
      timeout: 5_000,
    });

    await user.click(screen.getByRole('button', { name: '신청 현황 보기' }));

    // 제출 성공 때 비워 둔 요약의 재조회가 실패로 끝난 상태다 — 오류와 다시 시도를 보인다.
    expect(await screen.findByText(/신청 현황을 불러오지 못했어요/, {}, { timeout: 5_000 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '기본 정보' })).toBeNull();
  }, 20_000);

  it('신청 직후 요약 재조회가 아직 도는 중에 신청 현황 보기를 눌러도 빈 신청서를 그리지 않는다', async () => {
    // 재조회 중인 쿼리는 받아 둔 값이 있으면 status 가 success 로 남는다 — '실패했을 때만 비우기'로는 이 구간을 못 막는다.
    let submitted = false;
    server.use(
      http.get('*/me/club-registration', () =>
        submitted
          ? HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 })
          : HttpResponse.json({ ok: true, data: null, message: null }),
      ),
      http.post('*/club-registrations', () => {
        submitted = true;
        return HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    // 재조회(1회 재시도 대기 1초)가 끝나기 전에 누른다.
    await user.click(screen.getByRole('button', { name: '신청 현황 보기' }));

    expect(screen.queryByRole('heading', { name: '기본 정보' })).toBeNull();
    expect(await screen.findByText(/신청 현황을 불러오지 못했어요/, {}, { timeout: 5_000 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '기본 정보' })).toBeNull();
  }, 20_000);

  it('제어 문자가 든 이름은 이름 확인을 묻지 않고, 사용할 수 있다는 안내도 띄우지 않는다', async () => {
    const requestedNames: (string | null)[] = [];
    server.use(
      http.get('*/club-registrations/name-availability', ({ request }) => {
        requestedNames.push(new URL(request.url).searchParams.get('name'));
        return HttpResponse.json({ ok: true, data: { available: true }, message: null });
      }),
    );
    renderPage();
    const nameInput = await screen.findByRole('textbox', { name: /^동아리 이름/ });

    fireEvent.change(nameInput, { target: { value: '두잉\t코딩' } });
    // 디바운스(400ms)가 지나도 요청이 나가지 않는다 — 같은 시간에 정상 이름은 요청이 나간다(아래).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(requestedNames).toEqual([]);
    expect(screen.queryByText('사용할 수 있는 이름이에요')).toBeNull();

    fireEvent.change(nameInput, { target: { value: '두잉 코딩' } });
    expect(await screen.findByText('사용할 수 있는 이름이에요')).toBeInTheDocument();
    expect(requestedNames).toEqual(['두잉 코딩']);
  });

  it('붙여 넣은 명단의 잘못된 칸은 칸을 떠나거나 제출하지 않아도 바로 오류를 보인다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /중앙동아리/ }));
    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByRole('textbox', { name: '스프레드시트에서 붙여넣기' }));
    await user.paste('김부회\t20260002\t경영학과\t010-2222-3333\n이빠짐\t2026004\t경영학과\t010-3333-4444');
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    expect(await screen.findByText('명단 3번째 행의 학번 형식이 올바르지 않습니다.')).toBeInTheDocument();
    expect(screen.getByLabelText('3번째 회원 학번')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('2번째 회원 학번')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('고칠 행 1개: 3번')).toBeInTheDocument();
  }, 20_000);

  it('오류만 보기를 켠 채 행을 추가해도 새 행이 포커스를 받는 순간 모바일에서 숨겨져 있지 않다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /중앙동아리/ }));
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    await user.click(screen.getAllByRole('button', { name: '신청서 제출' })[0]!);
    await user.click(await screen.findByRole('button', { name: '오류만 보기' }));
    // jsdom 은 숨긴 칸에도 포커스를 준다 — 포커스를 부르는 순간 행에 숨김이 걸려 있는지를 본다.
    const hiddenAtFocus: boolean[] = [];
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('aria-label') !== '3번째 회원 이름') return;
      hiddenAtFocus.push(this.closest('tr')?.className.includes('max-md:[&:not(:focus-within)]:hidden') ?? true);
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: '행 추가' }));
    } finally {
      focusSpy.mockRestore();
    }

    expect(hiddenAtFocus).toEqual([false]);
  }, 20_000);

  it('명단 행을 지워도 건드린 표시가 아래 행으로 옮겨 가지 않는다(행 키 기준)', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /중앙동아리/ }));
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    // 2번째 행의 학번 칸만 건드린다(포커스 이동 없이 blur 만 — 다른 칸의 blur 가 섞이지 않게). 빈 칸이라 오류가 보인다.
    fireEvent.blur(screen.getByLabelText('2번째 회원 학번'));
    await waitFor(() => expect(screen.getByLabelText('2번째 회원 학번')).toHaveAttribute('aria-invalid', 'true'));
    // 제출 전에는 건드린 행만 센다 — 똑같이 빈 3번째 행은 아직 아니다.
    expect(screen.getByText('고칠 행 1개: 2번')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2번째 회원 삭제' }));

    // 건드리지 않은 옛 3번째 행의 학번이 2번째 자리로 올라와도 오류를 띄우지 않는다.
    await waitFor(() => expect(screen.queryByLabelText('3번째 회원 학번')).toBeNull());
    expect(screen.getByLabelText('2번째 회원 학번')).not.toHaveAttribute('aria-invalid');
  }, 20_000);

  it('명단의 한 행에 글을 쳐도 다른 행은 다시 그리지 않는다 — 컨테이너가 넘기는 값·콜백이 안정적이다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('radio', { name: /중앙동아리/ }));
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    const secondRowName = screen.getByLabelText('2번째 회원 이름');
    await user.click(secondRowName);
    const fieldIdCalls = vi.mocked(registrationFieldId);
    fieldIdCalls.mockClear();

    await user.type(secondRowName, '김');
    await waitFor(() => expect(secondRowName).toHaveValue('김'));

    const renderedKeys = fieldIdCalls.mock.calls.map(([fieldKey]) => fieldKey);
    // 친 행은 다시 그려지고(시험대가 제대로 세는지), 3번째 행은 그려지지 않는다.
    expect(renderedKeys).toContain('members.1.name');
    expect(renderedKeys).not.toContain('members.2.name');
  }, 20_000);

  it('한 글자라도 적은 뒤 화면 안 링크를 누르면 이탈 확인 창을 띄운다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(await screen.findByRole('textbox', { name: /^동아리 이름/ }), '두');

    await user.click(screen.getByRole('link', { name: '동아리 찾기' }));

    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
  });

  it('아무것도 적지 않았으면 같은 링크를 눌러도 이탈 확인 창이 없다', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('textbox', { name: /^동아리 이름/ });
    const pageLink = screen.getByRole('link', { name: '동아리 찾기' });
    // 이동 자체는 시험 밖이다 — 가드가 막지 않았는지(defaultPrevented)만 본다.
    let navigationBlocked: boolean | null = null;
    const recordClick = (clickEvent: MouseEvent) => {
      navigationBlocked = clickEvent.defaultPrevented;
      clickEvent.preventDefault();
    };
    document.addEventListener('click', recordClick);
    try {
      await user.click(pageLink);
    } finally {
      document.removeEventListener('click', recordClick);
    }

    expect(navigationBlocked).toBe(false);
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeNull();
  });

  it('적기 전에 내 정보를 먼저 보이고, 설정은 적던 신청서를 둔 채 새 탭으로 연다', async () => {
    const user = userEvent.setup();
    renderPage();
    const nameInput = await screen.findByRole('textbox', { name: /^동아리 이름/ });
    const infoNotice = screen.getByText('내 정보: 김두잉 · 20260001 · 컴퓨터공학과 · 010-1234-5678');
    expect(infoNotice.compareDocumentPosition(nameInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.type(nameInput, '두');
    const settingsLinks = screen.getAllByRole('link', { name: '내 정보 고치기(새 탭)' });
    expect(settingsLinks).toHaveLength(2);
    for (const settingsLink of settingsLinks) {
      expect(settingsLink).toHaveAttribute('target', '_blank');
      settingsLink.addEventListener('click', (clickEvent) => clickEvent.preventDefault(), { once: true });
      await user.click(settingsLink);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  });

  it('새 탭에서 내 정보를 고치고 돌아오면 안내·④·명단 1행이 따라오고, 적던 내용은 그대로다', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    const user = userEvent.setup();
    renderPage();
    const nameInput = await screen.findByRole('textbox', { name: /^동아리 이름/ });
    await user.type(nameInput, '두잉 코딩');
    await user.click(screen.getByRole('radio', { name: '중앙동아리' }));
    expect(screen.getAllByText('컴퓨터공학과').length).toBeGreaterThanOrEqual(1);

    server.use(
      http.get('*/users/me', () =>
        HttpResponse.json({ ok: true, data: { ...APPLICANT, name: '김새름', major: '인공지능학과' }, message: null }),
      ),
    );
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    expect(await screen.findByText('내 정보: 김새름 · 20260001 · 인공지능학과 · 010-1234-5678')).toBeInTheDocument();
    const roster = screen.getByRole('heading', { name: '심사 자료' }).closest('section');
    expect(roster).toHaveTextContent('김새름');
    expect(roster).toHaveTextContent('인공지능학과');
    expect(roster).not.toHaveTextContent('컴퓨터공학과');
    expect(nameInput).toHaveValue('두잉 코딩');
    expect(nameInput).toBeInTheDocument();
  });

  it('적는 동안 뒤로가기를 받는 엔트리는 보내기가 끝나 완료 화면으로 바뀌면 회수된다 — 한 번 더 뒤로 가면 이전 페이지다', async () => {
    window.history.replaceState({ marker: 'prev' }, '', '/me/club-registration');
    window.history.pushState({ marker: 'page' }, '', '/me/club-registration');
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);
    expect(window.history.state).toMatchObject({ marker: 'page', __overlayId: expect.any(Number) });

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    const submittedHeading = await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });

    // 확인 창 엔트리 회수 → 그 아래 가드 엔트리(죽음) 건너뛰기까지 끝나면 페이지 엔트리에 앉는다.
    await waitFor(() => expect(window.history.state).toEqual({ marker: 'page' }));
    await waitFor(() => expect(submittedHeading).toHaveFocus());
    const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }));
    await act(async () => {
      window.history.back();
      await popped;
    });
    expect(window.history.state).toEqual({ marker: 'prev' });
  }, 20_000);

  // 위 뒤로가기 테스트보다 뒤에 둔다 — 보내기까지 가는 테스트마다 backDismiss 의 건너뛰기 예산(전역)을 쓰고, 뒤로가기가 그것을 되돌린다.
  it('로고가 올라가는 중에는 보내지 않고 로고 칸으로 데려가며, 다 올라가면 로고를 담아 보낸다', async () => {
    let finishUpload = () => {};
    const uploadFinished = new Promise<void>((resolve) => {
      finishUpload = resolve;
    });
    server.use(
      http.post('*/files', async () => {
        await uploadFinished;
        return HttpResponse.json({ ok: true, data: { url: 'https://cdn.example.com/logo.png' }, message: null }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);
    await user.upload(screen.getByTestId('image-uploader-input'), new File(['logo'], 'logo.png', { type: 'image/png' }));

    const submitButton = screen.getByRole('button', { name: '신청서 제출' });
    expect(submitButton).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('로고를 올리는 중이에요. 다 올라가면 보낼 수 있어요.')).toBeInTheDocument();
    await user.click(submitButton);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: '동아리 소개' })).toHaveFocus();

    finishUpload();
    await waitFor(() => expect(submitButton).not.toHaveAttribute('aria-disabled'));
    const dialog = await openConfirmDialog(user);
    expect(dialog).not.toHaveTextContent('로고 없이 보내요');
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    // 확인 창이 완전히 닫힐 때(포커스 복귀)까지 기다린다 — 그 전에 끝내면 늦은 history.back() 이 다음 테스트로 샌다.
    const submittedHeading = await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    await waitFor(() => expect(submittedHeading).toHaveFocus());
    expect(submittedBodies[0]).toMatchObject({ logoUrl: 'https://cdn.example.com/logo.png' });
  }, 20_000);

  // Review Focus 4
  it('확인 창의 보내기를 빠르게 두 번 눌러도 한 번만 보낸다', async () => {
    const user = userEvent.setup();
    renderPage();
    await fillCommonFields(user);
    await fillCollegeFields(user);

    const dialog = await openConfirmDialog(user);
    const sendButton = within(dialog).getByRole('button', { name: '보내기' });
    // 같은 태스크 안의 두 번 누름 — 확인 버튼의 disabled(isPending)는 RQ 알림이 한 태스크 뒤에 걸려 아직 없다.
    // userEvent.dblClick 은 누름 사이에 렌더를 기다려 disabled 만으로도 막혀 버리므로, 동기 이벤트 두 번으로 막는 자리(ref)를 시험한다.
    fireEvent.click(sendButton);
    fireEvent.click(sendButton);
    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });

    expect(submittedBodies).toHaveLength(1);
  }, 20_000);
});

describe('ClubRegistrationPage — 최근 신청이 있으면 현황', () => {
  it.each([
    ['PENDING_APPROVAL', '심사 중'],
    ['REJECTED', '반려'],
    ['ACTIVE', '승인'],
    ['INACTIVE', '운영 중단'],
  ] as const)('%s 이면 신청서 대신 현황 카드(%s)를 보인다', async (status, badgeLabel) => {
    summaryResponse = summaryOf(status);
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText(badgeLabel)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '기본 정보' })).toBeNull();
    // 현황에서는 화면 이름만 둔다 — 신청서용 제목·단계 칩은 없다.
    expect(screen.getByRole('heading', { level: 1, name: '동아리 등록 신청' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '등록 절차' })).toBeNull();
  });

  // 결과 알림은 같은 주소로 보내 화면이 다시 마운트되지 않는다 — 탭으로 돌아온 포커스가 요약을 다시 받아야 현황이 바뀐다.
  it('띄워 둔 심사 중 현황은 창 포커스 때 요약을 다시 받아 결과(반려)로 바뀐다', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    summaryResponse = summaryOf('PENDING_APPROVAL');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText('심사 중')).toBeInTheDocument();

    summaryResponse = summaryOf('REJECTED');
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    expect(await within(card).findByText('반려')).toBeInTheDocument();
  });

  it('심사 중이면 세로 단계 3개를 보이고 총동연 검토 중이 지금 단계다', async () => {
    summaryResponse = summaryOf('PENDING_APPROVAL');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const steps = within(within(card).getByRole('list', { name: '심사 단계' })).getAllByRole('listitem');
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent('신청서 제출');
    expect(steps[0]).toHaveTextContent('2026.12.20 10:00');
    expect(steps[1]).toHaveTextContent('총동연 검토 중');
    expect(steps[1]).toHaveTextContent('결과가 나오면 알림으로 알려 드려요');
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(steps[2]).toHaveTextContent('승인 · 회장 등록');
    // 신청 일시는 첫 단계가 보여 준다 — 같은 날짜를 목록에 또 두지 않는다.
    expect(within(card).queryByText('신청일')).toBeNull();
  });

  it.each(['REJECTED', 'ACTIVE', 'INACTIVE'] as const)('%s 이면 심사 단계를 두지 않는다', async (status) => {
    summaryResponse = summaryOf(status);
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).queryByRole('list', { name: '심사 단계' })).toBeNull();
    expect(within(card).getByText('신청일')).toBeInTheDocument();
  });

  it('반려면 총동연 메모(반려 사유)를 그대로(줄바꿈 유지) 보인다', async () => {
    summaryResponse = summaryOf('REJECTED', { rejectionReason: '회칙에 회계 조항이 없습니다.\n보완해 주세요.' });
    renderPage();
    const reason = await screen.findByText(/회칙에 회계 조항이 없습니다\./);
    expect(reason).toHaveClass('whitespace-pre-wrap');
    expect(screen.getByText('총동연 메모')).toBeInTheDocument();
  });
});

describe('ClubRegistrationPage — 현황에서 연 신청서를 보낸 뒤', () => {
  // 반려된 신청(번호 5)의 '고쳐서 다시 신청' — 상세가 와야 버튼이 풀린다.
  async function openReapplyForm(user: UserEventInstance) {
    summaryResponse = summaryOf('REJECTED');
    server.use(
      http.get('*/me/club-registration/details', () => HttpResponse.json({ ok: true, data: detailOf('REJECTED'), message: null })),
    );
    const queryClient = renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const reapplyButton = within(card).getByRole('button', { name: '고쳐서 다시 신청' });
    await waitFor(() => expect(reapplyButton).toBeEnabled());
    await user.click(reapplyButton);
    expect(await screen.findByRole('textbox', { name: /^동아리 이름/ })).toHaveValue('두잉 코딩');
    return queryClient;
  }

  it('보내기가 연결 오류로 실패했는데 서버는 받았으면(재조회가 새 신청을 심사 중으로 준다), 현황으로 바뀌며 페이지 제목으로 포커스가 간다', async () => {
    // 응답은 끊겼지만 서버는 커밋한 경우 — 제출 훅의 재조회가 연 뒤에 생긴 신청(번호 6)을 준다. 신청서에 남으면 다시 보내도 409 뿐이다.
    server.use(
      http.post('*/club-registrations', () => {
        summaryResponse = summaryOf('PENDING_APPROVAL', { registrationId: 6 });
        return HttpResponse.error();
      }),
    );
    const user = userEvent.setup();
    await openReapplyForm(user);
    await user.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /제공하는 데 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /미리 알렸/ }));
    const scrollToSpy = vi.spyOn(window, 'scrollTo');

    const dialog = await openConfirmDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(await within(card).findByText('심사 중')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('textbox', { name: /^동아리 이름/ })).toBeNull();
    // 확인 창의 닫힘 포커스 복귀(setTimeout)가 지난 뒤에도 제목에 남아 있는지 본다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const pageHeading = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(pageHeading).toHaveFocus());
    expect(pageHeading).toHaveTextContent('동아리 등록 신청');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  }, 30_000);

  it('같은 신청이 심사 중으로 돌아와도(반려 건 재심사 — 신청 번호가 같다) 적던 신청서를 그대로 둔다', async () => {
    const user = userEvent.setup();
    const queryClient = await openReapplyForm(user);
    const taglineInput = screen.getByRole('textbox', { name: /^한 줄 소개/ });
    await user.clear(taglineInput);
    await user.type(taglineInput, '고쳐 쓴 소개');

    summaryResponse = summaryOf('PENDING_APPROVAL');
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: clubRegistrationQueryKeys.mine });
    });
    expect(queryClient.getQueryData(clubRegistrationQueryKeys.mine)).toMatchObject({ registrationId: 5, status: 'PENDING_APPROVAL' });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.getByRole('textbox', { name: /^한 줄 소개/ })).toBe(taglineInput);
    expect(taglineInput).toHaveValue('고쳐 쓴 소개');
    expect(screen.queryByRole('region', { name: '두잉 코딩' })).toBeNull();
  }, 30_000);
});
