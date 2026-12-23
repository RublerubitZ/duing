'use client';

import { motion } from 'framer-motion';

import { ScreenHeading } from './ScreenHeading';

const CARD_ICONS = ['/tossface/u1F3B8.svg', '/tossface/u26BD.svg', '/tossface/u1F4DA.svg'];
const SHUFFLE_SECONDS = 1.5;

/** AI 를 기다리는 화면 — 카드 세 장이 차례로 섞인다. 보통 3~10초 걸린다. */
export function FindingView({ takesFocus }: { takesFocus: boolean }) {
  return (
    <section className="grid min-h-[70dvh] place-content-center justify-items-center gap-9 overflow-x-clip px-5 text-center">
      <div aria-hidden className="relative h-[220px] w-[180px]">
        {CARD_ICONS.map((iconSrc, index) => (
          <motion.div
            key={iconSrc}
            className="absolute inset-0 grid place-items-center rounded-xl bg-paper shadow-2 forced-colors:border"
            initial={{ rotate: (index - 1) * 4 }}
            animate={{ x: [0, 78, 0, 0], rotate: [-4, 9, 4, -4], zIndex: [3, 3, 1, 3] }}
            transition={{
              duration: SHUFFLE_SECONDS,
              times: [0, 0.33, 0.66, 1],
              repeat: Infinity,
              delay: (index * SHUFFLE_SECONDS) / CARD_ICONS.length,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 정적 SVG 라 이미지 최적화가 필요 없다. */}
            <img src={iconSrc} alt="" width={72} height={72} />
          </motion.div>
        ))}
      </div>
      <ScreenHeading takesFocus={takesFocus}>
        AI가 동아리 소개를
        <br />
        읽고 있어요
      </ScreenHeading>
    </section>
  );
}
