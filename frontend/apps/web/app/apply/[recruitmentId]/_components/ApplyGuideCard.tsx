'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/app/_lib/cn';
import { MarkdownProse } from '@/components/markdown/MarkdownProse';

type Props = {
  content: string;
};

// 모바일에서만 본문을 약 3줄 높이(본문 줄 높이 14.5px×1.75 의 3배)로 접는다 — 긴 공고가 질문을 화면 밖으로 밀어내지 않게. 데스크톱은 항상 전부 보인다.
const COLLAPSED_BODY_CLASS = 'max-lg:max-h-[4.75rem] max-lg:overflow-hidden';
// 넘쳐서 잘릴 때만 아래를 흐리게 한다 — 줄 중간 잘림을 가리고, 짧은 공고의 마지막 줄은 흐리지 않는다(mask 는 레이아웃·측정과 무관).
const COLLAPSED_FADE_CLASS = 'max-lg:[mask-image:linear-gradient(to_bottom,black_60%,transparent)]';

export function ApplyGuideCard({ content }: Props) {
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  // 접힌 높이보다 내용이 큰지 재서 토글을 보인다. 펼친 동안은 재지 않는다(펼치면 넘침이 사라져 '접기'가 없어지므로).
  // 폭이 바뀌면(브레이크포인트 통과 포함) ResizeObserver 로 다시 잰다.
  // shortcut: ResizeObserver 가 없는 브라우저는 첫 측정만 한다 — 그런 브라우저가 지원 대상에 들면 resize 리스너로 바꾼다.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body === null || expanded) return;
    // 임계 14px: 마지막 블록 아래 여백(12px)은 넘지만 한 줄(약 25px)보다 작다 — 꼭 3줄인 공고를 넘침으로 재지 않게.
    const measure = () => setOverflowing(body.scrollHeight > body.clientHeight + 14);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <section aria-label="모집 안내" className="rounded-lg bg-paper px-5 py-[18px] forced-colors:border lg:px-7 lg:py-6">
      <h2 className="mb-2 text-[15px] font-semibold text-ink-deep lg:mb-3">모집 안내</h2>
      {/* 접힌 본문 안 링크로 키보드 포커스가 들어오면 펼친다 — 잘린 곳에 포커스가 숨지 않게(React onFocus 는 버블링). */}
      <div
        ref={bodyRef}
        id={bodyId}
        onFocus={() => {
          if (overflowing && !expanded) setExpanded(true);
        }}
        className={cn(!expanded && COLLAPSED_BODY_CLASS, !expanded && overflowing && COLLAPSED_FADE_CLASS)}
      >
        {/* 첫 블록(## 제목 등)의 위 여백을 없앤다 — 접힌 상자 안에서 여백이 줄을 잡아먹지 않게. */}
        <MarkdownProse content={content} className="text-[14.5px] lg:text-[15px] [&>:first-child]:mt-0" />
      </div>
      {overflowing && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((previous) => !previous)}
          className="-mb-2 mt-1 inline-flex min-h-11 items-center gap-1 rounded-md text-[13.5px] font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:hidden"
        >
          {expanded ? '접기' : '모두 보기'}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')}
          />
        </button>
      )}
    </section>
  );
}
