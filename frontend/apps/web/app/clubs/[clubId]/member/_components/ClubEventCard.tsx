'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { formatDateTimeKst } from '@duing/hooks';
import type { ClubEventCard as Event, ClubEventPublicStatus } from '@duing/types';
import { toRoute } from '@/app/_lib/route';
import { Spinner } from '@/components/loading/Spinner';

type Props = {
  clubId: number;
  event: Event;
  canEdit: boolean;
  canDelete: boolean;
  /** 수정을 눌러 상세를 받는 중 — 창은 아직 없다. */
  isOpeningEditor: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

const PUBLIC_BADGE: Record<Exclude<ClubEventPublicStatus, 'PRIVATE'>, { label: string; className: string }> = {
  PUBLIC: { label: '공개', className: 'bg-sage-mist text-ink-deep' },
  HIDDEN: { label: '내림', className: 'bg-coral/10 text-coral-deep' },
};

export function ClubEventCard({ clubId, event, canEdit, canDelete, isOpeningEditor, onEdit, onDelete }: Props) {
  const badge = event.publicStatus && event.publicStatus !== 'PRIVATE' ? PUBLIC_BADGE[event.publicStatus] : null;

  return (
    <li className="rounded-xl forced-colors:border bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <Link
          href={toRoute(`/clubs/${clubId}/member/events/${event.id}`)}
          className="flex-1 hover:text-ink"
        >
          <h3 className="text-base font-semibold text-ink">
            {event.title}
            {badge && (
              <span className={`ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${badge.className}`}>
                {badge.label}
              </span>
            )}
          </h3>
          <p className="mt-1 text-sm text-charcoal-2">
            {formatDateTimeKst(event.startAt)} ~ {formatDateTimeKst(event.endAt)}
          </p>
          {event.location && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-charcoal-3">
              <MapPin size={12} aria-hidden className="shrink-0" />
              {event.location}
            </p>
          )}
        </Link>
        {(canEdit || canDelete) && (
          <div className="flex gap-1">
            {canEdit && (
              <button type="button" onClick={onEdit} aria-busy={isOpeningEditor || undefined}
                className="relative rounded-md px-2 py-1 text-xs text-charcoal-3 hover:bg-graysoft">
                {/* 흐름 밖(글자 왼쪽)이라 버튼 폭이 그대로다. 빠른 회선에선 보이지 않는다(.delayed-show-late, 지원 버튼과 같다). */}
                {isOpeningEditor && (
                  <span className="delayed-show-late absolute inset-y-0 -left-2 flex items-center">
                    <Spinner size={12} />
                  </span>
                )}
                수정
              </button>
            )}
            {canDelete && (
              <button type="button" onClick={onDelete}
                className="rounded-md px-2 py-1 text-xs text-danger hover:bg-danger/5">
                삭제
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
