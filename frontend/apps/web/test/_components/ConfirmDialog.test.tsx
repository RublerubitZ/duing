import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../../app/_components/ConfirmDialog';

describe('ConfirmDialog', () => {
  it('open=false 면 아무것도 렌더하지 않는다', () => {
    render(
      <ConfirmDialog open={false} title="삭제할까요?" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(screen.queryByText('삭제할까요?')).toBeNull();
  });

  it('open 이면 제목·설명·기본 버튼을 렌더한다', () => {
    render(
      <ConfirmDialog
        open
        title="공지를 삭제할까요?"
        description="더 이상 노출되지 않습니다."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText('공지를 삭제할까요?')).toBeInTheDocument();
    expect(screen.getByText('더 이상 노출되지 않습니다.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '삭제' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
  });

  it('삭제 버튼을 누르면 onConfirm, 취소 버튼을 누르면 onCancel 이 호출된다', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog open title="삭제할까요?" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('isPending 이면 버튼이 비활성화되고 라벨은 유지되며 클릭이 무시된다', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="삭제할까요?"
        isPending
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const confirmButton = screen.getByRole('button', { name: '삭제' });
    expect(confirmButton).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
    fireEvent.click(confirmButton);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('처리 중에만 status 리전에 busyLabel 을 싣고, 미전달 시 기본 문구를 쓴다', () => {
    const { rerender } = render(
      <ConfirmDialog open title="삭제할까요?" isPending busyLabel="공지 삭제 중" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('공지 삭제 중');

    rerender(
      <ConfirmDialog open title="삭제할까요?" isPending={false} busyLabel="공지 삭제 중" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    rerender(<ConfirmDialog open title="삭제할까요?" isPending onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('처리 중');
  });

  it('errorMessage 를 넘기지 않으면 오류 노드를 만들지 않는다', () => {
    // 아직 전환하지 않은 소비처는 이 prop 을 넘기지 않는다 — DOM 이 그대로여야 무영향이다.
    render(<ConfirmDialog open title="삭제할까요?" onConfirm={() => {}} onCancel={() => {}} />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('errorMessage 를 넘기면 모달 안에 알림으로 표시한다', () => {
    render(
      <ConfirmDialog
        open
        title="삭제할까요?"
        errorMessage="권한이 없습니다."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    const alert = within(screen.getByRole('dialog')).getByRole('alert');
    expect(alert).toHaveTextContent('권한이 없습니다.');
    // 모달 서브트리 안이라 포커스 트랩 범위에 있고 접근성 트리에서도 숨겨지지 않는다.
    expect(alert.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('오류가 떠 있어도 탭 순서는 취소 → 확인 그대로다', async () => {
    // 오류 문구가 포커스를 가로채면 키보드 사용자가 재시도에 도달하지 못한다.
    render(
      <ConfirmDialog
        open
        title="삭제할까요?"
        errorMessage="권한이 없습니다."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    // 포커스는 안전한 쪽(취소)에서 시작하고, 한 번 Tab 하면 확인에 닿는다.
    // 오류 노드가 포커스를 받게 되면 이 순서가 어긋난다.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '취소' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '삭제' }));
  });
  // Radix 는 바깥 감지 리스너를 setTimeout(0) 안에서 등록한다 — 한 틱을 흘려야 실제 경로를 탄다.
  it('유휴 시 바깥 클릭으로 닫히고, 처리 중이면 닫히지 않는다', async () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open title="삭제할까요?" isPending onConfirm={() => {}} onCancel={onCancel} />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
    });

    fireEvent.pointerDown(document.body);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-busy', 'true');

    rerender(<ConfirmDialog open title="삭제할까요?" onConfirm={() => {}} onCancel={onCancel} />);
    fireEvent.pointerDown(document.body);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ConfirmDialog — onOpenAutoFocus·onCloseAutoFocus', () => {
  type HarnessProps = {
    onOpenAutoFocus?: (event: Event) => void;
    onCloseAutoFocus?: (event: Event) => void;
  };

  // 소비처처럼 버튼으로 열고 취소로 닫는다 — 닫힐 때 포커스가 어디로 가는지 본다.
  function ConfirmDialogHarness({ onOpenAutoFocus, onCloseAutoFocus }: HarnessProps) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          열기
        </button>
        <p id="close-focus-target" tabIndex={-1}>
          닫힌 뒤 갈 곳
        </p>
        <ConfirmDialog
          open={open}
          title="삭제할까요?"
          onConfirm={() => setOpen(false)}
          onCancel={() => setOpen(false)}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      </>
    );
  }

  it('넘기면 닫힐 때 불리고, preventDefault 하면 소비처가 정한 곳으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    const onCloseAutoFocus = vi.fn((event: Event) => {
      event.preventDefault();
      document.getElementById('close-focus-target')?.focus();
    });
    render(<ConfirmDialogHarness onCloseAutoFocus={onCloseAutoFocus} />);

    await user.click(screen.getByRole('button', { name: '열기' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    await waitFor(() => expect(onCloseAutoFocus).toHaveBeenCalledTimes(1));
    expect(document.getElementById('close-focus-target')).toHaveFocus();
  });

  it('onOpenAutoFocus 를 넘기면 열릴 때 소비처가 정한 곳이 초점을 받고, 닫으면 그대로 트리거로 돌아간다', async () => {
    const user = userEvent.setup();
    render(
      <ConfirmDialogHarness
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          screen.getByRole('button', { name: '삭제' }).focus();
        }}
      />,
    );
    const openButton = screen.getByRole('button', { name: '열기' });

    await user.click(openButton);
    expect(screen.getByRole('button', { name: '삭제' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(openButton).toHaveFocus());
  });

  it('넘기지 않으면 기존처럼 열기 직전 자리(트리거)로 돌아간다', async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHarness />);
    const openButton = screen.getByRole('button', { name: '열기' });

    await user.click(openButton);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(openButton).toHaveFocus());
  });
});

describe('ConfirmDialog — 긴 글 줄바꿈', () => {
  // 기본 word-break 는 한글을 음절마다 끊는다('없어/요.'). keep-all 만 걸면 격자(DialogContent)
  // 안에서 공백 없는 긴 덩어리가 창을 밀어내므로 overflow-wrap:anywhere 를 함께 건다.
  it('제목·설명·오류 문단을 어절 단위로 접고, 줄보다 긴 덩어리만 글자 단위로 쪼갠다', () => {
    render(
      <ConfirmDialog
        open
        title="긴 이름의 동아리를 삭제할까요?"
        description="삭제하면 되돌릴 수 없어요."
        errorMessage="권한이 없습니다."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { name: '긴 이름의 동아리를 삭제할까요?' })).toHaveClass(
      'break-keep',
      '[overflow-wrap:anywhere]',
    );
    expect(screen.getByText('삭제하면 되돌릴 수 없어요.')).toHaveClass('break-keep', '[overflow-wrap:anywhere]');
    expect(screen.getByRole('alert')).toHaveClass('break-keep', '[overflow-wrap:anywhere]');
  });

  it('cancelLabel 을 주면 취소 버튼 글을 바꾸고, 안 주면 취소다', async () => {
    const user = userEvent.setup();
    const handleCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open title="보낼까요?" cancelLabel="더 볼게요" onConfirm={() => {}} onCancel={handleCancel} />,
    );
    await user.click(screen.getByRole('button', { name: '더 볼게요' }));
    expect(handleCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: '취소' })).toBeNull();

    rerender(<ConfirmDialog open title="보낼까요?" onConfirm={() => {}} onCancel={handleCancel} />);
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
  });
});
