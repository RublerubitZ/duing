import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { ApplicantInterviewScheduled, MyApplicationDetail } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ApplyDetailModal } from '@/app/me/applications/_components/ApplyDetailModal';
import type { App } from '@/app/me/applications/_constants/data';

import { stubViewport } from '../../shared/mobileViewport';

const downloadTextFile = vi.fn();
vi.mock('@/app/_lib/downloadFile', () => ({
  downloadTextFile: (...args: unknown[]) => downloadTextFile(...args),
}));

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const app: App = {
  id: '42',
  name: '코드브루',
  cat: '학술',
  tag: '2027 겨울 신입 부원 모집',
  appliedDate: '2026.12.20',
  appliedAt: '2026.12.20 (일) 10:00',
  division: '-',
  department: '-',
  files: [],
  memo: '',
  steps: [],
  status: 'interview-scheduled',
  right: null,
  logo: { kind: 'wordmark', text: '코', bg: '#2A3828', fg: '#E8EEE8' },
};
const baseDetail: MyApplicationDetail = {
  id: 42,
  recruitmentId: 7,
  recruitmentTitle: '2027 겨울 신입 부원 모집',
  recruitmentStatus: 'OPEN',
  clubId: 3,
  clubName: '코드브루',
  questions: [],
  answers: [],
  status: 'INTERVIEW_PENDING',
  interview: null,
  submittedAt: '2026-12-20T01:00:00Z',
  interviewAvailabilityCount: 1,
  availabilityDeadline: null,
  useInterview: true,
};
const SCHEDULED: ApplicantInterviewScheduled = {
  startTime: '2027-01-05T18:00:00',
  endTime: '2027-01-05T18:30:00',
  location: '공학관 2201호',
};

function renderDetail(scheduled: Partial<ApplicantInterviewScheduled> = {}, detail: Partial<MyApplicationDetail> = {}) {
  server.use(
    http.get('*/applications/42/interview', () =>
      HttpResponse.json({
        ok: true,
        data: {
          phase: 'SCHEDULED',
          availabilityDeadline: null,
          slots: null,
          myAlternativeText: null,
          scheduledInterview: { ...SCHEDULED, ...scheduled },
        },
        message: null,
      }),
    ),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>
  );
  render(<ApplyDetailModal app={app} detail={{ ...baseDetail, ...detail }} onClose={vi.fn()} />, { wrapper });
}
const findHero = () => screen.findByRole('region', { name: /1월 5일 화요일/ });
const queryHero = () => screen.queryByRole('region', { name: /1월 5일 화요일/ });
const setNow = (kst: string) => vi.setSystemTime(new Date(`${kst}+09:00`));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  stubViewport(true);
  downloadTextFile.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  server.resetHandlers();
});
afterAll(() => server.close());

describe('확정된 지원 — 모바일 일정 카드', () => {
  it('요일까지 적은 날짜·오후 시각·길이·장소·남은 날을 맨 위에 보이고, 아래 면접 안내 카드는 겹치지 않게 뺀다', async () => {
    renderDetail();
    const hero = await findHero();
    expect(hero).toHaveTextContent('일정 확정');
    expect(hero).toHaveTextContent('1월 5일 화요일');
    expect(hero).toHaveTextContent('오후 6:00');
    expect(hero).toHaveTextContent('30분 · 공학관 2201호');
    expect(hero).toHaveTextContent('7일 남음');
    expect(screen.getByRole('dialog').querySelectorAll('section')[0]).toBe(hero);
    expect(screen.queryByRole('heading', { name: '면접 안내' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '동아리 연락처 보기' })).toHaveAttribute('href', '/clubs/3');
  });

  it('오전 면접은 오전으로, 장소가 없으면 장소 미정으로 적는다', async () => {
    renderDetail({ startTime: '2027-01-05T09:30:00', endTime: '2027-01-05T10:15:00', location: null });
    const hero = await findHero();
    expect(hero).toHaveTextContent('오전 9:30');
    expect(hero).toHaveTextContent('45분 · 장소 미정');
  });

  it('당일은 "오늘"이다', async () => {
    setNow('2027-01-05T00:10:00');
    renderDetail();
    const hero = await findHero();
    expect(hero).toHaveTextContent('오늘');
    expect(hero).not.toHaveTextContent('남음');
  });

  it('면접이 끝났으면 남은 날·캘린더 넣기·못 갈 때 안내를 그리지 않는다', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) KAKAOTALK 10.8.0');
    setNow('2027-01-05T18:30:00');
    renderDetail();
    const hero = await findHero();
    expect(hero).toHaveTextContent('30분 · 공학관 2201호');
    expect(hero).not.toHaveTextContent('오늘');
    expect(hero).not.toHaveTextContent('남음');
    expect(hero).not.toHaveTextContent('못 가게 됐나요?');
    expect(hero).not.toHaveTextContent('카카오톡');
    expect(screen.queryByRole('button', { name: '내 캘린더에 넣기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '동아리 연락처 보기' })).not.toBeInTheDocument();
  });

  it.each<[string, Partial<MyApplicationDetail>]>([
    ['결과 없이 마감된 지원', { recruitmentStatus: 'CLOSED' }],
    ['면접을 끈 모집', { useInterview: false }],
  ])('%s에는 그리지 않는다', async (_case, detail) => {
    renderDetail({}, detail);
    // 조회가 끝날 시간을 준다 — 꺼진 조회면 요청 자체가 없다.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(queryHero()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '내 캘린더에 넣기' })).not.toBeInTheDocument();
  });

  it('캘린더 버튼은 이 면접의 ics 파일을 내려준다', async () => {
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: '내 캘린더에 넣기' }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    expect(downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/\.ics$/),
      expect.stringContaining('DTSTART:20270105T090000Z'),
      'text/calendar;charset=utf-8',
    );
    expect(screen.queryByText(/카카오톡에서 열었다면/)).not.toBeInTheDocument();
  });

  it('카카오톡 안 브라우저면 다른 브라우저에서 누르라고 안내한다', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) KAKAOTALK 10.8.0');
    renderDetail();
    expect(await screen.findByText('카카오톡에서 열었다면 사파리나 크롬에서 눌러 주세요')).toBeInTheDocument();
  });

  it('PC 는 일정 카드 없이 면접 안내 카드 그대로다', async () => {
    stubViewport(false);
    renderDetail();
    expect(await screen.findByRole('heading', { name: '면접 안내' })).toBeInTheDocument();
    expect(screen.getByText('1월 5일 18:00 ~ 18:30')).toBeInTheDocument();
    expect(queryHero()).not.toBeInTheDocument();
  });
});
