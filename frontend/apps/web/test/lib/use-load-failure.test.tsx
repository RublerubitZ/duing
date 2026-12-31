import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, focusManager, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { RetryButton } from '@/app/_components/RetryButton';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { renderWithQueryClient } from '../shared/renderWithQueryClient';

/** 조회마다 시험이 답을 정한다 — 답하기 전까지 '받는 중'이 화면에 남는다. */
function controlledFetch() {
  const pending: { resolve: (value: string) => void; reject: (reason: Error) => void }[] = [];
  return {
    fetchValue: () => new Promise<string>((resolve, reject) => pending.push({ resolve, reject })),
    count: () => pending.length,
    succeed: (value: string) => act(async () => pending.at(-1)!.resolve(value)),
    fail: (message: string) => act(async () => pending.at(-1)!.reject(new Error(message))),
  };
}

function Screen({ fetchValue }: { fetchValue: () => Promise<string> }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const query = useQuery({ queryKey: ['test', 'load-failure'], queryFn: fetchValue });
  const failure = useLoadFailure(query, headingRef);
  return (
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        구역 제목
      </h2>
      {!failure.isShown && query.isPending && <p>불러오는 중</p>}
      {failure.isShown && (
        <>
          <p id="failure">{failure.error?.message}</p>
          <RetryButton onRetry={failure.retry} isRetrying={failure.isRetrying} describedBy="failure" className="mt-3" />
        </>
      )}
      <p>{query.data}</p>
    </>
  );
}

const retryButton = () => screen.findByRole('button', { name: '다시 시도', description: '첫 실패' });

afterEach(() => focusManager.setFocused(undefined));

describe('useLoadFailure — 첫 조회 실패와 다시 시도', () => {
  it('첫 조회 동안은 실패가 아니고, 실패하면 문구와 버튼이 보인다', async () => {
    const response = controlledFetch();
    renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    expect(screen.getByText('불러오는 중')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    await response.fail('첫 실패');

    const button = await retryButton();
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByText('불러오는 중')).not.toBeInTheDocument();
    // 보이는 높이는 목록 실패 안내(ListLoadError)의 버튼과 같고, 모바일에서 누르는 범위만 44px
    expect(button).toHaveClass('btn-secondary', 'btn-sm', 'tap-44', 'mt-3');
    expect(button).not.toHaveClass('max-md:min-h-11');
  });

  it('다시 받는 동안 마지막 실패 문구와 잠긴 같은 버튼이 남고, 누름은 무시한다', async () => {
    const response = controlledFetch();
    renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.fail('첫 실패');
    const button = await retryButton();

    await userEvent.click(button);

    await waitFor(() => expect(button).toHaveAccessibleName('다시 불러오는 중'));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    // TanStack 은 데이터 없는 조회를 다시 시작하면 error 를 비운다 — 그래도 문구가 바뀌거나 사라지지 않는다.
    expect(screen.getByText('첫 실패')).toBeInTheDocument();
    expect(screen.queryByText('불러오는 중')).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(response.count()).toBe(2);
  });

  it('또 실패하면 새 실패 문구로 바뀌고 버튼과 초점이 남는다', async () => {
    const response = controlledFetch();
    renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.fail('첫 실패');
    const button = await retryButton();
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAccessibleName('다시 불러오는 중'));

    await response.fail('두 번째 실패');

    await waitFor(() => expect(button).toHaveAccessibleName('다시 시도'));
    expect(button).toHaveAccessibleDescription('두 번째 실패');
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveFocus();
  });

  it('눌러서 다시 받은 것이 또 실패하면 그때마다 스크린리더에 알린다 — 첫 실패와 받는 동안에는 말하지 않는다', async () => {
    const response = controlledFetch();
    renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.fail('첫 실패');
    const button = await retryButton();
    // 알림 자리는 누르기 전부터 비어 있어야 나중에 들어온 글이 읽힌다.
    const announcement = button.nextElementSibling;
    expect(announcement).toHaveAttribute('aria-live', 'polite');
    expect(announcement).toBeEmptyDOMElement();

    for (const message of ['두 번째 실패', '세 번째 실패']) {
      await userEvent.click(button);
      await waitFor(() => expect(button).toHaveAccessibleName('다시 불러오는 중'));
      expect(announcement).toBeEmptyDOMElement();
      await response.fail(message);
      await waitFor(() => expect(announcement).toHaveTextContent('다시 불러오지 못했어요.'));
      expect(button.nextElementSibling).toBe(announcement);
    }
  });

  it('누르지 않았는데 화면이 다시 받다 실패한 것은 알리지 않는다', async () => {
    const response = controlledFetch();
    const { queryClient } = renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.fail('첫 실패');
    const button = await retryButton();

    act(() => void queryClient.refetchQueries({ queryKey: ['test', 'load-failure'] }));
    await waitFor(() => expect(button).toHaveAccessibleName('다시 불러오는 중'));
    await response.fail('두 번째 실패');

    await waitFor(() => expect(button).toHaveAccessibleName('다시 시도'));
    expect(button.nextElementSibling).toBeEmptyDOMElement();
  });

  it('성공하면 안내가 사라지고 초점이 제목으로 간다', async () => {
    const response = controlledFetch();
    renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.fail('첫 실패');
    const button = await retryButton();
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAccessibleName('다시 불러오는 중'));

    await response.succeed('받은 내용');

    expect(await screen.findByText('받은 내용')).toBeInTheDocument();
    expect(screen.queryByText('첫 실패')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '구역 제목' })).toHaveFocus();
  });

  it('다시 받기가 재시도 대기에서 멈춰도(탭을 가림) 잠긴 버튼과 문구가 남는다', async () => {
    const response = controlledFetch();
    const { queryClient } = renderWithQueryClient(
      <Screen fetchValue={response.fetchValue} />,
      new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0, networkMode: 'always', refetchOnWindowFocus: false } } }),
    );
    await response.fail('빠른 실패');
    await waitFor(() => expect(response.count()).toBe(2));
    await response.fail('첫 실패');
    const button = await retryButton();
    await userEvent.click(button);
    await waitFor(() => expect(response.count()).toBe(3));

    act(() => focusManager.setFocused(false));
    await response.fail('빠른 실패');

    await waitFor(() => expect(queryClient.getQueryState(['test', 'load-failure'])?.fetchStatus).toBe('paused'));
    expect(button).toHaveAccessibleName('다시 불러오는 중');
    expect(button).toHaveAccessibleDescription('첫 실패');
    expect(screen.queryByText('불러오는 중')).not.toBeInTheDocument();
  });

  it('받은 내용이 있으면 다시 받기가 실패해도 안내를 보이지 않는다', async () => {
    const response = controlledFetch();
    const { queryClient } = renderWithQueryClient(<Screen fetchValue={response.fetchValue} />);
    await response.succeed('받은 내용');
    await screen.findByText('받은 내용');

    act(() => void queryClient.refetchQueries({ queryKey: ['test', 'load-failure'] }));
    await waitFor(() => expect(response.count()).toBe(2));
    await response.fail('재조회 실패');

    await waitFor(() => expect(queryClient.getQueryState(['test', 'load-failure'])?.status).toBe('error'));
    expect(screen.getByText('받은 내용')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
