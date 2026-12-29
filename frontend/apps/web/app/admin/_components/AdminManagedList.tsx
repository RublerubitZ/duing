'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Ellipsis } from 'lucide-react';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

/** 공지·FAQ·이벤트·배너의 모바일(768px 미만) 목록 — 흰 카드 하나에 한 줄씩 놓는다. */
export function AdminManagedList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line/60 rounded-lg bg-paper forced-colors:border">{children}</ul>;
}

type AdminManagedRowProps = {
  href: Route;
  /** 고정 핀처럼 제목에 붙는 표시까지 넣는다. 두 줄에서 줄이고 전체는 시트 제목에 보인다. */
  title: ReactNode;
  meta: ReactNode;
  lead?: ReactNode;
  badges?: ReactNode;
  manageLabel: string;
  onManage: (trigger: HTMLElement) => void;
};

/** 줄을 누르면 수정, 오른쪽 ⋯ 를 누르면 관리 시트. */
export function AdminManagedRow({ href, title, meta, lead, badges, manageLabel, onManage }: AdminManagedRowProps) {
  return (
    <li className="flex items-center pr-1.5">
      <Link
        href={href}
        className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-4 pr-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
      >
        {lead}{' '}
        <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
          <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink-deep">{title}</span>{' '}
          <span className="mt-0.5 block text-[13px] text-charcoal-2">{meta}</span>
        </span>{' '}
        {badges}
      </Link>
      <button
        type="button"
        aria-label={manageLabel}
        aria-haspopup="dialog"
        onClick={(event) => onManage(event.currentTarget)}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
      >
        <Ellipsis size={20} aria-hidden />
      </button>
    </li>
  );
}

/**
 * ⋯ 로 연 시트의 대상과, 시트·확인 창이 닫힌 뒤의 초점 — 네 목록의 규칙이 같다.
 * 대상은 id 로만 들고 받은 목록에서 다시 찾는다(아직 못 받았으면 items 는 undefined).
 */
export function useManagedRow<TItem extends { id: number }>(items: readonly TItem[] | undefined) {
  const isBelowMd = useIsBelowMd();
  const [managedId, setManagedId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  // 닫힘 처리는 마지막 렌더의 함수로 불린다 — 상태로 두면 닫기 직전의 변경이 반영되지 않는다.
  const isDecidedRef = useRef(false);

  const item = (isBelowMd && items?.find((each) => each.id === managedId)) || null;
  // 받은 목록에서 빠졌거나 데스크탑 폭이 되면 시트를 닫은 것으로 친다 — id 를 남기면 나중에 저절로 다시 열린다.
  if (managedId !== null && (!isBelowMd || (items && item === null))) setManagedId(null);

  const focusList = (event: Event) => {
    event.preventDefault();
    listRef.current?.focus({ preventScroll: true });
  };

  return {
    isBelowMd,
    item,
    open: (id: number, trigger: HTMLElement) => {
      isDecidedRef.current = false;
      triggerRef.current = trigger;
      setManagedId(id);
    },
    close: () => setManagedId(null),
    /** 처리에 성공했을 때 — 다시 받은 목록에서 그 줄이 빠질 수 있어 초점은 목록으로 보낸다. */
    finish: () => {
      isDecidedRef.current = true;
      setManagedId(null);
    },
    handleSheetCloseFocus: (event: Event) => {
      // 순서를 옮겨 다음 쪽으로 넘어간 FAQ 처럼 ⋯ 가 이미 없을 때도 목록으로 보낸다.
      if (isDecidedRef.current || !triggerRef.current?.isConnected) return focusList(event);
      // Safari 는 누른 버튼에 초점을 주지 않아, 그대로 두면 ⋯ 가 아니라 목록 상자로 돌아간다.
      event.preventDefault();
      triggerRef.current.focus({ preventScroll: true });
    },
    handleConfirmCloseFocus: (event: Event) => {
      if (isBelowMd && isDecidedRef.current) focusList(event);
    },
    /** 목록을 감싼 상자에 편다 — 쪽을 넘기면 목록이 잠시 비므로 초점을 받는 이 상자는 늘 그려 둔다. 데스크탑에는 아무 표지도 더하지 않는다. */
    listBoxProps: (label: string) => ({
      ref: listRef,
      ...(isBelowMd && {
        role: 'group',
        'aria-label': label,
        tabIndex: -1,
        'data-pagination-anchor': '',
        className: 'scroll-mt-16 outline-none',
      }),
    }),
  };
}
