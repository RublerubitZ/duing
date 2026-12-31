'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Menu, Plus } from 'lucide-react';

import { ArrowLeft } from '@/components/duing/Icon';

import { cn } from '../_lib/cn';
import { NotificationBell } from './NotificationBell';

export type ConsoleHeaderTab = {
  href: Route;
  label: string;
  active: boolean;
  /** 처리 대기 건수 — 0 이면 넘기지 않는다. */
  count?: number;
};

export type ConsoleMobileHeaderProps = {
  /** 두 콘솔은 구조가 같고 색만 다르다 — 운영진은 진한 초록, 총동연은 흰 바탕. */
  tone: 'operator' | 'admin';
  /** 30px 상자에 채울 로고. 장식이라 읽지 않는다. */
  logo: ReactNode;
  /** 소속 — 동아리 이름 또는 총동연 관리자. */
  owner: string;
  /** 화면 이름. 경로 표에 없는 화면이면 비운다. */
  title?: string;
  /** 큰 제목 아래 한 줄 요약. 아직 값이 없어도 넘기면 줄 자리를 지킨다. */
  summary?: ReactNode;
  /** 큰 제목 오른쪽의 주 버튼 — 새로 만들기처럼 다른 화면으로 가는 일 하나. */
  action?: { href: Route; label: string };
  /** 한 단계 위 화면. 메뉴 화면이면 비운다. */
  backHref?: Route;
  /** 한 줄 아래에 큰 제목과 이동 탭을 둔다. */
  expanded?: boolean;
  /** 같은 묶음의 화면들 — 둘 이상일 때만 보인다. */
  tabs?: ConsoleHeaderTab[];
  /** 이동 탭 묶음 이름(모집·운영 …). */
  tabsLabel?: string;
  menuLabel: string;
  onOpenMenu: () => void;
};

const TONE_CLASS = {
  operator: {
    bar: 'bg-console text-cream',
    button: 'hover:bg-white/10 focus-visible:ring-sage',
    owner: 'text-cream/75',
    expanded: 'bg-gradient-to-b from-console to-console-deep text-cream',
    summary: 'text-cream/80',
    action: 'bg-cream text-ink-deep focus-visible:ring-sage',
    tab: 'text-cream/80 focus-visible:ring-sage',
    activeTab: 'text-white',
    activeBar: 'bg-sage',
  },
  admin: {
    bar: 'bg-paper text-ink',
    button: 'hover:bg-graysoft focus-visible:ring-ink',
    owner: 'text-charcoal-3',
    expanded: 'bg-paper text-ink-deep',
    summary: 'text-charcoal-2',
    action: 'btn-primary focus-visible:ring-ink',
    tab: 'text-charcoal-2 focus-visible:ring-ink',
    activeTab: 'text-ink',
    activeBar: 'bg-ink',
  },
} as const;

/** 고정되는 한 줄의 높이(h-14) — 큰 제목이 이 줄 뒤로 들어갔는지 볼 때도 쓴다. */
const BAR_HEIGHT = 56;

/**
 * 콘솔 모바일(md 미만) 헤더 — 고정되는 한 줄과, 내리면 함께 올라가는 큰 제목·이동 탭.
 *
 * 둘을 상자 하나로 묶지 않는다 — sticky 는 부모 상자 안에서만 붙어 있어, 묶으면 한 줄도 함께 올라간다.
 * no-print 는 둘 다 필요하다 — A4 인쇄 폭은 768px 보다 좁아 md:hidden 이 걸리지 않는다.
 */
