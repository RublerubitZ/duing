import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';
import type { RecruitmentDetail } from '@duing/types';

import { ApplyClubCard } from '@/app/apply/[recruitmentId]/_components/ApplyClubCard';
import { applyClubDetail } from './apply-club.data';

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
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

function renderCard(recruitment: RecruitmentDetail) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }
  return { ...render(<ApplyClubCard recruitment={recruitment} />, { wrapper: Wrapper }), queryClient };
}

function clubDetailHandler(status = 200) {
  return http.get('*/clubs/1', () =>
    status === 200
      ? HttpResponse.json({ ok: true, data: applyClubDetail, message: null })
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
});
