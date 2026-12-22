import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  ACTIVITIES,
  DECK_SIZE,
  FIRST_QUESTION,
  START_PROGRESS,
  advance,
  createDeck,
  toChoices,
  type DeckCard,
  type DeckProgress,
  type Side,
} from '@/app/recommend/_lib/cardDeck';

/** 섞지 않은 순서 — 운동, 음악·춤, 미술… */
const deck: DeckCard[] = [...ACTIVITIES, ...createDeck().slice(FIRST_QUESTION)];

function play(sides: Side[]): DeckProgress {
  return sides.reduce<DeckProgress>((progress, side) => {
    const card = deck[progress.position];
    if (card === undefined) throw new Error('카드가 끝났는데 더 넘겼다');
    return advance(progress, card, side);
  }, START_PROGRESS);
}

describe('카드 넘기기', () => {
  it('끌려요 세 개가 차면 남은 활동을 건너뛰고 질문으로 간다', () => {
    const progress = play(['right', 'right', 'right']);

    expect(progress.position).toBe(FIRST_QUESTION);
    expect(progress.likes).toEqual(['SPORTS', 'MUSIC_DANCE', 'ART_MEDIA']);
  });

  it('질문 두 장의 답을 담고 끝난다 — 가운데 답은 null 이다', () => {
    const answered = play(['right', 'right', 'right', 'left', 'right']);
    expect(answered).toMatchObject({ position: DECK_SIZE, goal: 'FRIENDS', experience: 'EXPERIENCED' });

    const undecided = play(['right', 'right', 'right', 'neutral', 'neutral']);
    expect(undecided).toMatchObject({ position: DECK_SIZE, goal: null, experience: null });
  });

  it('왼쪽으로 민 것 중 운동·봉사만 피할 것으로 보낸다', () => {
    // 운동·음악 별로, 미술 끌림, 개발·책·외국인 별로, 봉사 별로, 공부 끌림, 친목 별로
    const progress = play(['left', 'left', 'right', 'left', 'left', 'left', 'left', 'right', 'left', 'right', 'neutral']);

    expect(toChoices(progress)).toEqual({
      interests: ['ART_MEDIA', 'STUDY_CAREER'],
      goal: 'SKILL',
      experience: null,
      avoids: ['SPORTS', 'VOLUNTEER'],
    });
  });

  it('활동 9장은 섞이고 질문 2장은 늘 끝에 같은 순서로 온다', () => {
    const decks = Array.from({ length: 30 }, createDeck);
    const orders = new Set(
      decks.map((cards) => cards.map((card) => ('interest' in card ? card.interest : card.field)).join()),
    );

    expect(orders.size).toBeGreaterThan(1);
    for (const cards of decks) {
      expect(cards).toHaveLength(DECK_SIZE);
      expect(cards.slice(FIRST_QUESTION).map((card) => ('field' in card ? card.field : null))).toEqual(['goal', 'experience']);
      expect(new Set(cards.slice(0, FIRST_QUESTION))).toEqual(new Set(ACTIVITIES));
    }
  });

  it('카드에 쓰는 그림이 모두 있다', () => {
    const iconSources = deck.flatMap((card) =>
      'field' in card ? Object.values(card.answers).map((answer) => answer.iconSrc) : [card.iconSrc],
    );

    for (const iconSrc of iconSources) expect(existsSync(`public${iconSrc}`), iconSrc).toBe(true);
  });
});
