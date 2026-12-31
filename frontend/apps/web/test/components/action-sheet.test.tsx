import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { toRoute } from '@/app/_lib/route';

afterEach(() => vi.useRealTimers());

/** 두 번 두드리기 막기(300ms)를 넘긴다. */
const passTapGuard = () => act(() => vi.advanceTimersByTime(301));

/** 처리에 성공하면 연 버튼이 있는 줄이 조금 뒤에 사라지는 목록. */
function DeletableList() {
  const [hasRow, setHasRow] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={listRef} tabIndex={-1} aria-label="목록" role="group">
      {hasRow && (
        <button type="button" onClick={() => setIsOpen(true)}>
          관리
        </button>
      )}
      {isOpen && (
        <ActionSheet
          title="글"
          description="설명"
          onClose={() => setIsOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            listRef.current?.focus();
          }}
        >
          <ActionItem
            label="삭제"
            result="되돌릴 수 없습니다"
            onClick={() => {
              setIsOpen(false);
              setTimeout(() => setHasRow(false), 50);
            }}
          />
        </ActionSheet>
      )}
    </div>
  );
}

describe('ActionSheet', () => {
  it('처리한 뒤 초점을 목록으로 보낼 수 있다 — 닫힐 때 연 버튼이 남아 있어도 곧 사라진다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<DeletableList />);
    screen.getByRole('button', { name: '관리' }).focus();
    fireEvent.click(screen.getByRole('button', { name: '관리' }));
    passTapGuard();
    fireEvent.click(screen.getByRole('button', { name: /삭제/ }));

    await waitFor(() => expect(screen.queryByRole('button', { name: '관리' })).not.toBeInTheDocument());
    expect(screen.getByRole('group', { name: '목록' })).toHaveFocus();
  });

  it('잠근 항목은 눌러도 처리하지 않고 초점을 잃지 않는다', () => {
    const handleClick = vi.fn();
    const { rerender } = render(<ActionItem label="위로" result="한 칸 위로 옮깁니다" onClick={handleClick} />);
    const item = screen.getByRole('button', { name: /위로/ });
    item.focus();
    fireEvent.click(item);
    expect(handleClick).toHaveBeenCalledTimes(1);

    rerender(<ActionItem label="위로" result="옮기는 중" onClick={handleClick} locked />);
    fireEvent.click(item);
    expect(handleClick).toHaveBeenCalledTimes(1);
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveFocus();
  });

  it('다른 화면으로 가는 항목은 링크다', () => {
    render(<ActionItem label="수정" result="수정 화면으로 갑니다" href={toRoute('/admin/notices/1/edit')} />);
    expect(screen.getByRole('link', { name: '수정 수정 화면으로 갑니다' })).toHaveAttribute('href', '/admin/notices/1/edit');
  });
});
