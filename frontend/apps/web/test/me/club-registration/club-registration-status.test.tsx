import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubRegistrationQueryKeys } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { MyClubRegistrationDetail, MyClubRegistrationSummary } from '@duing/types';

import { APPLICANT, detailOf, summaryOf } from './club-registration.data';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/app/_components/HomeNav', () => ({ HomeNav: () => <nav data-testid="home-nav" /> }));

import { ClubRegistrationPage } from '@/app/me/club-registration/_pages/ClubRegistrationPage';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
let summaryResponse: MyClubRegistrationSummary | null = null;
let detailResponse: MyClubRegistrationDetail | null = null;
let detailRequestCount = 0;
const submittedBodies: unknown[] = [];

const server = setupServer(
  http.get('*/users/me', () => HttpResponse.json({ ok: true, data: APPLICANT, message: null })),
  http.get('*/me/club-registration', () => HttpResponse.json({ ok: true, data: summaryResponse, message: null })),
  http.get('*/me/club-registration/details', () => {
    detailRequestCount += 1;
    return HttpResponse.json({ ok: true, data: detailResponse, message: null });
  }),
  http.get('*/club-registrations/name-availability', () =>
    HttpResponse.json({ ok: true, data: { available: true }, message: null }),
  ),
  http.delete('*/me/club-registration', () => {
    summaryResponse = null;
    detailResponse = null;
    return new HttpResponse(null, { status: 204 });
  }),
  http.post('*/club-registrations', async ({ request }) => {
    submittedBodies.push(await request.json());
    summaryResponse = summaryOf('PENDING_APPROVAL');
    detailResponse = detailOf('PENDING_APPROVAL');
    return HttpResponse.json({ ok: true, data: { clubId: 78 }, message: null }, { status: 201 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  submittedBodies.length = 0;
  detailRequestCount = 0;
  act(() => useAuthStore.setState({ status: 'authenticated', user: null }));
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

function showRegistration(status: MyClubRegistrationSummary['status'], detailOverrides: Partial<MyClubRegistrationDetail> = {}) {
  summaryResponse = summaryOf(status);
  detailResponse = detailOf(status, detailOverrides);
}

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

describe('ClubRegistrationPage — 신청 현황', () => {
  it('심사 중이면 요약과 신청 취소만 보이고, 명단을 복호화하는 상세는 부르지 않는다', async () => {
    showRegistration('PENDING_APPROVAL');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText('심사 중')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '신청 취소' })).toBeInTheDocument();
    expect(within(card).queryByText(/보관 중/)).toBeNull();
    expect(within(card).queryByText('승인되면 동아리 목록에 이렇게 보여요')).toBeNull();
    expect(within(card).queryByRole('link', { name: '운영진 콘솔' })).toBeNull();
    expect(detailRequestCount).toBe(0);
  });

  it('반려면 사유·신청 취소와 함께 제출한 내용(명단 보관 상태·카드 미리보기)을 보인다', async () => {
    showRegistration('REJECTED');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText('회칙에 회계 조항이 없습니다.')).toBeInTheDocument();
    expect(await within(card).findByText('25명 보관 중')).toBeInTheDocument();
    expect(within(card).getByText('승인되면 동아리 목록에 이렇게 보여요')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '신청 취소' })).toBeInTheDocument();
    expect(detailRequestCount).toBe(1);
  });

  it('승인이면 동아리 페이지·운영진 콘솔 링크를 주고 취소는 없으며, 상세는 부르지 않는다', async () => {
    showRegistration('ACTIVE');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByRole('link', { name: '동아리 페이지' })).toHaveAttribute('href', '/clubs/77');
    expect(within(card).getByRole('link', { name: '운영진 콘솔' })).toHaveAttribute('href', '/manage/clubs/77');
    expect(within(card).queryByRole('button', { name: '신청 취소' })).toBeNull();
    expect(detailRequestCount).toBe(0);
  });

  it('운영 중단이면 승인됨·운영 중단을 알리고 콘솔 링크·취소를 두지 않으며, 상세는 부르지 않는다', async () => {
    showRegistration('INACTIVE');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(within(card).getByText(/승인됨 · 지금은 운영 중단/)).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: '운영진 콘솔' })).toBeNull();
    expect(within(card).queryByRole('button', { name: '신청 취소' })).toBeNull();
    expect(detailRequestCount).toBe(0);
  });

  it('파기된 반려 신청은 명단이 파기됐다고 보인다', async () => {
    showRegistration('REJECTED', { members: null, advisor: null, purged: true });
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(await within(card).findByText('보관 기간이 지나 파기됐어요')).toBeInTheDocument();
  });

  it('반려 신청의 제출 내용을 불러오지 못하면 현황은 그대로 두고 다시 시도를 준다', async () => {
    showRegistration('REJECTED');
    // 404 는 다시 묻지 않아(FE 선배포 대비 재시도 정책) 안내가 바로 뜬다.
    server.use(
      http.get('*/me/club-registration/details', () =>
        HttpResponse.json({ ok: false, data: null, message: '찾을 수 없습니다.' }, { status: 404 }),
      ),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(await within(card).findByText(/제출한 내용을 불러오지 못했어요/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: '신청 취소' })).toBeInTheDocument();
  });

  it('상세가 다른 신청(registrationId 불일치)을 가리키면 쓰지 않고 다시 시도를 준다', async () => {
    showRegistration('REJECTED', { registrationId: 6 });
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(await within(card).findByText(/제출한 내용을 불러오지 못했어요/)).toBeInTheDocument();
    expect(within(card).queryByText('25명 보관 중')).toBeNull();
    expect(within(card).getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('신청을 취소하면 확인 창을 거쳐 취소하고, 빈 신청서로 바뀐 뒤 맨 위·페이지 제목으로 간다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const scrollToSpy = vi.spyOn(window, 'scrollTo');

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await screen.findByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // 확인 창의 닫힘 포커스 복귀(setTimeout)를 가로채 페이지 제목으로 보낸다 — 그 타이머가 지난 뒤를 본다.
    // 취소하면 신청서로 돌아온다 — 제목 글은 신청서용으로 바뀌지만 같은 h1 이 포커스를 받는다.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '우리 동아리를 두잉에 올려 보세요' })).toHaveFocus());
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  });

  it('취소가 거절되면(409) 확인 창 안에 서버 사유를 보인다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    server.use(
      http.delete('*/me/club-registration', () =>
        HttpResponse.json({ ok: false, data: null, message: '이미 승인된 신청은 취소할 수 없습니다.' }, { status: 409 }),
      ),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await within(dialog).findByText('이미 승인된 신청은 취소할 수 없습니다.')).toBeInTheDocument();
  });

  it('서버가 사유 없이 취소에 실패하면(본문 없는 500) 클라이언트 기본 문장 대신 다시 시도 안내를 확인 창에 보인다', async () => {
    // 본문이 없으면 API 클라이언트가 '요청 실패 (500)' 을 합성한다 — 사용자에게는 사유가 아니라 폴백 문구로 바꿔 보인다.
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    server.use(http.delete('*/me/club-registration', () => new HttpResponse(null, { status: 500 })));
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await within(dialog).findByText('신청을 취소하지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(within(dialog).queryByText('요청 실패 (500)')).toBeNull();
  });

  it('취소도, 이어지는 요약 재조회도 실패하면(500) 현황 카드와 확인 창의 오류를 그대로 둔다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    let serverDown = false;
    server.use(
      http.get('*/me/club-registration', () =>
        serverDown
          ? HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 })
          : HttpResponse.json({ ok: true, data: summaryResponse, message: null }),
      ),
      http.delete('*/me/club-registration', () => {
        serverDown = true;
        return HttpResponse.json({ ok: false, data: null, message: '잠시 후 다시 시도해 주세요.' }, { status: 500 });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    // 취소 훅은 요약 재조회(1회 재시도 포함)가 끝난 뒤에 실패를 돌려준다 — 오류 문구가 보이면 재조회 실패도 끝난 것이다.
    expect(await within(dialog).findByText('잠시 후 다시 시도해 주세요.', {}, { timeout: 5_000 })).toBeInTheDocument();
    // 확인 창이 열려 있어 창 밖은 Radix hideOthers 의 aria-hidden 아래다 — 역할 조회로는 안 잡혀, 처음 잡은 카드가 그대로 남았는지 본다.
    expect(card).toBeInTheDocument();
    expect(screen.queryByText(/신청 현황을 불러오지 못했어요/)).toBeNull();
  }, 20_000);

  it('취소는 됐는데 이어지는 요약 재조회가 실패하면(500), 옛 현황 카드 대신 불러오기 실패를 알린다', async () => {
    // 캐시에 남은 요약은 취소 전 값('심사 중')이다 — 그대로 그리면 취소했다는 토스트 옆에 현황 카드와 '신청 취소'가 남는다.
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    let cancelled = false;
    server.use(
      http.get('*/me/club-registration', () =>
        cancelled
          ? HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 })
          : HttpResponse.json({ ok: true, data: summaryResponse, message: null }),
      ),
      http.delete('*/me/club-registration', () => {
        cancelled = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    // 취소 훅의 재조회(1회 재시도 포함)가 실패로 끝나고, 낡은 요약을 비운 뒤의 재조회(1회 재시도 포함)도 실패한 뒤를 본다.
    expect(await screen.findByText(/신청 현황을 불러오지 못했어요/, {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '두잉 코딩' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 20_000);

  it('취소가 404 면(이미 취소·정리된 신청) 취소된 것으로 보고 빈 신청서·페이지 제목으로 간다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    server.use(
      http.delete('*/me/club-registration', () => {
        summaryResponse = null;
        detailResponse = null;
        return HttpResponse.json({ ok: false, data: null, message: '동아리 등록 신청을 찾을 수 없습니다.' }, { status: 404 });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await screen.findByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // 취소하면 신청서로 돌아온다 — 제목 글은 신청서용으로 바뀌지만 같은 h1 이 포커스를 받는다.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '우리 동아리를 두잉에 올려 보세요' })).toHaveFocus());
  });

  it('반려 신청을 취소하면 빈 신청서로 바뀌는 동안 명단 상세를 다시 부르지 않는다', async () => {
    // 취소 훅은 성공하면 상세 캐시를 지운다 — 현황이 사라지기 전 다시 그려질 때 켜진 상세 조회가 지워진 캐시를 다시 채우면 명단을 또 복호화한다.
    const user = userEvent.setup();
    showRegistration('REJECTED');
    const queryClient = renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await within(card).findByText('25명 보관 중');

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await screen.findByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    expect(detailRequestCount).toBe(1);
    expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)).toBeUndefined();
  });

  it('취소가 거절되면(409 — 그 사이 승인됨) 확인 창에 서버 사유를 두고, 요약을 다시 받아 승인 현황으로 바꾼다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    server.use(
      http.delete('*/me/club-registration', () => {
        summaryResponse = summaryOf('ACTIVE');
        return HttpResponse.json(
          { ok: false, data: null, message: '이미 승인된 동아리 등록 신청은 취소할 수 없습니다.' },
          { status: 409 },
        );
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    expect(await within(dialog).findByText('이미 승인된 동아리 등록 신청은 취소할 수 없습니다.')).toBeInTheDocument();
    // 확인 창 밖은 aria-hidden 아래라 글자로 본다 — 요약이 승인으로 바뀌어 배지와 승인 안내가 보인다.
    expect(within(card).getByText('승인')).toBeInTheDocument();
    expect(within(card).getByText(/승인되어 동아리가 공개됐어요/)).toBeInTheDocument();
    expect(detailRequestCount).toBe(0);

    // 돌아갈 '신청 취소' 버튼이 사라졌다 — 창을 닫으면 페이지 제목으로 간다(body 로 빠지지 않는다).
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '동아리 등록 신청' })).toHaveFocus());
  });

  it('반려 현황의 상세 재조회가 실패해도 받아 둔 제출 내용을 그대로 둔다', async () => {
    showRegistration('REJECTED');
    const queryClient = renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await within(card).findByText('25명 보관 중');

    server.use(
      http.get('*/me/club-registration/details', () =>
        HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }),
      ),
    );
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: clubRegistrationQueryKeys.details });
    });
    // 쿼리 알림은 한 태스크 뒤에 화면에 닿는다 — 실패를 반영해 다시 그린 뒤를 본다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)?.status).toBe('error');
    expect(within(card).getByText('25명 보관 중')).toBeInTheDocument();
    expect(within(card).queryByText(/제출한 내용을 불러오지 못했어요/)).toBeNull();
  });

  it('제출한 내용을 다시 받는 동안 안내와 다시 시도 버튼을 그대로 두고 버튼만 잠근다', async () => {
    const user = userEvent.setup();
    showRegistration('REJECTED');
    server.use(
      http.get('*/me/club-registration/details', () =>
        HttpResponse.json({ ok: false, data: null, message: '찾을 수 없습니다.' }, { status: 404 }),
      ),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const retryButton = await within(card).findByRole('button', { name: '다시 시도' });

    let releaseDetails: () => void = () => undefined;
    const detailsHeld = new Promise<void>((resolve) => {
      releaseDetails = resolve;
    });
    server.use(
      http.get('*/me/club-registration/details', async () => {
        await detailsHeld;
        return HttpResponse.json({ ok: true, data: detailResponse, message: null });
      }),
    );
    await user.click(retryButton);

    // 받아 둔 데이터 없이 다시 받으면 쿼리가 pending 으로 돌아간다 — 그래도 누른 버튼이 사라지지 않는다.
    await waitFor(() => expect(retryButton).toBeDisabled());
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveTextContent('다시 불러오는 중…');

    releaseDetails();
    expect(await within(card).findByText('25명 보관 중')).toBeInTheDocument();
  });

  it('상세가 다른 신청을 가리킬 때 다시 시도하면 요약도 다시 받는다', async () => {
    const user = userEvent.setup();
    showRegistration('REJECTED', { registrationId: 6 });
    let summaryRequestCount = 0;
    server.use(
      http.get('*/me/club-registration', () => {
        summaryRequestCount += 1;
        return HttpResponse.json({ ok: true, data: summaryResponse, message: null });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await within(card).findByText(/제출한 내용을 불러오지 못했어요/);
    expect(summaryRequestCount).toBe(1);

    await user.click(within(card).getByRole('button', { name: '다시 시도' }));

    await waitFor(() => expect(summaryRequestCount).toBe(2));
  });

  it('고쳐서 다시 신청은 같은 신청의 상세가 오기 전에는 잠겨 있다', async () => {
    showRegistration('REJECTED');
    let releaseDetails: () => void = () => undefined;
    const detailsHeld = new Promise<void>((resolve) => {
      releaseDetails = resolve;
    });
    server.use(
      http.get('*/me/club-registration/details', async () => {
        await detailsHeld;
        return HttpResponse.json({ ok: true, data: detailResponse, message: null });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const reapplyButton = within(card).getByRole('button', { name: '고쳐서 다시 신청' });
    expect(reapplyButton).toBeDisabled();

    releaseDetails();
    await waitFor(() => expect(reapplyButton).toBeEnabled());
  });

  it('확인 창의 신청 취소를 같은 순간 두 번 눌러도 한 번만 취소를 보낸다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    let deleteRequestCount = 0;
    server.use(
      http.delete('*/me/club-registration', () => {
        deleteRequestCount += 1;
        summaryResponse = null;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    const confirmButton = within(dialog).getByRole('button', { name: '신청 취소' });

    // 버튼의 disabled 는 다시 그린 뒤에 걸린다 — 그 전에 두 번 누른다.
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    expect(await screen.findByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    expect(deleteRequestCount).toBe(1);
  });

  it('새 신청을 취소했는데 예전에 승인된 신청이 있으면, 그 승인 현황으로 바뀌고 제목으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    showRegistration('PENDING_APPROVAL');
    server.use(
      http.delete('*/me/club-registration', () => {
        // 최근 신청이 지워지면 요약은 그 앞의 승인된 신청을 가리킨다.
        summaryResponse = summaryOf('ACTIVE', { registrationId: 4, clubId: 70, clubName: '옛 동아리' });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await user.click(within(card).getByRole('button', { name: '신청 취소' }));
    const dialog = await screen.findByRole('dialog', { name: '등록 신청을 취소할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '신청 취소' }));

    const approvedCard = await screen.findByRole('region', { name: '옛 동아리' });
    expect(within(approvedCard).getByText('승인')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '동아리 등록 신청' })).toHaveFocus());
    expect(detailRequestCount).toBe(0);
  });
});

describe('ClubRegistrationPage — 다시 신청·다른 동아리 신청', () => {
  // 제목 글은 화면(신청서/현황)에 따라 다르다 — 요소는 하나라 수준으로 찾는다.
  const pageHeading = () => screen.getByRole('heading', { level: 1 });

  async function openReapply(user: ReturnType<typeof userEvent.setup>) {
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    const reapplyButton = within(card).getByRole('button', { name: '고쳐서 다시 신청' });
    await waitFor(() => expect(reapplyButton).toBeEnabled());
    await user.click(reapplyButton);
  }

  it('반려된 신청을 불러오면 명단·임원까지 채운 신청서가 맨 위·제목 포커스로 열리고, 동의만 다시 하면 보낼 수 있다', async () => {
    const user = userEvent.setup();
    showRegistration('REJECTED');
    renderPage();
    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    expect(await screen.findByText('적어 둔 내용은 그대로 불러와요.')).toBeInTheDocument();
    await openReapply(user);

    expect(await screen.findByRole('textbox', { name: /^동아리 이름/ })).toHaveValue('두잉 코딩');
    expect(pageHeading()).toHaveFocus();
    expect(pageHeading()).toHaveTextContent('우리 동아리를 두잉에 올려 보세요');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    expect(screen.getByText(/반려된 신청 내용을 불러왔어요/)).toBeInTheDocument();
    expect(screen.getByLabelText('2번째 회원 이름')).toHaveValue('회원2');
    expect(screen.getByRole('combobox', { name: /^부회장/ })).toHaveDisplayValue('2. 회원2 · 20260002');
    expect(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ })).not.toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /제공하는 데 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /미리 알렸/ }));
    await user.click(screen.getByRole('button', { name: '신청서 제출' }));
    const dialog = await screen.findByRole('dialog', { name: '총동연에 신청서를 보낼까요?' });
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    expect(submittedBodies[0]).toMatchObject({ name: '두잉 코딩', centralClub: true, privacyConsent: true, provisionConsent: true, noticeConsent: true });
    expect(submittedBodies[0]).toHaveProperty('members.length', 25);
    expect(submittedBodies[0]).toHaveProperty('members.1.officerRole', 'VICE_LEADER');
  }, 30_000);

  it('명단이 파기된 반려 신청은 명단 없이(본인 행만) 열고 다시 적어 달라고 알린다', async () => {
    const user = userEvent.setup();
    // 서버는 파기 뒤에도 저장해 둔 승낙 값(true 일 수 있다)을 그대로 준다.
    showRegistration('REJECTED', { members: null, advisor: null, advisorConsentConfirmed: true, purged: true });
    renderPage();
    // 불러올 명단이 없으면 '그대로 불러와요'라고 하지 않는다.
    expect(
      await screen.findByText('명단·지도교수 정보는 보관 기간이 지나 파기됐어요. 나머지 내용만 불러와요.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('적어 둔 내용은 그대로 불러와요.')).toBeNull();
    await openReapply(user);

    expect(await screen.findByText('보관 기간이 지나 명단·지도교수 정보는 파기됐어요. 다시 적어 주세요.')).toBeInTheDocument();
    // 1행(본인)은 입력칸 없이 글자로 보인다.
    expect(screen.getByText('본인 · 회장')).toBeInTheDocument();
    expect(screen.queryByLabelText('2번째 회원 이름')).toBeNull();
    // 지도교수가 파기돼 없으면 승낙 표시도 옮기지 않는다.
    expect(screen.getByRole('checkbox', { name: /지도교수님께 지도를 맡아/ })).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: /^성함/ })).toHaveValue('');
  }, 20_000);

  it('승인된 신청이 있어도 다른 동아리를 빈 신청서로 신청할 수 있고, 현황으로 돌아갈 때도 제목으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    showRegistration('ACTIVE');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });

    await user.click(within(card).getByRole('button', { name: '다른 동아리 신청' }));
    expect(await screen.findByRole('textbox', { name: /^동아리 이름/ })).toHaveValue('');
    expect(pageHeading()).toHaveFocus();
    expect(screen.queryByText(/반려된 신청 내용을 불러왔어요/)).toBeNull();

    await user.click(screen.getByRole('button', { name: '신청 현황으로' }));
    expect(await screen.findByRole('region', { name: '두잉 코딩' })).toBeInTheDocument();
    expect(pageHeading()).toHaveFocus();
    expect(pageHeading()).toHaveTextContent('동아리 등록 신청');
  }, 20_000);

  it('적은 내용이 있으면 현황으로 돌아가기 전에 한 번 묻는다', async () => {
    const user = userEvent.setup();
    showRegistration('INACTIVE');
    renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await user.click(within(card).getByRole('button', { name: '다른 동아리 신청' }));
    await user.type(await screen.findByRole('textbox', { name: /^동아리 이름/ }), '새 동아리');

    await user.click(screen.getByRole('button', { name: '신청 현황으로' }));
    const dialog = await screen.findByRole('dialog', { name: '적은 내용이 사라져요' });
    await user.click(within(dialog).getByRole('button', { name: '돌아가기' }));

    // 화면 전환은 확인 창이 닫힌 뒤(닫힘 포커스 복귀 시점, setTimeout)에 일어난다 — 창이 열린 채 바꾸면 포커스가 body 로 빠진다.
    expect(await screen.findByRole('region', { name: '두잉 코딩' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(pageHeading()).toHaveFocus());
  }, 20_000);

  it('다시 신청을 열면 명단을 복호화한 상세 캐시를 남기지 않는다', async () => {
    const user = userEvent.setup();
    showRegistration('REJECTED');
    const queryClient = renderPage();
    await openReapply(user);

    expect(await screen.findByRole('textbox', { name: /^동아리 이름/ })).toHaveValue('두잉 코딩');
    // 신청서는 연 순간의 내용으로 한 번만 채운다 — 상세 조회를 보는 화면(현황)이 사라지면 캐시도 바로 버린다(gcTime 0).
    await waitFor(() => expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)).toBeUndefined());
    expect(detailRequestCount).toBe(1);
  }, 20_000);

  it('성공 뒤 상세 요청 수가 늘지 않는다 — 다시 신청을 보내고 현황으로 돌아와도 명단을 다시 복호화하지 않는다', async () => {
    const user = userEvent.setup();
    showRegistration('REJECTED');
    renderPage();
    await openReapply(user);
    await screen.findByRole('textbox', { name: /^동아리 이름/ });

    await user.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /제공하는 데 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /미리 알렸/ }));
    await user.click(screen.getByRole('button', { name: '신청서 제출' }));
    const dialog = await screen.findByRole('dialog', { name: '총동연에 신청서를 보낼까요?' });
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));
    await screen.findByRole('heading', { name: '등록 신청을 보냈어요' });
    await user.click(screen.getByRole('button', { name: '신청 현황 보기' }));

    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    expect(await within(card).findByText('심사 중')).toBeInTheDocument();
    expect(detailRequestCount).toBe(1);
  }, 30_000);

  it('처음 신청서를 보내다 실패했는데 서버는 받았으면(재조회가 심사 중), 현황으로 바뀌며 페이지 제목으로 포커스가 간다', async () => {
    // 시간 초과처럼 응답은 실패했지만 서버는 커밋한 경우 — 제출 훅의 재조회가 '심사 중'을 받아 신청서가 완료 화면 없이 현황으로 바뀐다.
    const user = userEvent.setup();
    summaryResponse = null;
    server.use(
      http.post('*/club-registrations', () => {
        summaryResponse = summaryOf('PENDING_APPROVAL');
        return HttpResponse.json({ ok: false, data: null, message: '잠시 후 다시 시도해 주세요.' }, { status: 500 });
      }),
    );
    renderPage();
    await user.type(await screen.findByRole('textbox', { name: /^동아리 이름/ }), '두잉 코딩');
    await user.click(screen.getByRole('radio', { name: '학술' }));
    await user.type(screen.getByRole('textbox', { name: /^한 줄 소개/ }), '코드로 함께 자라요');
    await user.type(screen.getByRole('textbox', { name: /^어떤 활동을 하나요/ }), '매주 모여 코드를 써요');
    await user.click(screen.getByRole('radio', { name: /단과대 동아리/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: /^단과대학/ }), 'IT_ENGINEERING');
    await user.type(screen.getByRole('textbox', { name: /^회원 수/ }), '12');
    await user.click(screen.getByRole('checkbox', { name: /개인정보 수집·이용에 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /제공하는 데 동의해요/ }));
    await user.click(screen.getByRole('checkbox', { name: /미리 알렸/ }));
    const scrollToSpy = vi.spyOn(window, 'scrollTo');

    await user.click(screen.getByRole('button', { name: '신청서 제출' }));
    const dialog = await screen.findByRole('dialog', { name: '총동연에 신청서를 보낼까요?' });
    await user.click(within(dialog).getByRole('button', { name: '보내기' }));

    expect(await screen.findByRole('region', { name: '두잉 코딩' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // 확인 창의 닫힘 포커스 복귀(setTimeout)가 지난 뒤에도 제목에 남아 있는지 본다.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(pageHeading()).toHaveFocus());
    expect(pageHeading()).toHaveTextContent('동아리 등록 신청');
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  }, 30_000);

  it('현황에서 연 신청서에 적던 값은 그 뒤에 여는 빈 신청서로 이어지지 않는다', async () => {
    const user = userEvent.setup();
    showRegistration('ACTIVE');
    const queryClient = renderPage();
    const card = await screen.findByRole('region', { name: '두잉 코딩' });
    await user.click(within(card).getByRole('button', { name: '다른 동아리 신청' }));
    await user.type(await screen.findByRole('textbox', { name: /^동아리 이름/ }), '새 동아리');

    // 그 사이 요약이 비었다(예: 승인 건이 정리됨) — 현황으로 돌아가면 처음 신청서가 같은 자리에 그려진다.
    summaryResponse = null;
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: clubRegistrationQueryKeys.mine });
    });
    await user.click(screen.getByRole('button', { name: '신청 현황으로' }));
    const dialog = await screen.findByRole('dialog', { name: '적은 내용이 사라져요' });
    await user.click(within(dialog).getByRole('button', { name: '돌아가기' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: '신청 현황으로' })).toBeNull());
    expect(screen.getByRole('textbox', { name: /^동아리 이름/ })).toHaveValue('');
  }, 20_000);
});
