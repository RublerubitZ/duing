import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';
import type { ClubDetail, RecruitmentDetail } from '@duing/types';

import { ApplyClubCard } from '@/app/apply/[recruitmentId]/_components/ApplyClubCard';
import { applyClubDetail } from './apply-club.data';

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

function makeRecruitment(overrides: Partial<RecruitmentDetail> = {}): RecruitmentDetail {
  return {
    id: 42,
    clubId: 1,
    clubName: '테스트 동아리',
    title: '테스트 모집',
    startDate: '2099-01-01',
    endDate: null,
    capacity: 10,
    status: 'OPEN',
    displayStatus: 'OPEN',
    effectivelyOpen: true,
    applicationMode: 'SELF',
    externalFormUrl: null,
    useInterview: false,
    targetRole: 'MEMBER',
    closedAt: null,
    content: null,
    questions: [],
    questionItems: [],
    interviewStartDate: null,
    interviewEndDate: null,
    showApplicantCount: false,
    applicantCount: null,
    interviewAvailabilityDeadline: null,
    ...overrides,
  };
}

function renderCard(recruitment: RecruitmentDetail, { isClosed = false }: { isClosed?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }
  return { ...render(<ApplyClubCard recruitment={recruitment} isClosed={isClosed} />, { wrapper: Wrapper }), queryClient };
}

function clubDetailHandler(status = 200, club: ClubDetail = applyClubDetail) {
  return http.get('*/clubs/1', () =>
    status === 200
      ? HttpResponse.json({ ok: true, data: club, message: null })
      : HttpResponse.json({ ok: false, data: null, message: '오류' }, { status }),
  );
}

