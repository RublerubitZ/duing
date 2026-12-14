import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

type ListState = 'failed' | 'retrying' | 'loaded';

/** 목록 화면 흉내 — 실패·다시 받는 중이면 제목 아래 같은 다시 시도 버튼, 받으면 목록. 다른 곳으로 옮길 포커스 자리도 둔다. */
function Harness({ listState }: { listState: ListState }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isRetryShown = listState !== 'loaded';
  const markRetry = useRetrySuccessFocus(headingRef, isRetryShown, listState === 'retrying');
  return (
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        목록 제목
      </h2>
      {isRetryShown ? (
        <button type="button" onClick={markRetry}>
          다시 시도
        </button>
      ) : (
        <ul>
          <li>항목</li>
        </ul>
      )}
      <button type="button">다른 버튼</button>
    </>
  );
}

const heading = () => screen.getByRole('heading', { name: '목록 제목' });
const retryButton = () => screen.getByRole('button', { name: '다시 시도' });

describe('useRetrySuccessFocus — 누른 다시 시도가 성공해 버튼이 사라지면 제목으로(#1776)', () => {
  it('다시 시도를 눌러 성공하면 사라진 버튼 대신 제목에 포커스가 간다', async () => {
    const { rerender } = render(<Harness listState="failed" />);

    await userEvent.click(retryButton());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="loaded" />);

    expect(heading()).toHaveFocus();
  });

  it('제목으로 옮길 때 화면은 움직이지 않는다(preventScroll)', async () => {
    const { rerender } = render(<Harness listState="failed" />);
    const focusSpy = vi.spyOn(heading(), 'focus');

    await userEvent.click(retryButton());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="loaded" />);

    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('누른 다시 시도가 실패하면 포커스가 body 여도 제목으로 옮기지 않는다(클릭이 포커스를 주지 않는 브라우저)', async () => {
    const { rerender } = render(<Harness listState="failed" />);

    await userEvent.click(retryButton());
    act(() => retryButton().blur());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="failed" />);

    expect(document.body).toHaveFocus();
  });

  it('처음 조회가 성공해 목록이 그려지면 포커스를 건드리지 않는다', () => {
    const { rerender } = render(<Harness listState="failed" />);

    rerender(<Harness listState="loaded" />);

    expect(document.body).toHaveFocus();
  });

  it('누르지 않은 다시 받기(백그라운드 재조회)가 성공해도 포커스를 건드리지 않는다', () => {
    const { rerender } = render(<Harness listState="failed" />);

    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="loaded" />);

    expect(document.body).toHaveFocus();
  });

  it('누른 뒤 사용자가 다른 곳으로 포커스를 옮겼으면 성공해도 그대로 둔다', async () => {
    const { rerender } = render(<Harness listState="failed" />);

    await userEvent.click(retryButton());
    rerender(<Harness listState="retrying" />);
    const otherButton = screen.getByRole('button', { name: '다른 버튼' });
    act(() => otherButton.focus());
    rerender(<Harness listState="loaded" />);

    expect(otherButton).toHaveFocus();
  });

  it('누른 다시 시도가 실패로 끝난 뒤 백그라운드 재조회로 목록이 그려지면 포커스를 건드리지 않는다', async () => {
    const { rerender } = render(<Harness listState="failed" />);

    await userEvent.click(retryButton());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="failed" />);
    // 버튼이 사라질 때와 같은 자리(body)에서 시작한다 — 남은 표시가 있으면 이 상태에서 제목으로 옮겨 버린다.
    act(() => retryButton().blur());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="loaded" />);

    expect(document.body).toHaveFocus();
  });

  it('한 번 옮긴 뒤에는 다시 실패했다 누르지 않고 성공해도 옮기지 않는다', async () => {
    const { rerender } = render(<Harness listState="failed" />);

    await userEvent.click(retryButton());
    rerender(<Harness listState="retrying" />);
    rerender(<Harness listState="loaded" />);
    expect(heading()).toHaveFocus();

    act(() => heading().blur());
    rerender(<Harness listState="failed" />);
    rerender(<Harness listState="loaded" />);

    expect(document.body).toHaveFocus();
  });
});
