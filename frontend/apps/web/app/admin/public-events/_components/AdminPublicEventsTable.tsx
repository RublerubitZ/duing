'use client';

import type { ReactNode } from 'react';
import type { AdminPublicEvent } from '@duing/types';

import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { formatEventRange } from '@/app/notices/_lib/eventFormat';

import {
  PUBLIC_EVENT_STATUS_BADGE_CLASS,
  PUBLIC_EVENT_STATUS_LABEL,
  type ModerationAction,
} from '../_lib/publicEventModeration';

type Props = {
  events: AdminPublicEvent[];
  onAction: (action: ModerationAction, event: AdminPublicEvent) => void;
};

export function AdminPublicEventsTable({ events, onAction }: Props) {
  if (events.length === 0) {
    return <p className="py-12 text-center text-[13px] text-charcoal-3">조건에 맞는 행사가 없습니다.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-[13px]">
        <thead className="bg-graysoft text-charcoal-2">
          <tr>
            <Th>포스터</Th>
            <Th>제목</Th>
            <Th>동아리</Th>
            <Th>일시</Th>
            <Th>상태</Th>
            <Th>관리</Th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            // 줄 어디를 눌러도 내용이 열린다. 키보드·보조기술은 제목 버튼을 쓴다 — 그 클릭이 줄까지 올라와 같은 일을 한다.
            <tr key={event.id} onClick={() => onAction('view', event)} className="cursor-pointer border-t border-line hover:bg-graysoft/50">
              <Td>
                <ImageWithFallback src={event.posterImageUrl} alt="" loading="lazy" className="aspect-[3/4] w-10 overflow-hidden rounded" />
              </Td>
              <Td className="min-w-[160px]">
                <button type="button" className="break-keep text-left font-semibold text-ink hover:underline [overflow-wrap:anywhere]">
                  {event.title}
                </button>
              </Td>
              <Td className="min-w-[96px]">{event.clubName}</Td>
              <Td className="whitespace-nowrap tabular-nums">{formatEventRange(event.startAt, event.endAt)}</Td>
              <Td className="whitespace-nowrap">
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${PUBLIC_EVENT_STATUS_BADGE_CLASS[event.status]}`}>
                  {PUBLIC_EVENT_STATUS_LABEL[event.status]}
                </span>
              </Td>
              <Td className="whitespace-nowrap">
                <div className="flex gap-3" onClick={(clickEvent) => clickEvent.stopPropagation()}>
                  <RowButton onClick={() => onAction('edit', event)}>수정</RowButton>
                  {event.hiddenAt === null ? (
                    <RowButton onClick={() => onAction('hide', event)}>공개 내리기</RowButton>
                  ) : (
                    <RowButton onClick={() => onAction('restore', event)}>다시 공개</RowButton>
                  )}
                  <RowButton danger onClick={() => onAction('delete', event)}>삭제</RowButton>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RowButton({ danger = false, onClick, children }: { danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`py-1 text-[12px] hover:underline ${danger ? 'text-danger' : 'text-charcoal-2'}`}>
      {children}
    </button>
  );
}

function Th({ children }: { children: ReactNode }) {
  return <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">{children}</th>;
}

function Td({ className = '', children }: { className?: string; children: ReactNode }) {
  return <td className={`px-3 py-2.5 align-middle ${className}`}>{children}</td>;
}
