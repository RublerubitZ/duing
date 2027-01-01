import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionConfig } from 'framer-motion';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { reducedMotion } = vi.hoisted(() => ({ reducedMotion: { isOn: false } }));
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => reducedMotion.isOn,
}));

import { SwipeCard } from '@/app/recommend/_components/SwipeCard';

/** framer-motion 은 움직임을 화면 주기마다 모아 처리한다. */
const nextFrames = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

async function dragBy(target: Element, distance: number, release: 'pointerUp' | 'pointerCancel' = 'pointerUp') {
  const pointer = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse' };
  fireEvent.pointerDown(target, { ...pointer, clientX: 200, clientY: 200 });
  await nextFrames();
  for (const ratio of [0.5, 1]) {
    fireEvent.pointerMove(window, { ...pointer, buttons: 1, clientX: 200 + distance * ratio, clientY: 200 });
    await nextFrames();
  }
  fireEvent[release](window, { ...pointer, clientX: 200 + distance, clientY: 200 });
  if (release === 'pointerUp') fireEvent.click(target);
  await nextFrames();
}

function renderCard() {
  const onSwipe = vi.fn();
  const onAnswer = vi.fn();
  render(
    <SwipeCard depth={0} leavingTo={null} leftLabel="새 친구" rightLabel="실력" isQuestion onSwipe={onSwipe}>
      <button type="button" onClick={onAnswer}>
        둘 다 좋아요
      </button>
    </SwipeCard>,
  );
  return { onSwipe, onAnswer, answer: screen.getByRole('button', { name: '둘 다 좋아요' }) };
}

describe('밀기', () => {
  it.each([
    [120, 'right'],
    [-120, 'left'],
  ])('%dpx 밀면 %s 로 고른다 — 밀기를 시작한 답 버튼은 눌리지 않는다', async (distance, side) => {
    const { onSwipe, onAnswer, answer } = renderCard();

    await dragBy(answer, distance);

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(side);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('살짝 밀면 고르지 않고 제자리로 돌아온다', async () => {
    const { onSwipe, onAnswer, answer } = renderCard();

    await dragBy(answer, 50);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('답 버튼에서 살짝 밀었다 놓은 뒤에도 키보드로 그 답을 고를 수 있다', async () => {
    const { onAnswer, answer } = renderCard();
    await dragBy(answer, 50);

    // 키보드의 Enter·Space 는 pointerdown 없이 click 만 낸다.
    fireEvent.click(answer);

    expect(onAnswer).toHaveBeenCalledOnce();
  });

  it('밀던 중 시스템이 터치를 끊으면 고르지 않는다', async () => {
    const { onSwipe, answer } = renderCard();

    await dragBy(answer, 120, 'pointerCancel');

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('손이 조금 흔들린 누름은 누름이다', async () => {
    const { onSwipe, onAnswer, answer } = renderCard();

    await dragBy(answer, 9);

    expect(onAnswer).toHaveBeenCalledOnce();
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe('날아가기', () => {
  afterEach(() => {
    reducedMotion.isOn = false;
  });

  function cardLeaving(leavingTo: 'right' | null) {
    return (
      <MotionConfig reducedMotion={reducedMotion.isOn ? 'always' : 'never'}>
        <SwipeCard depth={0} leavingTo={leavingTo} leftLabel="별로예요" rightLabel="끌려요" isQuestion={false} onSwipe={vi.fn()}>
          운동
        </SwipeCard>
      </MotionConfig>
    );
  }

  it('동작 줄이기에서는 옆으로 옮겨 두지 않고 제자리에서 사라진다', async () => {
    reducedMotion.isOn = true;
    const { rerender } = render(cardLeaving(null));
    rerender(cardLeaving('right'));

    // 끝 값이 아니라 움직이기 시작한 것만 본다 — 느린 환경에서도 흔들리지 않게.
    const card = screen.getByRole('article');
    await waitFor(() => expect(card.style.opacity).toMatch(/^0/));
    expect(card.style.transform).not.toContain('translateX');
  });

  it('평소에는 고른 쪽으로 날아간다', async () => {
    const { rerender } = render(cardLeaving(null));
    rerender(cardLeaving('right'));

    const card = screen.getByRole('article');
    await waitFor(() => expect(card.style.transform).toMatch(/translateX\(\d/));
    expect(card.style.opacity).toBe('');
  });
});
