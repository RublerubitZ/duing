import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type User = ReturnType<typeof userEvent.setup>;
type WindowState = {
  isPending: boolean;
  onClose: () => void;
  /** 처리에 성공해 소비처가 창을 내린다. */
  onDone: () => void;
};
type Options = {
  renderWindow: (state: WindowState) => ReactElement;
  /** 글을 적는 칸. */
  inputName: string | RegExp;
  closeButtonName: string;
  /** 창이 미리 채워 두는 값. */
  seed?: string;
  submit: (user: User) => Promise<void>;
  /** 저장 요청을 스스로 보내는 창 — 보내고 응답을 붙잡아 둔다. 없으면 isPending 을 넘겨 처리 중을 만든다. */
  startSaving?: (user: User) => Promise<void>;
};

const TYPED = ' 적던 글';
export const discardConfirm = () => screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' });

// 닫기 콜백·엔트리 다시 쌓기·죽은 엔트리 건너뛰기까지 흘려보낸다(use-form-modal-close.test.tsx 와 같은 시험대).
export async function settleHistory() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

export async function goBack(delta = -1) {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    window.history.go(delta);
    await popped;
  });
  await settleHistory();
}

export const closersFor = (closeButtonName: string): [string, (user: User) => Promise<void>][] => [
  ['닫기 버튼', (user) => user.click(screen.getByRole('button', { name: closeButtonName }))],
  ['바깥 클릭', async () => void fireEvent.pointerDown(document.body)],
  ['Esc', (user) => user.keyboard('{Escape}')],
  ['뒤로가기', () => goBack()],
];

function Host({ renderWindow, isPending, onClose }: Pick<Options, 'renderWindow'> & Omit<WindowState, 'onDone'>) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return renderWindow({
    isPending,
    onClose: () => {
      onClose();
      setOpen(false);
    },
    onDone: () => setOpen(false),
  });
}

/**
 * 글을 적는 공용 Dialog·Sheet 창의 닫기 계약 — 쓴 글이 있으면 네 경로 모두 묻고, 없으면 바로 닫힌다.
 * 부르는 파일은 useGuardedRouter 를 목으로 둔다(확인 창의 이탈 가드가 라우터를 읽는다).
 */
export function describeUnsavedClose({
  renderWindow,
  inputName,
  closeButtonName,
  seed = '',
  submit,
  startSaving,
}: Options) {
  // 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
  const input = () => screen.getByRole('textbox', { name: inputName, hidden: true });
  const write = (text: string) => fireEvent.change(input(), { target: { value: text } });
  const closers = closersFor(closeButtonName);
  const open = async (isPending = false) => {
    const onClose = vi.fn();
    const { rerender } = render(<Host renderWindow={renderWindow} isPending={isPending} onClose={onClose} />);
    const setPending = () => rerender(<Host renderWindow={renderWindow} isPending onClose={onClose} />);
    // Radix 는 바깥 감지 리스너를 한 틱 뒤에 등록한다.
    await settleHistory();
    return { onClose, setPending };
  };

  describe('적던 글이 있을 때의 닫기', () => {
    beforeEach(() => {
      window.history.replaceState({ marker: 'prev' }, '', '/test-page');
      window.history.pushState({ marker: 'page' }, '', '/test-page');
    });
    afterEach(settleHistory);

    it.each(closers)('%s — 쓴 글이 없으면 바로 닫힌다', async (_name, close) => {
      const { onClose } = await open();
      await close(userEvent.setup());
      expect(discardConfirm()).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each(closers)('%s — 쓴 글이 있으면 묻고, 계속 쓰기는 글을 남기고 닫기는 닫는다', async (_name, close) => {
      const user = userEvent.setup();
      const { onClose } = await open();
      write(seed + TYPED);

      await close(user);
      expect(discardConfirm()).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
      await settleHistory();
      expect(discardConfirm()).not.toBeInTheDocument();
      expect(input()).toHaveValue(seed + TYPED);

      await close(user);
      await user.click(screen.getByRole('button', { name: '닫기' }));
      await settleHistory();
      expect(onClose).toHaveBeenCalledTimes(1);
      // 창과 확인 창이 쌓은 기록이 남지 않는다.
      expect(window.history.state).toMatchObject({ marker: 'page' });
      expect(window.history.state).not.toHaveProperty('__overlayId');
    });

    it('썼다가 처음 값으로 되돌리면 묻지 않는다', async () => {
      const { onClose } = await open();
      write(seed + TYPED);
      write(seed);
      await userEvent.setup().keyboard('{Escape}');
      expect(discardConfirm()).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('처리 중에는 닫히지도 묻지도 않고 글이 남는다', async () => {
      const user = userEvent.setup();
      const { onClose, setPending } = await open();
      write(seed + TYPED);
      if (startSaving) await startSaving(user);
      else setPending();
      for (const [, close] of closers) await close(user);
      expect(discardConfirm()).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(input()).toHaveValue(seed + TYPED);
    });

    it('처리에 성공해 닫힐 때는 묻지 않는다', async () => {
      const user = userEvent.setup();
      await open();
      write(seed + TYPED);
      await submit(user);
      await settleHistory();
      expect(discardConfirm()).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
}
