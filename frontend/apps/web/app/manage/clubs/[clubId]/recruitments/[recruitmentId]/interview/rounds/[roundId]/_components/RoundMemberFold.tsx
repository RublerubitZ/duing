'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import type { InterviewRoundDetailMember } from '@duing/types';

import { cn } from '@/app/_lib/cn';

import { RoundMemberRow, type RoundMemberListProps } from './RoundMemberTable';

type Props = Pick<RoundMemberListProps, 'detail' | 'onOpenActions'> & {
  title: string;
  members: InterviewRoundDetailMember[];
  defaultOpen?: boolean;
};

/** 모바일의 접었다 펴는 멤버 목록. 접으면 줄을 지운다 — 그래야 창을 닫은 뒤의 포커스가 보이지 않는 줄로 가지 않는다. */
export function RoundMemberFold({ title, members, defaultOpen = false, detail, onOpenActions }: Props) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const listId = useId();

  if (members.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-xl bg-white forced-colors:border">
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          onClick={() => setIsOpen((wasOpen) => !wasOpen)}
          className="flex min-h-14 w-full items-center gap-2 px-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
        >
          <span className="min-w-0 flex-1 break-keep text-[15px] font-semibold text-charcoal">{title}</span>{' '}
          <span className="shrink-0 text-[13px] text-charcoal-3">{members.length}명</span>
          <ChevronDown
            size={18}
            aria-hidden
            className={cn('shrink-0 text-charcoal-3 motion-safe:transition-transform', isOpen && 'rotate-180')}
          />
        </button>
      </h2>
      {isOpen && (
        <div id={listId} className="divide-y divide-line border-t border-line">
          {members.map((member) => (
            <RoundMemberRow key={member.memberId} detail={detail} member={member} onOpenActions={onOpenActions} />
          ))}
        </div>
      )}
    </div>
  );
}
