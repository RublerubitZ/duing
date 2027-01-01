'use client';

import { motion } from 'framer-motion';
import { PenLine, Undo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ClubRecommendationChoices } from '@duing/types';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { cn } from '@/app/_lib/cn';

import {
  ACTIVITIES,
  DECK_SIZE,
  FIRST_QUESTION,
  MAX_LIKES,
  START_PROGRESS,
  advance,
  createDeck,
  isEmptyHanded,
  toChoices,
  type DeckCard,
  type DeckProgress,
  type Side,
} from '../_lib/cardDeck';
import { ScreenHeading } from './ScreenHeading';
import { SwipeCard } from './SwipeCard';

/** 카드가 날아가는 동안 — 이 사이의 누름은 받지 않는다. */
const LEAVE_MS = 300;
const VISIBLE_CARDS = 3;
const ANSWER_SIDES: readonly Side[] = ['left', 'right', 'neutral'];

const titleOf = (card: DeckCard) => ('field' in card ? card.title : card.label);

type Props = {
  takesFocus: boolean;
  /** 직접 적기 창이 떠 있는 동안에는 방향키를 받지 않는다. */
  isWishOpen: boolean;
  onWriteWish: () => void;
  onComplete: (choices: ClubRecommendationChoices) => void;
};

/** 활동 카드를 밀어 고르고, 질문 두 장에 답한다. */
export function CardDeck({ takesFocus, isWishOpen, onWriteWish, onComplete }: Props) {
  const { addToast } = useToast();
  const [deck] = useState(createDeck);
  const [progress, setProgress] = useState(START_PROGRESS);
  const [history, setHistory] = useState<DeckProgress[]>([]);
  const [leavingTo, setLeavingTo] = useState<Side | null>(null);
  const [announcement, setAnnouncement] = useState('');

  // leavingTo 는 다음 렌더에야 바뀐다 — 빠르게 두 번 눌러도 한 장만 넘어가게 타이머로 바로 막는다.
  const leaveTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    },
    [],
  );

  const topCardTitleId = useId();
  const screenRef = useRef<HTMLDivElement>(null);
  const cardAreaRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // 누른 버튼이 사라지는 동작 뒤에는 제목으로 초점을 옮긴다 — 제목이 바뀐 다음에 옮겨야 새 제목을 읽는다.
  const shouldFocusHeadingRef = useRef(false);
  useEffect(() => {
    if (!shouldFocusHeadingRef.current) return;
    shouldFocusHeadingRef.current = false;
    headerRef.current?.querySelector('h1')?.focus({ preventScroll: true });
  });

  const isAsking = progress.position >= FIRST_QUESTION;

  function choose(side: Side) {
    const card = deck[progress.position];
    if (card === undefined || leaveTimerRef.current !== null) return;
    const next = advance(progress, card, side);
    const nextCard = deck[next.position];
    setLeavingTo(side);
    // 초점은 버튼에 그대로 있다 — 바뀐 카드가 무엇인지 함께 알린다.
    setAnnouncement(
      ('field' in card
        ? `${card.answers[side].label} 골랐어요`
        : `${card.label} ${side === 'right' ? '끌려요' : '별로예요'}. 고른 활동 ${next.likes.length}개`) +
        (nextCard && !isEmptyHanded(next) ? `. 다음은 ${titleOf(nextCard)}` : ''),
    );
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      // 마지막 장은 날아간 채로 둔다 — 기다리는 화면으로 바뀌기 전에 되돌아와 보이지 않게.
      if (next.position === DECK_SIZE) onComplete(toChoices(next));
      // 바로 그린다 — 다시 그리기 전에 온 누름이 앞 카드의 답으로 들어가지 않게.
      else flushSync(() => moveTo(next));
    }, LEAVE_MS);
  }

  function moveTo(next: DeckProgress) {
    setLeavingTo(null);
    const hasFocusInCard = cardAreaRef.current?.contains(document.activeElement) ?? false;
    shouldFocusHeadingRef.current = hasFocusInCard || next.position === FIRST_QUESTION;
    if (isEmptyHanded(next)) {
      setHistory([]);
      setProgress(START_PROGRESS);
      addToast('끌리는 게 없었네요. 다시 보거나 직접 적어 보세요');
      return;
    }
    setHistory((past) => [...past, progress]);
    setProgress(next);
  }

  function undo() {
    const previous = history.at(-1);
    if (previous === undefined || leaveTimerRef.current !== null) return;
    shouldFocusHeadingRef.current = history.length === 1;
    setHistory(history.slice(0, -1));
    setProgress(previous);
    const returnedCard = deck[previous.position];
    setAnnouncement(
      `되돌렸어요. 고른 활동 ${previous.likes.length}개${returnedCard ? `. 지금은 ${titleOf(returnedCard)}` : ''}`,
    );
  }

  function finishPicking() {
    if (leaveTimerRef.current !== null) return;
    moveTo({ ...progress, position: FIRST_QUESTION });
  }

  useEffect(() => {
    if (isWishOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      // Alt·⌘ + 방향키는 브라우저의 뒤로·앞으로다. 누르고 있어도 한 장만 넘긴다.
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      // 열린 계정 메뉴에서 누른 방향키가 뒤의 카드를 넘기지 않게 한다.
      const pressedOn = event.target;
      if (pressedOn !== document.body && !(pressedOn instanceof Node && screenRef.current?.contains(pressedOn))) return;
      if (event.key === 'ArrowLeft') choose('left');
      if (event.key === 'ArrowRight') choose('right');
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const title = !isAsking
    ? '끌리는 활동을 모아요'
    : progress.position === FIRST_QUESTION
      ? '이제 두 장 남았어요'
      : '마지막 한 장이에요';

  return (
    // ph-no-capture: 자동 수집은 글자를 가려도 누른 버튼의 순번을 보내, 질문의 답이 드러난다.
    <div
      ref={screenRef}
      className="ph-no-capture mx-auto grid h-[min(calc(100dvh-64px),860px)] min-h-[500px] max-w-[520px] grid-rows-[auto_1fr_auto] gap-4 px-5 pb-[calc(1.125rem+env(safe-area-inset-bottom))] pt-4 xl:h-[min(calc(100dvh-80px),860px)]"
    >
      <header ref={headerRef} className="grid gap-2">
        <div className="flex min-h-[46px] items-center justify-between gap-2">
          <ScreenHeading takesFocus={takesFocus}>{title}</ScreenHeading>
          {history.length > 0 && (
            <button
              type="button"
              onClick={undo}
              className="-mr-2 inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-md px-2 text-[15px] font-semibold text-charcoal-2 hover:text-ink"
            >
              <Undo2 size={20} aria-hidden />
              되돌리기
            </button>
          )}
        </div>
        <p className="-mt-1.5 text-[15px] text-charcoal-2">
          {isAsking ? '답에 맞춰 AI가 동아리를 찾아 드려요' : '세 개까지 고르면 AI가 동아리를 찾아 드려요'}
        </p>
        <div className="flex min-h-[50px] items-center justify-between gap-2">
          <ul aria-label="고른 활동" className="flex gap-2">
            {Array.from({ length: MAX_LIKES }, (_, index) => {
              const liked = ACTIVITIES.find(({ interest }) => interest === progress.likes[index]);
              return (
                <li
                  key={index}
                  className={cn(
                    'grid h-[50px] w-[50px] place-items-center rounded-2xl border-2 transition-colors',
                    liked ? 'border-ink bg-paper' : 'border-dashed border-sage',
                  )}
                >
                  {liked && (
                    <motion.img
                      key={liked.interest}
                      src={liked.iconSrc}
                      alt={liked.label}
                      width={30}
                      height={30}
                      initial={{ y: 60, scale: 2.2, opacity: 0 }}
                      animate={{ y: 0, scale: 1, opacity: 1 }}
                      transition={{ duration: 0.45, ease: [0.2, 0.9, 0.3, 1.4] }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {!isAsking && progress.likes.length > 0 && (
            <button type="button" onClick={finishPicking} className="btn btn-primary min-h-[46px]">
              다 골랐어요
            </button>
          )}
        </div>
      </header>

      <div ref={cardAreaRef} className="relative">
        {deck.slice(progress.position, progress.position + VISIBLE_CARDS).map((card, depth) =>
          'field' in card ? (
            <SwipeCard
              key={card.field}
              depth={depth}
              leavingTo={depth === 0 ? leavingTo : null}
              leftLabel={card.answers.left.label}
              rightLabel={card.answers.right.label}
              isQuestion
              onSwipe={choose}
            >
              <h2
                id={depth === 0 ? topCardTitleId : undefined}
                className="text-[clamp(22px,3.4dvh,27px)] font-bold leading-tight tracking-tightest text-ink-deep"
              >
                {card.title}
              </h2>
              <div className="grid w-full grid-cols-2 gap-2.5">
                {ANSWER_SIDES.map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => choose(side)}
                    className={cn(
                      'grid content-center items-center justify-items-center rounded-lg bg-paper px-2 text-[18px] font-bold text-ink-deep forced-colors:border',
                      'transition-shadow hover:ring-2 hover:ring-inset hover:ring-sage active:bg-sage-tint active:ring-2 active:ring-inset active:ring-ink',
                      side === 'neutral'
                        ? 'col-span-2 min-h-[clamp(60px,9dvh,76px)] grid-flow-col justify-center gap-3'
                        : 'min-h-[clamp(104px,18dvh,148px)] gap-2.5 py-3',
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 SVG 라 이미지 최적화가 필요 없다. */}
                    <img
                      src={card.answers[side].iconSrc}
                      alt=""
                      draggable={false}
                      className={side === 'neutral' ? 'h-[38px] w-[38px]' : 'h-[clamp(44px,7.5dvh,62px)] w-[clamp(44px,7.5dvh,62px)]'}
                    />
                    {card.answers[side].label}
                  </button>
                ))}
              </div>
            </SwipeCard>
          ) : (
            <SwipeCard
              key={card.interest}
              depth={depth}
              leavingTo={depth === 0 ? leavingTo : null}
              leftLabel="별로예요"
              rightLabel="끌려요"
              isQuestion={false}
              onSwipe={choose}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 SVG 라 이미지 최적화가 필요 없다. */}
              <img
                src={card.iconSrc}
                alt=""
                draggable={false}
                className="mb-[clamp(4px,1.8dvh,16px)] h-[clamp(64px,13dvh,112px)] w-[clamp(64px,13dvh,112px)]"
              />
              <h2
                id={depth === 0 ? topCardTitleId : undefined}
                className="text-[30px] font-bold leading-tight tracking-tightest text-ink-deep"
              >
                {card.label}
              </h2>
              <p className="text-base text-charcoal-3">{card.hint}</p>
            </SwipeCard>
          ),
        )}
      </div>

      {!isAsking && (
        <div data-bottom-bar className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-describedby={topCardTitleId}
            onClick={() => choose('left')}
            className="btn btn-secondary min-h-[60px] text-[18px]"
          >
            별로예요
          </button>
          <button
            type="button"
            aria-describedby={topCardTitleId}
            onClick={() => choose('right')}
            className="btn btn-primary min-h-[60px] text-[18px]"
          >
            끌려요
          </button>
          <button
            type="button"
            onClick={onWriteWish}
            className="col-span-2 flex min-h-[54px] items-center gap-2.5 rounded-md border border-field bg-paper px-[18px] text-left text-base text-charcoal-2 transition-colors hover:border-ink hover:text-ink"
          >
            <PenLine size={20} aria-hidden />
            하고 싶은 걸 직접 적어도 돼요
          </button>
        </div>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
