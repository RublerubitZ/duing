import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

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

async function goBack(delta: number) {
  await act(async () => {
    const popped = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    window.history.go(delta);
    await popped;
  });
  await settle();
}
const pressBack = () => goBack(-1);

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

  it('안쪽 입력 줄이 이미 처리한(preventDefault) Esc 는 건너뛰지만, 본문 에디터(ProseMirror)의 Esc 는 묻는다', async () => {
    const user = userEvent.setup();
    render(<Host onClose={vi.fn()} />);
    await user.type(body(), '글');
    body().addEventListener('keydown', (event) => event.preventDefault());

    await user.keyboard('{Escape}');
    expect(confirmDialog()).not.toBeInTheDocument();

    // ProseMirror 는 Esc 를 늘 preventDefault 한다 — 처리한 것이 아니다.
    body().classList.add('ProseMirror');
    await user.keyboard('{Escape}');
    expect(confirmDialog()).toBeInTheDocument();
  });

  it('한글 조합을 끝내는 Esc 로는 닫지도 묻지도 않는다', () => {
    const onClose = vi.fn();
    render(<Host onClose={onClose} />);
    fireEvent.keyDown(body(), { key: 'Escape', isComposing: true });
    fireEvent.keyDown(body(), { key: 'Escape', keyCode: 229 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('다른 메뉴 링크의 이탈 확인을 Esc 로 취소해도 닫기 확인이 이어서 뜨지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <>
        <a href="/clubs">동아리</a>
        <Host onClose={vi.fn()} />
      </>,
    );
    await user.type(body(), '글');
    await user.click(screen.getByRole('link', { name: '동아리' }));
    expect(confirmDialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await settle();
    expect(confirmDialog()).not.toBeInTheDocument();
  });

  it('여러 칸을 돌아가 이미 다른 페이지에 닿았으면 묻지 않고 닫는다 — 그 페이지 위에 기록을 쌓지 않는다', async () => {
    window.history.replaceState({ marker: 'other' }, '', '/other-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Host onClose={onClose} />);
    await user.type(body(), '글');

    await goBack(-2);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmDialog()).not.toBeInTheDocument();
    expect(window.history.state).toEqual({ marker: 'other' });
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

// 네 경로의 닫기 계약은 이 훅을 쓰는 창마다 describeUnsavedClose 가 본다 — 여기서는 뒤로가기가 두 겹이 되지 않는지와 예외만 본다.
describe('useFormModalClose — 공용 Dialog 창(isRadixDialog)', () => {
  function RadixModal({ onClose }: { onClose: () => void }) {
    const [text, setText] = useState('');
    const { requestClose, closeDialogs } = useFormModalClose({
      isDirty: text !== '',
      isSaving: false,
      onClose,
      isRadixDialog: true,
    });
    return (
      <Dialog open onOpenChange={(open) => !open && requestClose()}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>처리 메모</DialogTitle>
          <textarea aria-label="본문" value={text} onChange={(event) => setText(event.target.value)} />
          {closeDialogs}
        </DialogContent>
      </Dialog>
    );
  }

  beforeEach(() => {
    window.history.replaceState({ marker: 'prev' }, '', '/other-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    await settle();
  });

  it('뒤로가기로 연 확인 창은 뒤로가기로 닫히고, 다음 뒤로가기는 다시 묻는다', async () => {
    const onClose = vi.fn();
    render(<RadixModal onClose={onClose} />);
    await userEvent.setup().type(body(), '글');

    await pressBack();
    expect(confirmDialog()).toBeInTheDocument();
    await pressBack();
    expect(confirmDialog()).not.toBeInTheDocument();
    await pressBack();
    expect(confirmDialog()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(body()).toHaveValue('글');
  });

  it('Esc 로 연 확인 창은 Esc 로 닫히고, 쓰던 칸으로 돌아간다', async () => {
    const user = userEvent.setup();
    render(<RadixModal onClose={vi.fn()} />);
    await user.type(body(), '글');
    await user.keyboard('{Escape}');
    expect(confirmDialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await settle();
    expect(confirmDialog()).not.toBeInTheDocument();
    expect(body()).toHaveFocus();
  });

  it('여러 칸을 돌아가 이미 다른 페이지에 닿았으면 묻지 않고 닫는다', async () => {
    const onClose = vi.fn();
    render(<RadixModal onClose={onClose} />);
    await userEvent.setup().type(body(), '글');
    await goBack(-2);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmDialog()).not.toBeInTheDocument();
  });

  it('창을 연 채 쿼리만 바뀌어도 쓴 글이 있으면 묻는다', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<RadixModal onClose={onClose} />);
    await user.type(body(), '글');
    window.history.replaceState(window.history.state, '', '/test-page?page=0');
    await user.keyboard('{Escape}');
    expect(confirmDialog()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
