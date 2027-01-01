import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { CardDeck } from '@/app/recommend/_components/CardDeck';

const LEAVE_MS = 300;
const onComplete = vi.fn();
const onWriteWish = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  // 섞기 값을 늘 커지게 해 원래 순서(운동, 음악·춤, 미술…)로 둔다.
  let order = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => (order += 0.001));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  onComplete.mockReset();
  onWriteWish.mockReset();
});

function renderDeck({ isWishOpen = false } = {}) {
  return render(
    <ToastProvider>
      <CardDeck takesFocus={false} isWishOpen={isWishOpen} onWriteWish={onWriteWish} onComplete={onComplete} />
    </ToastProvider>,
  );
}

const waitForLeave = () => act(() => vi.advanceTimersByTime(LEAVE_MS));
function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  waitForLeave();
}
function pressKey(init: KeyboardEventInit, target: Element = document.body) {
  fireEvent.keyDown(target, init);
  waitForLeave();
}
/** 맨 위 카드. 뒤에 겹친 카드는 inert 다. */
function topCard(): HTMLElement {
  const card = document.querySelector<HTMLElement>(':not([inert]) > article');
  if (card === null) throw new Error('맨 위 카드가 없다');
  return card;
}
const topTitle = () => within(topCard()).getByRole('heading').textContent;
const likedLabels = () =>
  within(screen.getByRole('list', { name: '고른 활동' })).queryAllByRole('img').map((icon) => icon.getAttribute('alt'));

describe('활동 카드', () => {
  it('끌려요는 칸에 모이고 별로예요는 모이지 않는다', () => {
    renderDeck();
    expect(topTitle()).toBe('운동');

    press('끌려요');
    press('별로예요');

    expect(topTitle()).toBe('미술·사진·영상');
    expect(likedLabels()).toEqual(['운동']);
    expect(screen.getByRole('status')).toHaveTextContent('음악·춤 별로예요. 고른 활동 1개. 다음은 미술·사진·영상');
  });

  it('무엇을 고르는 버튼인지 들리고, 되돌리면 돌아온 카드도 알려 준다', () => {
    renderDeck();
    expect(screen.getByRole('button', { name: '끌려요' })).toHaveAccessibleDescription('운동');
    expect(screen.getByRole('button', { name: '별로예요' })).toHaveAccessibleDescription('운동');

    press('끌려요');
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));

    expect(screen.getByRole('status')).toHaveTextContent('되돌렸어요. 고른 활동 0개. 지금은 운동');
  });

  it('세 개가 차면 질문으로 가고, 두 답을 고르면 고른 것을 넘긴다', () => {
    renderDeck();
    press('끌려요');
    press('끌려요');
    press('끌려요');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('이제 두 장 남았어요');
    expect(screen.queryByRole('button', { name: '끌려요' })).not.toBeInTheDocument();

    press('새 친구');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('마지막 한 장이에요');
    press('상관없어요');

    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      interests: ['SPORTS', 'MUSIC_DANCE', 'ART_MEDIA'],
      goal: 'FRIENDS',
      experience: null,
      avoids: [],
    });
  });

  it('하나 이상 골랐을 때만 "다 골랐어요"로 질문에 먼저 갈 수 있다', () => {
    renderDeck();
    expect(screen.queryByRole('button', { name: '다 골랐어요' })).not.toBeInTheDocument();

    press('끌려요');
    fireEvent.click(screen.getByRole('button', { name: '다 골랐어요' }));

    expect(topTitle()).toBe('동아리에서 더 바라는 건?');
  });

  it('하나도 안 고르고 끝나면 첫 장으로 돌아가며 알려 준다', () => {
    renderDeck();
    for (let card = 0; card < 9; card += 1) press('별로예요');

    expect(topTitle()).toBe('운동');
    expect(screen.getByText('끌리는 게 없었네요. 다시 보거나 직접 적어 보세요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument();
    // 휴대폰에서 이 알림이 바로 그 "직접 적기" 버튼을 덮지 않게 자리를 비킨다.
    expect(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }).closest('[data-bottom-bar]')).not.toBeNull();
  });

  it('되돌리기는 질문에서도 한 장씩 돌아간다', () => {
    renderDeck();
    press('끌려요');
    press('끌려요');
    press('끌려요');
    press('실력');

    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect(topTitle()).toBe('동아리에서 더 바라는 건?');
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));

    expect(topTitle()).toBe('미술·사진·영상');
    expect(likedLabels()).toEqual(['운동', '음악·춤']);
  });

  it('날아가는 동안 다른 버튼을 눌러도 먼저 누른 것만 센다', () => {
    renderDeck();
    fireEvent.click(screen.getByRole('button', { name: '끌려요' }));
    fireEvent.click(screen.getByRole('button', { name: '별로예요' }));
    waitForLeave();
    waitForLeave();

    expect(topTitle()).toBe('음악·춤');
    expect(likedLabels()).toEqual(['운동']);
  });

  it.each([
    ['버튼', () => fireEvent.click(screen.getByRole('button', { name: '끌려요' }))],
    ['방향키', () => fireEvent.keyDown(document.body, { key: 'ArrowRight' })],
  ])('카드가 넘어간 바로 그때의 %s 누름은 앞 카드의 답을 바꾸지 않고 새 카드에 들어간다', (_, like) => {
    renderDeck();
    fireEvent.click(screen.getByRole('button', { name: '별로예요' }));
    // act 밖에서 타이머를 돌린다 — 브라우저처럼 상태를 바꾼 뒤 다시 그리기 전에 누름이 올 수 있게.
    const previousActEnvironment: unknown = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
    try {
      vi.advanceTimersByTime(LEAVE_MS);
    } finally {
      Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', previousActEnvironment);
    }
    like();
    waitForLeave();

    expect(likedLabels()).toEqual(['음악·춤']);
    expect(topTitle()).toBe('미술·사진·영상');
  });

  it('마지막 답을 누르고 바로 나가면 넘기지 않는다', () => {
    const { unmount } = renderDeck();
    press('끌려요');
    fireEvent.click(screen.getByRole('button', { name: '다 골랐어요' }));
    press('실력');
    fireEvent.click(screen.getByRole('button', { name: '처음이에요' }));
    unmount();
    waitForLeave();

    expect(onComplete).not.toHaveBeenCalled();
  });

  it('뒤에 겹친 카드는 초점과 누름을 받지 않는다', () => {
    renderDeck();
    const cards = [...document.querySelectorAll('article')];

    expect(cards.map((card) => card.parentElement?.hasAttribute('inert'))).toEqual([false, true, true]);
  });
});

