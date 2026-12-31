import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { DashboardCard } from '@/components/dashboard/DashboardCard';
import { renderWithQueryClient } from '../shared/renderWithQueryClient';

describe('DashboardCard', () => {
  it('로딩 상태를 표시한다', () => {
    renderWithQueryClient(<DashboardCard title="처리 필요 업무" isLoading emptyText="없음"><div>내용</div></DashboardCard>);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByText('내용')).not.toBeInTheDocument();
  });

  it('빈 상태를 표시하고 푸터는 숨긴다', () => {
    renderWithQueryClient(<DashboardCard title="오늘 일정" isEmpty emptyText="오늘 일정이 없어요" footer={<p>전체 보기</p>}><div>내용</div></DashboardCard>);
    expect(screen.getByText('오늘 일정이 없어요')).toBeInTheDocument();
    expect(screen.queryByText('내용')).not.toBeInTheDocument();
    expect(screen.queryByText('전체 보기')).not.toBeInTheDocument();
  });

  it('정상 상태에서 children과 badge를 표시한다', () => {
    renderWithQueryClient(<DashboardCard title="처리 필요 업무" badge={<span>3</span>} emptyText="없음"><div>내용</div></DashboardCard>);
    expect(screen.getByText('처리 필요 업무')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('내용')).toBeInTheDocument();
  });

  it('조회에 실패해 비었으면 빈 문구·배지 대신 오류 안내를 표시하고 푸터는 남긴다', () => {
    renderWithQueryClient(
      <DashboardCard title="처리 필요 업무" badge={<span>0</span>} isError isEmpty emptyText="처리할 업무가 없어요" footer={<p>전체 보기</p>}>
        <div>내용</div>
      </DashboardCard>,
    );
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    // 카드 여러 장이 같은 쿼리로 함께 실패하므로 alert 로 연달아 낭독시키지 않는다
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('처리할 업무가 없어요')).not.toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.getByText('전체 보기')).toBeInTheDocument();
    expect(screen.queryByText('내용')).not.toBeInTheDocument();
  });

  it('조회 일부가 실패해도 받은 내용·배지·푸터는 두고 아래에 한 줄 안내를 붙인다', () => {
    renderWithQueryClient(
      <DashboardCard title="처리 필요 업무" badge={<span>3</span>} isError emptyText="없음" footer={<p>전체 보기</p>}>
        <div>내용</div>
      </DashboardCard>,
    );
    expect(screen.getByText('내용')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('전체 보기')).toBeInTheDocument();
    expect(screen.getByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).not.toBeInTheDocument();
  });

  it('로딩 중에는 오류 안내를 표시하지 않는다', () => {
    renderWithQueryClient(<DashboardCard title="오늘 일정" isLoading isError isEmpty emptyText="오늘 일정이 없어요"><div>내용</div></DashboardCard>);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).not.toBeInTheDocument();
    expect(screen.queryByText('일부 정보를 불러오지 못했어요.')).not.toBeInTheDocument();
  });

  it('로딩·빈 상태·정상 상태에는 다시 시도 버튼이 없다', () => {
    const { rerender } = renderWithQueryClient(<DashboardCard title="오늘 일정" isLoading emptyText="없음" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<DashboardCard title="오늘 일정" isEmpty emptyText="없음" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<DashboardCard title="오늘 일정" emptyText="없음"><div>내용</div></DashboardCard>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

/** 카드 훅처럼 쿼리 둘을 묶는 카드 — 일정 조회가 실패하고, 공지 조회는 받은 내용(없을 수도 있다)을 준다. */
function ScheduleCard({ fetchSchedule, fetchNotices }: { fetchSchedule: () => Promise<string[]>; fetchNotices: () => Promise<string[]> }) {
  const scheduleQuery = useQuery({ queryKey: ['test', 'schedule'], queryFn: fetchSchedule });
  const noticesQuery = useQuery({ queryKey: ['test', 'notices'], queryFn: fetchNotices });
  const items = [...(scheduleQuery.data ?? []), ...(noticesQuery.data ?? [])];
  return (
    <DashboardCard
      title="오늘 일정"
      isLoading={scheduleQuery.isLoading || noticesQuery.isLoading}
      isError={scheduleQuery.isError || noticesQuery.isError}
      isEmpty={items.length === 0}
      emptyText="오늘 일정이 없어요"
    >
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </DashboardCard>
  );
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('DashboardCard 다시 시도', () => {
  it('전부 실패하면 다시 시도 버튼이 보이고, 누르면 실패한 쿼리만 다시 부른다', async () => {
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockResolvedValue(['동아리 회의']);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    await userEvent.click(await screen.findByRole('button', { name: '오늘 일정 다시 시도' }));

    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
    expect(fetchSchedule).toHaveBeenCalledTimes(2);
    expect(fetchNotices).toHaveBeenCalledTimes(1);
  });

  it('일부만 실패하면 받은 내용 옆에 같은 버튼이 보이고, 누르면 실패한 쿼리만 다시 부른다', async () => {
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockResolvedValue(['동아리 회의']);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue(['정기 공지']);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByText('정기 공지')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '오늘 일정 다시 시도' }));

    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
    expect(fetchSchedule).toHaveBeenCalledTimes(2);
    expect(fetchNotices).toHaveBeenCalledTimes(1);
  });

  it.each([
    { branch: '전부 실패', notices: [], notice: '불러오지 못했어요. 잠시 후 다시 시도해 주세요.' },
    { branch: '일부 실패', notices: ['정기 공지'], notice: '일부 정보를 불러오지 못했어요.' },
  ])('$branch: 다시 받는 동안 로딩으로 바꾸지 않고 잠긴 버튼을 그대로 둔다', async ({ notices, notice }) => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue(notices);
    const { queryClient } = renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    const retryButton = await screen.findByRole('button', { name: '오늘 일정 다시 시도' });
    await userEvent.click(retryButton);

    // 데이터 없는 실패 쿼리는 재조회 시작 때 pending 으로 돌아가 부모가 isLoading 을 참으로 넘긴다
    await waitFor(() => expect(queryClient.getQueryState(['test', 'schedule'])?.status).toBe('pending'));
    expect(screen.queryByRole('status', { name: '불러오는 중' })).not.toBeInTheDocument();
    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveTextContent('다시 불러오는 중');
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');

    retryResponse.resolve(['동아리 회의']);
    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
  });

  it('다시 받는 동안 누름은 무시한다 — 받은 내용이 있어 재조회 중에도 실패 상태로 남는 쿼리도 다시 보내지 않는다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 재조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 전에 받은 일정이 있고 재조회만 실패했다 — 다시 받는 동안에도 status 가 error 로 남아 실패 쿼리 조건에 다시 걸린다
    queryClient.setQueryData(['test', 'schedule'], ['지난 일정']);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />, queryClient);

    const retryButton = await screen.findByRole('button', { name: '오늘 일정 다시 시도' });
    expect(screen.getByText('지난 일정')).toBeInTheDocument();
    await userEvent.click(retryButton);
    await waitFor(() => expect(queryClient.getQueryState(['test', 'schedule'])?.fetchStatus).toBe('fetching'));
    expect(queryClient.getQueryState(['test', 'schedule'])?.status).toBe('error');

    await userEvent.click(retryButton);
    expect(fetchSchedule).toHaveBeenCalledTimes(2);
    expect(retryButton).toBeInTheDocument();
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');

    retryResponse.resolve(['동아리 회의']);
    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
  });

  it('다른 카드의 버튼을 눌러도 이미 받는 중인 재조회를 취소하고 다시 보내지 않는다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 재조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 받은 내용이 있어 재조회 중에도 error 로 남는다 — 두 번째 카드의 버튼은 잠기지 않아 같은 쿼리를 다시 부른다
    queryClient.setQueryData(['test', 'schedule'], ['지난 일정']);
    renderWithQueryClient(
      <>
        <ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />
        <ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />
      </>,
      queryClient,
    );

    await waitFor(() => expect(screen.getAllByRole('button', { name: '오늘 일정 다시 시도' })).toHaveLength(2));
    const retryButtons = screen.getAllByRole('button', { name: '오늘 일정 다시 시도' });
    await userEvent.click(retryButtons[0]!);
    await waitFor(() => expect(queryClient.getQueryState(['test', 'schedule'])?.fetchStatus).toBe('fetching'));
    await userEvent.click(retryButtons[1]!);
    expect(fetchSchedule).toHaveBeenCalledTimes(2);

    retryResponse.resolve(['동아리 회의']);
    expect(await screen.findAllByText('동아리 회의')).toHaveLength(2);
  });

  it('다시 시도가 성공하면 버튼이 사라지고 포커스가 카드 제목으로 간다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    await userEvent.click(await screen.findByRole('button', { name: '오늘 일정 다시 시도' }));
    retryResponse.resolve(['동아리 회의']);

    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: '오늘 일정' })));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('다시 시도가 실패하면 버튼이 남고 포커스도 버튼에 남는다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    const retryButton = await screen.findByRole('button', { name: '오늘 일정 다시 시도' });
    await userEvent.click(retryButton);
    await screen.findByText('다시 불러오는 중');
    retryResponse.reject(new Error('일정 조회 다시 실패'));

    await waitFor(() => expect(retryButton).toHaveTextContent(/^다시 시도$/));
    expect(retryButton).not.toHaveAttribute('aria-disabled');
    expect(retryButton).toBeInTheDocument();
    expect(document.activeElement).toBe(retryButton);
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('다시 불러오지 못했어요.')).toHaveAttribute('aria-live', 'polite');
  });

  it('다시 받은 뒤 전부 실패가 일부 실패로 바뀌면 버튼이 새 자리에 그려지므로 포커스를 카드 제목으로 옮긴다', async () => {
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockResolvedValue(['동아리 회의']);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockRejectedValue(new Error('공지 조회 실패'));
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    await userEvent.click(await screen.findByRole('button', { name: '오늘 일정 다시 시도' }));

    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByText('동아리 회의')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: '오늘 일정' })));
    expect(screen.getByRole('button', { name: '오늘 일정 다시 시도' })).not.toHaveAttribute('aria-disabled');
    // 일부는 받았으니 "다시 불러오지 못했어요"라고 하지 않는다 — 제목으로 옮긴 뒤 일부 실패 문구가 이어진다.
    expect(screen.queryByText('다시 불러오지 못했어요.')).not.toBeInTheDocument();
  });

  it('일부 실패에서 눌러 또 실패해도 스크린리더에 알린다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi.fn<() => Promise<string[]>>().mockRejectedValueOnce(new Error('일정 조회 실패')).mockReturnValueOnce(retryResponse.promise);
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue(['공지']);
    renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);

    await userEvent.click(await screen.findByRole('button', { name: '오늘 일정 다시 시도' }));
    await screen.findByText('다시 불러오는 중');
    expect(screen.queryByText('다시 불러오지 못했어요.')).not.toBeInTheDocument();
    retryResponse.reject(new Error('일정 조회 다시 실패'));

    expect(await screen.findByText('다시 불러오지 못했어요.')).toHaveAttribute('aria-live', 'polite');
  });

  it('또 실패를 알린 뒤 성공했으면, 다음에 누르지 않은 재조회가 실패해도 옛 알림이 남아 있지 않다', async () => {
    const retryResponse = deferred<string[]>();
    const fetchSchedule = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error('일정 조회 실패'))
      .mockReturnValueOnce(retryResponse.promise)
      .mockResolvedValueOnce(['동아리 회의'])
      .mockRejectedValueOnce(new Error('자동 재조회 실패'));
    const fetchNotices = vi.fn<() => Promise<string[]>>().mockResolvedValue([]);
    const { queryClient } = renderWithQueryClient(<ScheduleCard fetchSchedule={fetchSchedule} fetchNotices={fetchNotices} />);
    const retryButton = await screen.findByRole('button', { name: '오늘 일정 다시 시도' });
    await userEvent.click(retryButton);
    await screen.findByText('다시 불러오는 중');
    retryResponse.reject(new Error('일정 조회 다시 실패'));
    await screen.findByText('다시 불러오지 못했어요.');
    await userEvent.click(retryButton);
    expect(await screen.findByText('동아리 회의')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    await act(() => queryClient.refetchQueries({ queryKey: ['test', 'schedule'] }));

    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByText('다시 불러오지 못했어요.')).not.toBeInTheDocument();
  });
});
