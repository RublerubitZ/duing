'use client';

import { motion, useMotionValue, useReducedMotion, useTransform, type PanInfo } from 'framer-motion';
import { useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

import type { Side } from '../_lib/cardDeck';

/** 이만큼 밀어야 고른 것으로 본다. */
const SWIPE_DISTANCE = 90;
/** 이보다 덜 움직인 것은 흔들린 누름이다. */
const TAP_WOBBLE = 10;
const FLY_DISTANCE = 560;
const FLY_ROTATION = 22;
const STACK_TILT = [0, -4, 4];
const LIFT_EASE = [0.2, 0.7, 0.2, 1] as const;
const LEAVE_TARGET: Record<Side, { x: number; y: number }> = {
  left: { x: -FLY_DISTANCE, y: 40 },
  right: { x: FLY_DISTANCE, y: 40 },
  neutral: { x: 0, y: -900 },
};

type Props = {
  /** 0 이 맨 위. 뒤에 겹친 카드는 보이기만 한다. */
  depth: number;
  /** 날아가는 쪽. null 이면 제자리. */
  leavingTo: Side | null;
  leftLabel: string;
  rightLabel: string;
  isQuestion: boolean;
  onSwipe: (side: Side) => void;
  children: ReactNode;
};

/** 좌우로 미는 카드 한 장. 세로로 미는 것은 화면 스크롤로 남는다. */
export function SwipeCard({ depth, leavingTo, leftLabel, rightLabel, isQuestion, onSwipe, children }: Props) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-FLY_DISTANCE, 0, FLY_DISTANCE], [-FLY_ROTATION, 0, FLY_ROTATION]);
  const leftMarkOpacity = useTransform(x, [-SWIPE_DISTANCE, 0], [1, 0]);
  const rightMarkOpacity = useTransform(x, [0, SWIPE_DISTANCE], [0, 1]);
  const reduceMotion = useReducedMotion();
  const dragDistanceRef = useRef(0);
  const isTop = depth === 0;

  function handleDragEnd(event: MouseEvent | TouchEvent | PointerEvent, { offset }: PanInfo) {
    // click 은 이보다 먼저 온다 — 비워 두지 않으면 다음에 키보드로 누른 답까지 막힌다.
    dragDistanceRef.current = 0;
    // 시스템이 터치를 가져간 것은 손을 뗀 것이 아니다.
    if (event.type === 'pointercancel') return;
    if (Math.abs(offset.x) > SWIPE_DISTANCE) onSwipe(offset.x > 0 ? 'right' : 'left');
  }

  /** 답 버튼 위에서 시작한 밀기가 끝날 때 그 버튼이 눌리지 않게 한다. */
  function ignoreClickAfterDrag(event: ReactMouseEvent) {
    if (dragDistanceRef.current <= TAP_WOBBLE) return;
    event.preventDefault();
    event.stopPropagation();
  }

  const markClass = cn(
    'pointer-events-none absolute top-[22px] z-[1] rounded-xl px-3.5 py-1.5 text-[18px] font-extrabold',
    isQuestion && 'bg-ink text-white',
  );

  return (
    <motion.div
      inert={!isTop}
      className="pointer-events-none absolute inset-0 grid place-items-center"
      style={{ zIndex: STACK_TILT.length - depth }}
      initial={false}
      animate={{ rotate: STACK_TILT[depth] ?? 0, y: depth * 6 }}
      transition={{ duration: 0.35, ease: LIFT_EASE }}
    >
      <motion.article
        className={cn(
          'pointer-events-auto relative grid select-none text-center shadow-2 forced-colors:border',
          'cursor-grab rounded-xl active:cursor-grabbing',
          isQuestion
            ? 'h-[min(440px,96%)] w-[min(350px,100%)] content-evenly bg-sage-mist px-4 pb-4 pt-[22px]'
            : 'h-[min(380px,94%)] w-[min(310px,86%)] content-center justify-items-center gap-1.5 bg-paper px-4',
        )}
        style={{ x, rotate }}
        drag={isTop && leavingTo === null ? 'x' : false}
        dragSnapToOrigin
        dragMomentum={false}
        onPointerDownCapture={() => {
          dragDistanceRef.current = 0;
        }}
        onDrag={(_event, { offset }) => {
          dragDistanceRef.current = Math.max(dragDistanceRef.current, Math.abs(offset.x));
        }}
        onDragEnd={handleDragEnd}
        onClickCapture={ignoreClickAfterDrag}
        // 동작 줄이기에서는 옮기기가 순간 이동이 되어 넓은 화면 옆에 카드가 걸쳐 보인다 — 제자리에서 흐려지게 한다.
        animate={
          leavingTo === null ? { x: 0, y: 0 } : reduceMotion ? { x: 0, y: 0, opacity: 0 } : LEAVE_TARGET[leavingTo]
        }
        transition={{ duration: 0.38, ease: LIFT_EASE }}
      >
        <motion.span
          aria-hidden
          style={{ opacity: rightMarkOpacity, rotate: -8 }}
          className={cn(markClass, 'left-5', !isQuestion && 'bg-ink text-white')}
        >
          {rightLabel}
        </motion.span>
        <motion.span
          aria-hidden
          style={{ opacity: leftMarkOpacity, rotate: 8 }}
          className={cn(markClass, 'right-5', !isQuestion && 'bg-graysoft text-charcoal-2')}
        >
          {leftLabel}
        </motion.span>
        {children}
      </motion.article>
    </motion.div>
  );
}
