'use client';

import { formatDateKst } from '@duing/hooks';
import type { AdminPublicEvent } from '@duing/types';

import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { safeExternalHref } from '@/app/_lib/route';
import { formatEventRange } from '@/app/notices/_lib/eventFormat';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** 행사 내용 전체 — 내린 행사는 공개 상세가 404 라 여기서만 볼 수 있다. */
export function PublicEventViewDialog({ event, onClose }: { event: AdminPublicEvent; onClose: () => void }) {
  const applyHref = safeExternalHref(event.linkUrl);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="break-keep [overflow-wrap:anywhere]">{event.title}</DialogTitle>
          <DialogDescription>
            {event.clubName} · {formatEventRange(event.startAt, event.endAt)} · {event.location}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-4 overflow-y-auto">
          {event.hiddenAt !== null && (
            <p className="break-keep rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep [overflow-wrap:anywhere]">
              {`${formatDateKst(event.hiddenAt)}에 내림 · ${event.hiddenReason ?? ''}`}
            </p>
          )}
          <ImageWithFallback src={event.posterImageUrl} alt={`${event.title} 포스터`} objectFit="contain" className="mx-auto aspect-[3/4] w-full max-w-[280px] overflow-hidden rounded-lg" />
          <p className="whitespace-pre-wrap break-keep text-sm leading-relaxed text-charcoal [overflow-wrap:anywhere]">{event.description}</p>
          {applyHref && (
            <a href={applyHref} target="_blank" rel="noopener noreferrer" className="block break-all text-sm font-semibold text-ink underline">
              {event.linkUrl}
            </a>
          )}
        </div>
        <DialogFooter>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">닫기</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
