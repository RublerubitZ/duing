'use client';

import type { ComponentProps } from 'react';

import { activeMembers, remainingMembers } from '../_lib/roundProgress';
import { RoundMemberFold } from './RoundMemberFold';
import { RoundMemberRow, type RoundMemberListProps } from './RoundMemberTable';
import { RoundPills } from './RoundPills';
import { RoundRemainingList } from './RoundRemainingList';
import { RoundTimetable } from './RoundTimetable';

export type AssigningView = 'remaining' | 'all' | 'timetable';

type Props = ComponentProps<typeof RoundTimetable> &
  Pick<RoundMemberListProps, 'onManualAssign'> & {
    view: AssigningView;
    onViewChange: (view: AssigningView) => void;
  };

/** 모바일 배정 검토의 사람들 — 남은 사람·전체·시간표 중 하나를 골라 본다. */
export function RoundAssigningMembers({ view, onViewChange, onManualAssign, ...timetable }: Props) {
  const { detail, onOpenActions } = timetable;
  const members = activeMembers(detail);

  return (
    <div className="space-y-3">
      <RoundPills
        label="지원자 보기"
        options={[
          { value: 'remaining', label: `남은 사람 ${remainingMembers(detail).length}` },
          { value: 'all', label: `전체 ${members.length}` },
          { value: 'timetable', label: '시간표' },
        ]}
        value={view}
        onChange={onViewChange}
      />
      {view === 'remaining' && (
        <RoundRemainingList detail={detail} onManualAssign={onManualAssign} onOpenActions={onOpenActions} />
      )}
      {view === 'all' && (
        <>
          {members.length > 0 && (
            <div className="divide-y divide-line overflow-hidden rounded-xl bg-white forced-colors:border">
              {members.map((member) => (
                <RoundMemberRow key={member.memberId} detail={detail} member={member} onOpenActions={onOpenActions} />
              ))}
            </div>
          )}
          <RoundMemberFold
            title="빠진 사람"
            members={detail.members.filter((member) => member.status === 'EXCLUDED')}
            detail={detail}
            onOpenActions={onOpenActions}
          />
        </>
      )}
      {view === 'timetable' && <RoundTimetable {...timetable} />}
    </div>
  );
}