export function ConsoleMobileHeader({
  tone,
  logo,
  owner,
  title,
  summary,
  action,
  backHref,
  expanded = false,
  tabs = [],
  tabsLabel,
  menuLabel,
  onOpenMenu,
}: ConsoleMobileHeaderProps) {
  const color = TONE_CLASS[tone];
  const buttonClass = cn(
    'grid h-11 w-11 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2 motion-safe:transition-colors',
    color.button,
  );

  const [titleHidden, setTitleHidden] = useState(false);
  // 큰 제목이 나타날 때마다 관찰을 다시 붙인다 — 큰 제목이 없는 상세 화면에서 메뉴 화면으로 옮겨 와도 접히게.
  const bigTitleRef = useCallback((bigTitle: HTMLParagraphElement | null) => {
    if (!bigTitle || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries[entries.length - 1];
        if (latest) setTitleHidden(!latest.isIntersecting);
      },
      { rootMargin: `-${BAR_HEIGHT}px 0px 0px 0px` },
    );
    observer.observe(bigTitle);
    return () => {
      observer.disconnect();
      setTitleHidden(false);
    };
  }, []);
  // 요약이 있으면 아래 여백은 요약이 갖는다.
  const titleGap = tabs.length > 1 ? 'pb-2' : 'pb-[18px]';
  const showsTitleInBar = title !== undefined && (!expanded || titleHidden);

  // 지금 탭을 가운데로 당긴다. scrollIntoView 는 창의 세로 스크롤까지 움직일 수 있어 줄의 가로 위치만 바꾼다.
  const stripRef = useRef<HTMLElement>(null);
  // 건수가 늦게 붙거나 탭이 끼어들면 줄 길이가 달라지므로 그때도 다시 당긴다.
  const stripKey = tabs.map((tab) => [tab.href, tab.active, tab.count].join()).join(' ');
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const activeTab = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !activeTab) return;
    strip.scrollLeft = activeTab.offsetLeft - (strip.clientWidth - activeTab.offsetWidth) / 2;
  }, [stripKey]);

  return (
    <>
      <div className={cn('no-print sticky top-0 z-30 flex h-14 items-center px-1.5 md:hidden', color.bar)}>
        <button type="button" onClick={onOpenMenu} aria-label={menuLabel} className={buttonClass}>
          <Menu size={22} aria-hidden />
        </button>
        {backHref && (
          <Link href={backHref} aria-label="뒤로" className={cn(buttonClass, '-ml-1.5')}>
            <ArrowLeft size={22} />
          </Link>
        )}
        <span
          aria-hidden
          className="relative ml-1 grid h-[30px] w-[30px] shrink-0 place-items-center overflow-hidden rounded-[10px]"
        >
          {logo}
        </span>
        <div className="ml-2.5 min-w-0 flex-1">
          <p className={cn('truncate', showsTitleInBar ? cn('text-xs', color.owner) : 'text-[14px] font-semibold')}>
            {owner}
          </p>
          {showsTitleInBar && (
            // 큰 제목이 있는 화면에서는 같은 이름이 바로 아래에 있으므로 두 번 읽히지 않게 한다.
            <p aria-hidden={expanded || undefined} className="truncate text-[16px] font-semibold leading-snug">
              {title}
            </p>
          )}
        </div>
        <div className="ml-1 mr-0.5 shrink-0">
          <NotificationBell onDark={tone === 'operator'} />
        </div>
      </div>

      {expanded && title !== undefined && (
        <div className={cn('no-print overflow-hidden rounded-b-lg md:hidden', color.expanded)}>
          <BigTitleRow action={action} actionClass={color.action}>
            <p
              ref={bigTitleRef}
              className={cn('px-4 pt-0.5 text-[22px] font-bold leading-snug', summary === undefined && titleGap)}
            >
              {title}
            </p>
            {summary !== undefined && (
              <p className={cn('box-content min-h-5 px-4 text-[13px] leading-5', titleGap, color.summary)}>{summary}</p>
            )}
          </BigTitleRow>
          {tabs.length > 1 && (
            <nav
              ref={stripRef}
              aria-label={`${tabsLabel ?? ''} 화면 이동`.trim()}
              className="relative flex overflow-x-auto px-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {tabs.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={tab.active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-[46px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 text-[14px] outline-none',
                    // 가로 스크롤 상자라 바깥쪽 포커스 링은 위아래가 잘린다 — 안쪽에 그린다.
                    'focus-visible:ring-2 focus-visible:ring-inset',
                    color.tab,
                    tab.active ? cn('font-semibold', color.activeTab) : 'font-medium',
                  )}
                >
                  {tab.label}
                  {tab.count !== undefined && (
                    <span className="min-w-[18px] rounded-full bg-coral/15 px-[5px] text-center text-xs font-bold leading-[18px] tabular-nums text-coral-deep">
                      {tab.count}
                      <span className="sr-only"> 건 처리 대기</span>
                    </span>
                  )}
                  {tab.active && (
                    <span aria-hidden className={cn('absolute inset-x-2.5 bottom-[7px] h-[3px] rounded-full', color.activeBar)} />
                  )}
                </Link>
              ))}
            </nav>
          )}
        </div>
      )}
    </>
  );
}

/** 큰 제목과 요약 — 주 버튼이 있으면 그 오른쪽에 나란히 놓는다. 없으면 감싸지 않는다. */
function BigTitleRow({
  action,
  actionClass,
  children,
}: Pick<ConsoleMobileHeaderProps, 'action'> & { actionClass: string; children: ReactNode }) {
  if (action === undefined) return children;
  return (
    <div className="flex items-center justify-between gap-2 pr-4">
      <div className="min-w-0">{children}</div>
      <Link
        href={action.href}
        className={cn(
          'btn min-h-11 shrink-0 gap-1 whitespace-nowrap px-4 py-0 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
          actionClass,
        )}
      >
        <Plus size={16} aria-hidden />
        {action.label}
      </Link>
    </div>
  );
}
