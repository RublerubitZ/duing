'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/app/_lib/cn';
import { MarkdownProse } from '@/components/markdown/MarkdownProse';
import { FOCUS_SCROLL_MARGIN_CLASS, PROGRAMMATIC_FOCUS_RING_CLASS } from './ApplyAnswersStep';

import type { Ref } from 'react';

type Props = {
  content: string;
  /** 임시저장 복원 안내를 닫으면 ApplyForm 이 이 제목으로 포커스를 보낸다. */
  headingRef?: Ref<HTMLHeadingElement>;
};

// 모바일에서만 본문을 3줄 높이(줄 높이 14.5px×1.75=25.375px 의 3배)로 접는다 — 긴 공고가 질문을 화면 밖으로 밀어내지 않게. 데스크톱은 항상 전부 보인다.
// 본문 글자가 px 라 접힌 높이·임계도 px 로 둔다.
const COLLAPSED_BODY_CLASS = 'max-lg:max-h-[76px] max-lg:overflow-hidden';
// 잘릴 때 아래를 흐리게 한다 — 줄 중간 잘림을 가린다(mask 는 레이아웃·측정과 무관).
const COLLAPSED_FADE_CLASS = 'max-lg:[mask-image:linear-gradient(to_bottom,black_60%,transparent)]';
// 4줄(약 102px)과 5줄(약 127px) 사이 값 — 내용이 이 이하(4줄 이하 공고)면 접힌 본문(76px)+토글 줄이 펼친 높이와 비슷하거나 커서 접지 않는다.
const COLLAPSE_THRESHOLD_PX = 124;
// 접은 뒤 토글을 상단 바 아래로 들일 때 바와 띄우는 거리.
const COLLAPSED_TOGGLE_GAP_PX = 12;

export function ApplyGuideCard({ content, headingRef }: Props) {
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  // 펼친 높이가 임계를 넘는지 재서 접는다. 넘지 않으면 접힘 클래스를 붙이지 않으므로 첫 렌더는 펼친 채 그리고, 첫 페인트 전에 잰다.
  // 펼친 동안은 재지 않는다(펼친 상태를 유지하며 '접기'를 남긴다). 폭·내용 높이가 바뀌면(브레이크포인트 통과, 늦은 이미지·글꼴) 다시 잰다 —
  // 접힌 감싸개는 높이가 고정이라 안쪽 마크다운 루트도 함께 본다.
  // shortcut: ResizeObserver 가 없는 브라우저는 첫 측정만 한다 — 그런 브라우저가 지원 대상에 들면 resize 리스너로 바꾼다.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body === null || expanded) return;
    const measure = () => setOverflowing(body.scrollHeight > COLLAPSE_THRESHOLD_PX);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    const markdownRoot = body.firstElementChild;
    if (markdownRoot !== null) observer.observe(markdownRoot);
    return () => observer.disconnect();
  }, [expanded]);

  // 아래쪽 '접기'로 접으면 본문이 줄어 토글이 화면 위로 사라질 수 있다 — 접힘을 DOM 에 반영한 뒤 상단 바 아래에 없을 때만 들인다.
  // 상시 scroll-margin 은 탭할 때 화면을 튀게 해 쓰지 않고, 상단 바의 실제 아래쪽을 잰다(짧은 화면에서 바가 흐름에 있으면 0 이하 → 화면 위 끝).
  function handleToggleClick() {
    if (!expanded) {
      setExpanded(true);
      return;
    }
    flushSync(() => setExpanded(false));
    const toggle = toggleRef.current;
    if (toggle === null) return;
    const header = document.querySelector('[data-apply-sticky-header]');
    const visibleTop = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
    const toggleTop = toggle.getBoundingClientRect().top;
    if (toggleTop < visibleTop) window.scrollBy({ top: toggleTop - visibleTop - COLLAPSED_TOGGLE_GAP_PX });
  }

  return (
    <section aria-label="모집 안내" className="rounded-lg bg-paper px-5 py-[18px] forced-colors:border lg:px-7 lg:py-6">
      <h2
        ref={headingRef}
        className={cn('mb-2 rounded-md text-[15px] font-semibold text-ink-deep lg:mb-3', FOCUS_SCROLL_MARGIN_CLASS, PROGRAMMATIC_FOCUS_RING_CLASS)}
      >
        모집 안내
      </h2>
      {/* 접힌 본문 안 링크로 키보드 포커스가 들어오면 펼친다 — 잘린 곳에 포커스가 숨지 않게(React onFocus 는 버블링). */}
      <div
        ref={bodyRef}
        id={bodyId}
        onFocus={(event) => {
          if (!overflowing || expanded) return;
          // 브라우저는 접힌 상자 안을 스크롤해 링크를 보인 뒤 focus 를 알린다 — 펼치면 그 스크롤이 풀려 링크가 화면 밖으로 밀릴 수 있어, 펼친 배치에서 다시 보이게 한다.
          const focusedElement = event.target;
          flushSync(() => setExpanded(true));
          focusedElement.scrollIntoView({ block: 'nearest' });
        }}
        className={cn(overflowing && !expanded && [COLLAPSED_BODY_CLASS, COLLAPSED_FADE_CLASS])}
      >
        {/* 첫 블록(## 제목 등)의 위 여백을 없앤다 — 접힌 상자 안에서 여백이 줄을 잡아먹지 않게.
            leading 은 글자 크기 클래스 뒤에 둔다 — 앞에 두면 tailwind-merge 가 글자 크기와 함께 공용 기본 행간(1.75)을 지운다.
            break-words 는 띄어쓰기 없는 긴 주소가 카드 밖으로 넘치지 않게, 링크의 scroll-margin 은 키보드 포커스가 고정 바에 가리지 않게(바가 흐름에 있는 짧은 화면은 0).
            0 으로 덮는 쪽도 같은 [&_a:focus-visible] 를 겹쳐야 선택자 우선순위가 같아진다. */}
        <MarkdownProse
          content={content}
          className="text-[14.5px] lg:text-[15px] leading-[1.75] break-words [&>:first-child]:mt-0 [&_a:focus-visible]:scroll-mb-28 [&_a:focus-visible]:scroll-mt-28 max-lg:[@media(max-height:400px)]:[&_a:focus-visible]:scroll-m-0"
        />
      </div>
      {overflowing && (
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={handleToggleClick}
          className="-mb-2 mt-1 inline-flex min-h-11 items-center gap-1 rounded-md text-[13.5px] font-semibold text-ink focus-visible:scroll-mb-28 focus-visible:scroll-mt-28 max-lg:[@media(max-height:400px)]:focus-visible:scroll-m-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:hidden"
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
