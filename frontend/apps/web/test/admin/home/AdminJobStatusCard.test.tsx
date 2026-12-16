import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminJobStatus, AdminJobStatuses } from '@duing/types';

const mockJobStatuses = vi.fn();
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useAdminJobStatusesQuery: () => mockJobStatuses(),
}));

import { AdminJobStatusCard } from '@/app/admin/_components/home/AdminJobStatusCard';
import { renderWithQueryClient } from '../../shared/renderWithQueryClient';

const JOB_KEYS = [
  'RECRUITMENT_AUTO_CLOSE',
  'APPLICATION_PENDING_REMINDER',
  'FACILITY_RESERVATION_CRAWL',
  'FACILITY_BOOKING_MATCHING',
  'FEDERATION_INQUIRY_PURGE',
  'CLUB_REGISTRATION_PURGE',
];

function healthyStatus(job: string): AdminJobStatus {
  const finishedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  return { job, health: 'OK', lastFinishedAt: finishedAt, lastSucceededAt: finishedAt, lastOutcome: 'SUCCESS', resultCount: 0, failedCount: 0 };
}

function statusesWith(overrides: Record<string, Partial<AdminJobStatus>>): AdminJobStatuses {
  return { jobs: JOB_KEYS.map((job) => ({ ...healthyStatus(job), ...overrides[job] })) };
}

const loaded = (data: unknown, dataUpdatedAt = Date.now()) => ({ data, isError: false, dataUpdatedAt });
const failed = () => ({ data: undefined, isError: true });
const loading = () => ({ data: undefined, isError: false });

beforeEach(() => {
  vi.clearAllMocks();
  mockJobStatuses.mockReturnValue(loaded(statusesWith({})));
});