describe('방향키', () => {
  it('오른쪽은 끌려요·두 번째 답, 왼쪽은 별로예요·첫 번째 답이다', () => {
    renderDeck();
    pressKey({ key: 'ArrowLeft' });
    expect(likedLabels()).toEqual([]);
    for (let card = 0; card < 3; card += 1) pressKey({ key: 'ArrowRight' });
    pressKey({ key: 'ArrowRight' });
    pressKey({ key: 'ArrowLeft' });

    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ goal: 'SKILL', experience: 'BEGINNER', avoids: ['SPORTS'] }));
  });

  it('브라우저 뒤로 가기(Alt·⌘ + 방향키)와 누르고 있는 반복은 카드를 넘기지 않는다', () => {
    renderDeck();
    pressKey({ key: 'ArrowLeft', altKey: true });
    pressKey({ key: 'ArrowLeft', metaKey: true });
    pressKey({ key: 'ArrowRight', repeat: true });

    expect(topTitle()).toBe('운동');
  });

  it('카드 화면 밖(열린 계정 메뉴 등)에서 누른 것은 받지 않는다', () => {
    renderDeck();
    const menu = document.body.appendChild(document.createElement('button'));
    pressKey({ key: 'ArrowRight' }, menu);
    expect(topTitle()).toBe('운동');
    menu.remove();

    pressKey({ key: 'ArrowRight' }, screen.getByRole('button', { name: '별로예요' }));
    expect(topTitle()).toBe('음악·춤');
  });

  it('직접 적기 창이 떠 있으면 받지 않는다', () => {
    renderDeck({ isWishOpen: true });
    pressKey({ key: 'ArrowRight' });

    expect(topTitle()).toBe('운동');
  });
});

describe('초점', () => {
  it('누른 답 버튼이 사라지면 제목으로 옮긴다', () => {
    renderDeck();
    press('끌려요');
    fireEvent.click(screen.getByRole('button', { name: '다 골랐어요' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();

    screen.getByRole('button', { name: '실력' }).focus();
    press('실력');

    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('활동 카드를 버튼으로 넘기는 동안에는 버튼에 그대로 둔다', () => {
    renderDeck();
    const like = screen.getByRole('button', { name: '끌려요' });
    like.focus();
    press('끌려요');

    expect(like).toHaveFocus();
  });
});
