'use client';

import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { cn } from '../../../_lib/cn';
import { STATUS_FILTER_LABEL, STATUS_FILTER_ORDER, type StatusFilter } from '../_lib/clubStatus';

type Props = {
  value: StatusFilter;
  onChange: (next: StatusFilter) => void;
  /** 선택된 탭 버튼을 받을 곳 — 목록이 신호 조건 해제 뒤 이 탭으로 포커스를 옮긴다(동아리 신호 스펙 §8-3). */
  selectedTabRef?: RefObject<HTMLButtonElement | null>;
  /** 모바일에서 '승인 대기'를 뺀다 — 목록 위 상자가 따로 보여 준다. */
  hidesPendingBelowMd?: boolean;
};

export function AdminClubStatusFilter({ value, onChange, selectedTabRef, hidesPendingBelowMd = false }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement>(null);

  // 주소(?status=INACTIVE_PENDING)로 끝쪽 탭에 도착하면 좁은 폭에서 선택 탭이 감싸개 밖에 걸친다 — 처음 그릴 때만 당긴다.
  // 눌러서 바꾼 탭은 이미 보이고, 주소가 바뀌면 목록 페이지가 key 로 다시 마운트한다.
  // 가로만 당긴다(scrollIntoView 는 창 세로 스크롤까지 움직일 수 있어 쓰지 않는다 — MyPageTabs 와 같다).
  // 페인트 전에 당긴다 — useEffect 면 맞추기 전 위치가 한 프레임 그려진다.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const activeTab = activeTabRef.current;
    if (!scroller || !activeTab) return;
    const EDGE = 16;
    const activeTabRight = activeTab.offsetLeft - scroller.offsetLeft + activeTab.offsetWidth;
    if (activeTabRight > scroller.clientWidth) scroller.scrollLeft = activeTabRight - scroller.clientWidth + EDGE;
  }, []);

  return (
    // 6탭 알약은 줄바꿈하면 테두리가 깨진다 — 좁은 폭(약 460px 미만)에서는 묶음째 가로로 스크롤한다.
    // 탭 묶음은 w-max 로 내용 폭을 지킨다(없으면 버튼이 줄어들어 글자가 두 줄로 접힌다).
    // 모바일(768px 미만)은 낱개 알약 — 화면 끝까지 밀리고, 스크롤 상자에 초점 테두리가 잘리지 않게 여백을 둔다.
    <div
      ref={scrollerRef}
      className="max-w-full overflow-x-auto max-md:-mx-4 max-md:max-w-none max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
    >
      <div
        role="tablist"
        aria-label="동아리 상태 필터"
        className="border-line bg-paper inline-flex w-max rounded-full border p-1 max-md:gap-2 max-md:border-0 max-md:bg-transparent max-md:p-0"
      >
        {STATUS_FILTER_ORDER.map((filter) => {
          const isActive = filter === value;
          return (
            <button
              key={filter}
              ref={
                isActive
                  ? (tabButton: HTMLButtonElement | null) => {
                      activeTabRef.current = tabButton;
                      if (selectedTabRef) selectedTabRef.current = tabButton;
                    }
                  : undefined
              }
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => onChange(filter)}
              className={cn(
                'rounded-full px-3.5 py-1 text-[12.5px] font-semibold transition-colors',
                'max-md:min-h-11 max-md:px-4 max-md:text-[13px]',
                isActive ? 'bg-ink text-white' : 'text-charcoal-3 hover:text-ink max-md:bg-paper max-md:text-charcoal-2',
                hidesPendingBelowMd && filter === 'PENDING_APPROVAL' && 'max-md:hidden',
              )}
            >
              {STATUS_FILTER_LABEL[filter]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