describe('ApplyClubCard', () => {
  it('동아리 상세가 오면 분류·소속 줄을 보여 주고, 모집 제목이 h1 이다', async () => {
    server.use(clubDetailHandler());
    renderCard(makeRecruitment());

    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(within(card).getByRole('heading', { level: 1, name: '테스트 모집' })).toBeInTheDocument();
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(within(card).getByText('테스트 동아리')).toBeInTheDocument();
  });

  it('동아리 상세를 받는 동안에도 소속 줄 자리를 두고 보조기술에서 숨긴다 — 받으면 같은 자리에 글이 들어가고 숨김이 풀린다', async () => {
    let releaseClubDetail: () => void = () => {};
    const clubDetailGate = new Promise<void>((resolve) => {
      releaseClubDetail = resolve;
    });
    server.use(
      http.get('*/clubs/1', async () => {
        await clubDetailGate;
        return HttpResponse.json({ ok: true, data: applyClubDetail, message: null });
      }),
    );
    renderCard(makeRecruitment());

    const card = screen.getByRole('region', { name: '테스트 모집' });
    const affiliationSlot = within(card).getByText('테스트 동아리').nextElementSibling;
    expect(affiliationSlot).toHaveAttribute('aria-hidden', 'true');
    expect(affiliationSlot?.textContent?.trim()).toBe('');

    releaseClubDetail();
    expect(await within(card).findByText('취미 · 중앙동아리')).toBe(affiliationSlot);
    expect(affiliationSlot).not.toHaveAttribute('aria-hidden');
  });

  it('동아리 상세가 실패해도 이름·이니셜·모집 정보는 그린다', async () => {
    server.use(clubDetailHandler(500));
    const { queryClient } = renderCard(makeRecruitment());

    // 받는 중 화면이 아니라 실패가 확정된 뒤의 화면을 본다(ky·RQ 재시도 0 이라 바로 끝난다).
    await waitFor(() => expect(queryClient.getQueryState(clubQueryKeys.detail(1))?.status).toBe('error'));
    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(within(card).getByText('테스트 동아리')).toBeInTheDocument();
    expect(within(card).getByText('테')).toBeInTheDocument();
    expect(within(card).getByText('상시모집')).toBeInTheDocument();
    expect(within(card).queryByText(/중앙동아리/)).not.toBeInTheDocument();
  });

  it('마감일이 있으면 날짜와 D-day 를, 면접 기간이 있으면 면접 줄을, 정원을 보여 준다', async () => {
    server.use(clubDetailHandler());
    renderCard(
      makeRecruitment({
        endDate: '2099-12-31',
        useInterview: true,
        interviewStartDate: '2099-12-20',
        interviewEndDate: '2099-12-21',
        capacity: 15,
      }),
    );

    const card = screen.getByRole('region', { name: '테스트 모집' });
    // 상세 요청이 끝날 때까지 기다려 테스트 뒤에 요청이 떠 있지 않게 한다.
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(within(card).getByText('12월 31일 (목)')).toBeInTheDocument();
    expect(await within(card).findByText(/^D-\d+$/)).toBeInTheDocument();
    expect(within(card).getByText('면접')).toBeInTheDocument();
    expect(within(card).getByText('12월 20일 ~ 12월 21일')).toBeInTheDocument();
    expect(within(card).getByText('모집 인원')).toBeInTheDocument();
    expect(within(card).getByText('15명')).toBeInTheDocument();
  });

  it('면접을 쓰지 않거나 기간이 없으면 면접 줄이 없다', async () => {
    server.use(clubDetailHandler());
    renderCard(makeRecruitment({ useInterview: true, interviewStartDate: null }));

    // 상세 요청이 끝날 때까지 기다려 테스트 뒤에 요청이 떠 있지 않게 한다.
    expect(await screen.findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(screen.queryByText('면접')).not.toBeInTheDocument();
  });

  it('동아리 로고가 있으면 이니셜 대신 로고 이미지를 그린다', async () => {
    const logoUrl = 'https://files.duings.com/club/logo/apply-test.png';
    server.use(
      http.get('*/clubs/1', () =>
        HttpResponse.json({ ok: true, data: { ...applyClubDetail, logoUrl }, message: null }),
      ),
    );
    const { container } = renderCard(makeRecruitment());

    await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', logoUrl));
    expect(screen.queryByText('테')).not.toBeInTheDocument();
  });

  it('면접을 쓰지 않으면 면접 날짜가 있어도 면접 줄이 없다', async () => {
    server.use(clubDetailHandler());
    renderCard(makeRecruitment({ useInterview: false, interviewStartDate: '2099-12-20', interviewEndDate: '2099-12-21' }));

    expect(await screen.findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(screen.queryByText('면접')).not.toBeInTheDocument();
  });

  it('중앙동아리가 아니면 소속 줄에 학과를 쓴다', async () => {
    server.use(clubDetailHandler(200, { ...applyClubDetail, centralClub: false, department: '컴퓨터공학과' }));
    renderCard(makeRecruitment());

    expect(await screen.findByText('취미 · 컴퓨터공학과')).toBeInTheDocument();
  });

  it('마감일이 지났으면 날짜만 두고 D-day 알약을 숨긴다', async () => {
    server.use(clubDetailHandler());
    renderCard(makeRecruitment({ endDate: '2020-01-01' }));

    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(within(card).getByText('1월 1일 (수)')).toBeInTheDocument();
    expect(within(card).queryByText(/^D[-+]/)).not.toBeInTheDocument();
  });

  it('마감 당일은 D-day 로 표기한다', async () => {
    // Date 만 가짜로 — KST 정오(UTC 03:00)에 고정해 자정 경계를 피한다. MSW·React Query 타이머는 진짜로 둔다.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2099-06-15T03:00:00Z'));
    server.use(clubDetailHandler());
    renderCard(makeRecruitment({ endDate: '2099-06-15' }));

    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(within(card).getByText('D-day')).toBeInTheDocument();
  });

  it('작성 중 마감되면(isClosed) 마감일이 남아도 D-day 알약을 숨긴다', async () => {
    server.use(clubDetailHandler());
    renderCard(makeRecruitment({ endDate: '2099-12-31' }), { isClosed: true });

    const card = screen.getByRole('region', { name: '테스트 모집' });
    expect(await within(card).findByText('취미 · 중앙동아리')).toBeInTheDocument();
    expect(within(card).getByText('12월 31일 (목)')).toBeInTheDocument();
    expect(within(card).queryByText(/^D-/)).not.toBeInTheDocument();
  });
});
