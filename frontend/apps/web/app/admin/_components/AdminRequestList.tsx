'use client';

import type { Route } from 'next';
import Link from 'next/link';

import { cn } from '@/app/_lib/cn';

export type AdminRequestBadge = { label: string; className: string };

type AdminRequestListItem = {
  id: number;
  href: Route;
  title: string;
  badge: AdminRequestBadge;
  detail: string;
  timestamp: string;
};

type Props = {
  items: readonly AdminRequestListItem[];
  emptyText: string;
};

/** 신고·문의·홍보 요청·회장 승계의 모바일(768px 미만) 목록 — 카드 전체가 상세로 가는 링크다. */
export function AdminRequestList({ items, emptyText }: Props) {
  if (items.length === 0) {
    return <p className="py-12 text-center text-[13px] text-charcoal-3">{emptyText}</p>;
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            className="block rounded-lg bg-paper p-4 text-[13px] text-charcoal-2 [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink forced-colors:border"
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-keep text-[15px] font-semibold leading-snug text-ink-deep">
                {item.title}
              </span>{' '}
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                  item.badge.className,
                )}
              >
                {item.badge.label}
              </span>
            </span>{' '}
            <span className="mt-1.5 block break-keep">{item.detail}</span>{' '}
            <span className="mt-0.5 block text-xs">{item.timestamp}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