describe('AdminJobStatusCard', () => {
  it('모두 정상이면 정상 문장과 작업 여섯 줄을 보이고, 배지·연락 경로는 숨긴다', () => {
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByRole('heading', { name: '자동 작업' })).toBeInTheDocument();
    expect(screen.getByText('모두 제때 돌고 있어요')).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(6);
    for (const name of ['모집 자동 마감', '미처리 지원 리마인더', '학교 시설 예약 수집', '학교 반영 확인', '문의 보관 기간 파기', '등록 신청 명단 파기']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.queryByText(/^확인 필요/)).toBeNull();
    expect(screen.queryByText('두잉 담당자에게 알려 주세요')).toBeNull();
    // 평소 카드에는 링크가 하나도 없다 — 링크 이름이 바뀌어도 이 확인이 공허해지지 않게 개수로 본다
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('경고가 있으면 개수·배지·안내와 연락 경로 셋을 보이고, 그 줄에만 업무 영향과 직접 할 일을 붙인다', () => {
    mockJobStatuses.mockReturnValue(
      loaded(statusesWith({ FACILITY_BOOKING_MATCHING: { health: 'OVERDUE' } })),
    );
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByText('확인이 필요한 자동 작업이 1개 있어요')).toBeInTheDocument();
    expect(screen.getByText('확인 필요 1')).toBeInTheDocument();
    expect(screen.getByText('두잉 담당자에게 알려 주세요')).toBeInTheDocument();
    expect(screen.getByText('늦음')).toBeInTheDocument();
    expect(screen.getByText('학교 반영 대기가 자동으로 줄지 않아요')).toBeInTheDocument();
    expect(screen.getByText('시설 예약 관리에서 직접 확정할 수 있어요')).toBeInTheDocument();
    expect(screen.queryByText('시설 예약 현황이 최신이 아닐 수 있어요')).toBeNull();

    const kakao = screen.getByRole('link', { name: '두잉팀 카카오 문의 (새 창)' });
    expect(kakao).toHaveAttribute('href', 'https://open.kakao.com/o/s6JruOzi');
    expect(kakao).toHaveAttribute('target', '_blank');
    expect(kakao).toHaveAttribute('rel', 'noopener noreferrer');
    // 메일 주소는 화면 글자로 보인다(메일 앱이 없는 PC 에서도 옮겨 적을 수 있게)
    expect(screen.getByRole('link', { name: 'duing.official@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:duing.official@gmail.com',
    );
    expect(screen.getByRole('link', { name: '1:1 문의' })).toHaveAttribute('href', '/me/inquiries/new');
  });

  it('꺼 둔 작업은 경고로 세지 않지만 꺼 둔 개수와 회색 업무 영향을 남긴다', () => {
    mockJobStatuses.mockReturnValue(
      loaded(statusesWith({ FEDERATION_INQUIRY_PURGE: { health: 'DISABLED' } })),
    );
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByText('모두 제때 돌고 있어요 · 꺼 둔 작업 1개')).toBeInTheDocument();
    expect(screen.getByText('꺼짐')).toBeInTheDocument();
    expect(screen.getByText('두잉 담당자가 꺼 두었어요')).toBeInTheDocument();
    expect(screen.getByText('삭제된 문의 내용이 보관 기간을 넘겨 남아 있을 수 있어요')).toBeInTheDocument();
    expect(screen.queryByText(/^확인 필요/)).toBeNull();
    expect(screen.queryByRole('link', { name: '1:1 문의' })).toBeNull();
  });

  it('상대 시각은 지금이 아니라 응답을 받은 시각(dataUpdatedAt) 기준이다', () => {
    const finishedAtMillis = Date.now() - 2 * 60 * 60 * 1000;
    const finishedAt = new Date(finishedAtMillis).toISOString();
    mockJobStatuses.mockReturnValue(
      loaded(
        statusesWith({ FACILITY_RESERVATION_CRAWL: { lastFinishedAt: finishedAt, lastSucceededAt: finishedAt } }),
        finishedAtMillis + 8 * 60 * 1000,
      ),
    );
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByText('8분 전 수집 성공')).toBeInTheDocument();
  });

  it('모르는 작업 키는 그리지 않고 경고 수에서도 뺀다', () => {
    const statuses = statusesWith({});
    mockJobStatuses.mockReturnValue(
      loaded({ jobs: [...statuses.jobs, { ...healthyStatus('RETIRED_JOB'), health: 'FAILED' }] }),
    );
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('모두 제때 돌고 있어요')).toBeInTheDocument();
  });

  it('이 작업을 모르는 옛 백엔드가 다섯 개만 보내면 다섯 줄을 그대로 그린다', () => {
    const statuses = statusesWith({});
    mockJobStatuses.mockReturnValue(
      loaded({ jobs: statuses.jobs.filter((jobStatus) => jobStatus.job !== 'CLUB_REGISTRATION_PURGE') }),
    );
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByText('등록 신청 명단 파기')).toBeNull();
    expect(screen.getByText('모두 제때 돌고 있어요')).toBeInTheDocument();
  });

  it('받는 중이면 공용 로딩, 실패면 공용 실패 문구다', () => {
    mockJobStatuses.mockReturnValue(loading());
    const { unmount } = renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
    unmount();

    mockJobStatuses.mockReturnValue(failed());
    renderWithQueryClient(<AdminJobStatusCard />);
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
  });

  it('연락 링크는 터치 높이 44px(min-h-11)이고 키보드 포커스 링(ring-ink)이 있다', () => {
    mockJobStatuses.mockReturnValue(loaded(statusesWith({ RECRUITMENT_AUTO_CLOSE: { health: 'FAILED', lastOutcome: 'FAILED' } })));
    renderWithQueryClient(<AdminJobStatusCard />);
    for (const name of ['두잉팀 카카오 문의 (새 창)', 'duing.official@gmail.com', '1:1 문의']) {
      expect(screen.getByRole('link', { name })).toHaveClass('min-h-11', 'focus-visible:ring-2', 'focus-visible:ring-ink');
    }
  });
});
