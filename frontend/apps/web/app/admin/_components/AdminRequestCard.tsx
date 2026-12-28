'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

import type { AdminRequestBadge } from './AdminRequestList';

type Props = {
  /** 첫 줄 — 번호나 작성자와 일시. */
  caption: string;
  badge: AdminRequestBadge;
  title: ReactNode;
  subtitle?: string;
  /** 본문 상자의 이름 — 눈에는 보이지 않는다. */
  bodyLabel: string;
  body: string;
  /** 이름표 — 값 줄들. */
  facts?: readonly { label: string; value: string }[];
  /** 처리한 사람이 남긴 메모. */
  actionNote?: string | null;
  /** 창이 열려 있으면 참 — 창이 닫히기 전에 상태가 먼저 바뀌는 화면에서 초점을 창이 닫힌 뒤에 옮긴다. */
  isDialogOpen?: boolean;
  /** 본문 아래 이미지·링크. */
  children?: ReactNode;
};

/** 신고·문의·홍보 요청·회장 승계 상세의 모바일(768px 미만) 카드. */
export function AdminRequestCard({
  caption,
  badge,
  title,
  subtitle,
  bodyLabel,
  body,
  facts = [],
  actionNote,
  isDialogOpen = false,
  children,
}: Props) {
  const headRef = useRef<HTMLDivElement>(null);
  const shownStatusRef = useRef(badge.label);

  // 처리하면 누른 버튼이 사라져 초점이 body 로 빠진다 → 새 상태가 적힌 첫 줄로 옮긴다.
  useEffect(() => {
    if (isDialogOpen || shownStatusRef.current === badge.label) return;
    shownStatusRef.current = badge.label;
    if (document.activeElement === document.body) headRef.current?.focus({ preventScroll: true });
  }, [badge.label, isDialogOpen]);

  return (
    <article className="space-y-4 rounded-lg bg-paper p-5 text-sm text-ink [overflow-wrap:anywhere] forced-colors:border">
      <div>
        <div ref={headRef} tabIndex={-1} className="flex items-start justify-between gap-3 outline-none">
          <span className="pt-0.5 text-[13px] text-charcoal-2">{caption}</span>{' '}
          <span
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold',
              badge.className,
            )}
          >
            {badge.label}
          </span>
        </div>
        <h2 className="mt-1.5 break-keep text-lg font-semibold leading-snug text-ink-deep">{title}</h2>
        {subtitle && <p className="mt-1 break-keep text-charcoal-2">{subtitle}</p>}
      </div>

      <div>
        <p className="sr-only">{bodyLabel}</p>
        <p className="whitespace-pre-wrap break-keep rounded-md bg-graysoft px-4 py-3">{body}</p>
      </div>

      {children}

      {facts.length > 0 && (
        <dl className="space-y-2">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-3">
              <dt className="w-[72px] shrink-0 text-[13px] leading-5 text-charcoal-2">{fact.label}</dt>
              <dd className="min-w-0 break-keep">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {actionNote && (
        <div>
          <p className="text-[13px] text-charcoal-2">처리 메모</p>
          <p className="mt-1 whitespace-pre-wrap break-keep rounded-md bg-graysoft px-4 py-3">{actionNote}</p>
        </div>
      )}
    </article>
  );
}
