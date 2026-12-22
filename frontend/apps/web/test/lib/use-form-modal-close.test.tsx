import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { useFormModalClose } from '@/app/_lib/useFormModalClose';

function Modal({ onClose, isSaving }: { onClose: () => void; isSaving: boolean }) {
  const [text, setText] = useState('');
  const { requestClose, overlayProps, closeDialogs } = useFormModalClose({ isDirty: text !== '', isSaving, onClose });
  return (
    <div data-testid="overlay" {...overlayProps}>
      <div role="dialog" aria-label="공지 작성">
        <textarea aria-label="본문" value={text} onChange={(event) => setText(event.target.value)} />
        <button type="button" onClick={requestClose}>
          취소
        </button>
      </div>
      {closeDialogs}
    </div>
  );
}

function Host({ onClose, isSaving = false }: { onClose: () => void; isSaving?: boolean }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <Modal
      isSaving={isSaving}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
    />
  );
}

const CONFIRM = { name: '저장하지 않은 변경이 있어요' };
const confirmDialog = () => screen.queryByRole('dialog', CONFIRM);
// 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
const body = () => screen.getByRole('textbox', { name: '본문', hidden: true });

// 닫기 콜백·엔트리 다시 쌓기·죽은 엔트리 건너뛰기까지 흘려보낸다(use-unsaved-changes-guard.test.tsx 와 같은 시험대).
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

async function pressBack() {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    window.history.back();
    await popped;
  });
  await settle();
}

describe('useFormModalClose — 글을 쓰는 창의 닫기', () => {
  beforeEach(() => {
    window.history.replaceState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    await settle();
  });

  const closers: [string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>][] = [
    ['취소 버튼', (user) => user.click(screen.getByRole('button', { name: '취소' }))],
    ['바깥 클릭', (user) => user.click(screen.getByTestId('overlay'))],
    ['Esc', (user) => user.keyboard('{Escape}')],
    ['뒤로가기', () => pressBack()],
  ];

  it.each(closers)('%s — 쓴 내용이 없으면 바로 닫는다', async (_name, close) => {
    const onClose = vi.fn();
    render(<Host onClose={onClose} />);
    await close(userEvent.setup());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers)('%s — 쓰던 내용이 있으면 묻고, 계속 쓰기를 고르면 글이 남고 닫기를 고르면 닫는다', async (_name, close) => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Host onClose={onClose} />);
    await user.type(body(), '긴 공지');

    await close(user);
    expect(confirmDialog()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settle();

    expect(confirmDialog()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(body()).toHaveValue('긴 공지');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Esc 로 연 확인 창은 Esc 로 닫히고 곧바로 다시 열리지 않으며, 쓰던 칸으로 돌아간다', async () => {
    const user = userEvent.setup();
    render(<Host onClose={vi.fn()} />);
    await user.type(body(), '글');

    await user.keyboard('{Escape}');
    expect(confirmDialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await settle();

    expect(confirmDialog()).not.toBeInTheDocument();
    expect(body()).toHaveFocus();
  });

  it('본문 에디터가 Esc 를 preventDefault 해도(ProseMirror) 묻는다', async () => {
    const user = userEvent.setup();
    render(<Host onClose={vi.fn()} />);
    await user.type(body(), '글');
    body().addEventListener('keydown', (event) => event.preventDefault());

    await user.keyboard('{Escape}');
    expect(confirmDialog()).toBeInTheDocument();
  });

  it('뒤로가기로 연 확인 창은 뒤로가기로 닫히고, 창과 페이지는 그대로다 — 다음 뒤로가기는 다시 묻는다', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Host onClose={onClose} />);
    await user.type(body(), '글');

    await pressBack();
    expect(confirmDialog()).toBeInTheDocument();
    await pressBack();
    expect(confirmDialog()).not.toBeInTheDocument();
    await pressBack();
    expect(confirmDialog()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '닫기' }));
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
    // 창이 쌓은 기록이 남지 않고 원래 페이지 엔트리로 돌아온다.
    expect(window.history.state).toMatchObject({ marker: 'page' });
    expect(window.history.state).not.toHaveProperty('__overlayId');
  });

  it('창 안에서 누르기 시작해 바깥에서 놓은 클릭(글자 끌어 고르기)은 닫기로 보지 않는다', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Host onClose={onClose} />);
    await user.pointer([
      { target: body(), keys: '[MouseLeft>]' },
      { target: screen.getByTestId('overlay'), keys: '[/MouseLeft]' },
    ]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(closers)('%s — 저장 중에는 닫지도 묻지도 않는다', async (_name, close) => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<Host onClose={onClose} />);
    await user.type(body(), '글');
    rerender(<Host onClose={onClose} isSaving />);

    await close(user);
    expect(confirmDialog()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(body()).toHaveValue('글');
  });
});
