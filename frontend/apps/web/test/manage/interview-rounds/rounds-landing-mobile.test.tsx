import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { InterviewRoundsLanding } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/_pages/InterviewRoundsLanding';

/** 면접 관리의 모바일(768px 미만) 모양 — 이름 문단·카드 링크·버튼은 헤더 하나로. 데스크탑은 rounds-landing.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const ROUNDS_PATH = '/manage/clubs/1/recruitments/10/interview/rounds';

const round = (roundId: number, overrides: object) => ({
  roundId,
  title: `${roundId}차 면접`,
  status: 'COLLECTING',
  availabilityDeadline: '2027-01-03T18:00:00',
  location: null,
  totalMemberCount: 6,
  respondedMemberCount: 3,
  ...overrides,
});
let rounds: object[] = [];
let candidateNames: string[] = [];

const server = setupServer(
  http.get('*/recruitments/10/interview-rounds', () => json(rounds)),
  http.get('*/recruitments/10/interview-round-candidates', () =>
    json(
      candidateNames.map((userName, index) => ({
        applicationId: index + 1, userId: index + 1, userName, studentId: `2026910${index}`,
        college: 'IT_ENGINEERING', major: '컴퓨터정보공학부', grade: 'FRESHMAN',
        status: 'INTERVIEW_PENDING', submittedAt: '2026-12-20T10:00:00',
      })),
    ),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  rounds = [];
  candidateNames = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function renderLanding() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <InterviewRoundsLanding clubId={1} recruitmentId={10} />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('면접 관리 — 모바일', () => {
  it('대기열은 앞의 다섯 명을 한 문단으로 잇고 나머지는 수로 줄인다', async () => {
    candidateNames = ['정하늘', '이준호', '박서연', '최유진', '한도윤', '오세훈', '윤지아'];
    renderLanding();
    expect(await screen.findByText('정하늘, 이준호, 박서연, 최유진, 한도윤 외 2명')).toBeInTheDocument();
    expect(screen.getByText('7명')).toBeInTheDocument();
  });

  it('이름이 같은 지원자가 있으면 그 이름에만 학번을 붙인다', async () => {
    candidateNames = ['김민수', '정하늘', '김민수'];
    renderLanding();
    expect(await screen.findByText('김민수(20269100), 정하늘, 김민수(20269102)')).toBeInTheDocument();
  });

  it('라운드가 없어도 본문에 새 라운드로 가는 버튼을 두지 않는다 — 콘솔 헤더에 있다', async () => {
    renderLanding();
    expect(await screen.findByText('아직 면접 라운드가 없습니다')).toBeInTheDocument();
    expect(await screen.findByText('대기 중인 지원자가 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /라운드/ })).not.toBeInTheDocument();
  });

  it('진행 중인 라운드는 카드 전체가 현황으로 가는 링크다', async () => {
    rounds = [round(2, {}), round(3, { availabilityDeadline: null, status: 'ASSIGNING' })];
    renderLanding();
    const card = await screen.findByRole('link', { name: '2차 면접 응답 수집 중 응답 3 / 6명 마감 2027.01.03 18:00' });
    expect(card).toHaveAttribute('href', `${ROUNDS_PATH}/2`);
    expect(card.querySelector('[style]')).toHaveStyle({ width: '50%' });
    expect(within(screen.getByRole('link', { name: /^3차 면접/ })).getByText('마감 미정')).toBeInTheDocument();
  });

  it('작성 중인 라운드는 할 일만 버튼으로 두고, 인원이 0명이면 정리하기다', async () => {
    rounds = [
      round(4, { status: 'DRAFT', respondedMemberCount: 0 }),
      round(5, { status: 'DRAFT', totalMemberCount: 0, respondedMemberCount: 0 }),
    ];
    renderLanding();
    expect(await screen.findByRole('link', { name: '이어서 작성' })).toHaveAttribute('href', `${ROUNDS_PATH}/new`);
    expect(screen.getByRole('link', { name: '정리하기' })).toHaveAttribute('href', `${ROUNDS_PATH}/new`);
    expect(screen.queryByRole('link', { name: /차 면접/ })).not.toBeInTheDocument();
    // 인원이 0명이어도 막대 너비가 깨지지 않는다.
    expect(screen.getByText('5차 면접').closest('.card')?.querySelector('[style]')).toHaveStyle({ width: '0%' });
  });
});
