'use client';

import type { ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';

import type { InterviewRoundDetail, InterviewRoundDetailMember } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { formatSlotRange } from '@/components/interview/_utils/localDateTime';
import { roundMemberActions, roundMemberBadge } from './memberStatusLabels';

// 면접 대상 멤버 테이블 — 상태 뱃지·파생 미응답 강조·배정 슬롯 표기 + 행 액션(단계·상태별 규칙은 roundMemberActions).
// 결과(합격·불합격)가 정해진 지원은 [수동 배정]·[일정 변경] 대신 그 자리에 이유를 적는다.

/** 결과를 정한 멤버의 배정 동작 자리 — 숨긴 버튼과 같은 기하라 행 높이·글 시작선이 같다 */
const RESULT_DECIDED_NOTE_CLASS = 'break-keep px-3 py-2 text-[13px] text-charcoal-3 sm:px-2 sm:py-1 sm:text-xs';

/** 멤버 행의 id — 표와 가능없음 섹션이 함께 쓴다(한 멤버는 둘 중 한 곳에만 있다). 창이 닫힌 뒤 포커스를 보낼 자리다. */
export function roundMemberRowId(memberId: number) {
  return `round-member-${memberId}`;
}

export type RoundMemberListProps = {
  detail: InterviewRoundDetail;
  onExclude: (member: InterviewRoundDetailMember) => void;
  onManualAssign: (member: InterviewRoundDetailMember) => void;
  /** 모바일 행의 ⋯ — 이 멤버에게 할 수 있는 일을 시트로 연다. */
  onOpenActions: (member: InterviewRoundDetailMember) => void;
};

export function RoundMemberTable({ detail, onExclude, onManualAssign, onOpenActions }: RoundMemberListProps) {
  const isBelowMd = useIsBelowMd();
  const { members, slots, status } = detail;
  const displayMembers = members.filter((member) => member.status !== 'NO_AVAILABLE_SLOT');

  if (displayMembers.length === 0) return null;

  const slotById = new Map(slots.map((slot) => [slot.slotId, slot]));

  return (
    <div className="rounded-xl bg-white overflow-hidden forced-colors:border">
      <div className="px-5 py-3 max-md:flex max-md:items-baseline max-md:gap-1.5 max-md:px-4 max-md:pb-1 max-md:pt-4">
        <h2 className="text-sm font-semibold text-charcoal max-md:text-[15px]">면접 대상 지원자</h2>
        {isBelowMd && <span className="text-[13px] text-charcoal-3">{displayMembers.length}명</span>}
      </div>
      <div className="divide-y divide-line">
        {displayMembers.map((member) => {
          const assignedSlot =
            member.assignedSlotId !== null ? slotById.get(member.assignedSlotId) : undefined;
          const memberBadge = roundMemberBadge(member);

          if (isBelowMd) {
            return <RoundMemberRow key={member.memberId} detail={detail} member={member} onOpenActions={onOpenActions} />;
          }

          const { assignLabel, blockedNote, canExclude } = roundMemberActions(status, member);
          return (
            // 탭 순서 밖(클릭·스크립트로만 포커스를 받는다), 이름에 학번을 붙여 동명이인을 가른다 — 표 컨테이너가 overflow-hidden 이라 포커스 표시는 안쪽 outline.
            <div
              key={member.memberId}
              id={roundMemberRowId(member.memberId)}
              role="group"
              aria-labelledby={`${roundMemberRowId(member.memberId)}-name ${roundMemberRowId(member.memberId)}-student`}
              tabIndex={-1}
              className={cn(
                'flex flex-col items-stretch gap-2.5 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
                member.unresponded && 'bg-warm/10',
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span id={`${roundMemberRowId(member.memberId)}-name`} className="text-sm font-medium text-ink-deep">
                      {member.userName}
                    </span>
                    <span id={`${roundMemberRowId(member.memberId)}-student`} className="text-xs text-charcoal-3">{member.studentId}</span>
                    {member.unresponded && (
                      <span className="rounded-full bg-warm/20 px-2 py-0.5 text-xs text-warm-deep">
                        미응답
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className={cn('rounded-full px-2 py-0.5 text-xs', memberBadge.className)}>
                      {memberBadge.label}
                    </span>
                    <span className="text-xs text-charcoal-3">
                      선택 {member.selectedSlotCount}개
                    </span>
                    <span className="text-xs text-charcoal-3">
                      배정 슬롯{' '}
                      {assignedSlot
                        ? formatSlotRange(assignedSlot.startTime, assignedSlot.endTime)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                {/* 결과가 정해져 배정이 막혔으면 버튼 자리에 이유 */}
                {blockedNote && <span className={RESULT_DECIDED_NOTE_CLASS}>{blockedNote}</span>}
                {assignLabel && (
                  <button
                    // 단계가 바뀌어 하는 일이 달라지면 다른 버튼이다 — 다시 쓰면 '수동 배정'을 눌렀던 포커스가 알림이 나가는 '일정 변경'에 남는다.
                    key={assignLabel}
                    type="button"
                    onClick={() => onManualAssign(member)}
                    className={cn(
                      'rounded-md px-3 py-2 text-[13px] sm:px-2 sm:py-1 sm:text-xs',
                      assignLabel === '일정 변경' ? 'text-sky-deep hover:bg-sky/10' : 'text-ink hover:bg-sage-tint',
                    )}
                  >
                    {assignLabel}
                  </button>
                )}
                {canExclude && (
                  <button
                    type="button"
                    onClick={() => onExclude(member)}
                    className="rounded-md px-3 py-2 text-[13px] sm:px-2 sm:py-1 sm:text-xs text-danger hover:bg-danger/5"
                  >
                    제외
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type RoundMemberRowProps = Pick<RoundMemberListProps, 'detail' | 'onOpenActions'> & {
  member: InterviewRoundDetailMember;
};

/** 모바일 멤버 줄의 기본 모양 — 배정된 시간(없으면 고른 수)과 상태 배지. 표·접이 목록·배정 검토의 전체가 함께 쓴다. */
export function RoundMemberRow({ detail: { slots, status }, member, onOpenActions }: RoundMemberRowProps) {
  const assignedSlot = slots.find((slot) => slot.slotId === member.assignedSlotId);
  const selectedCount = `선택 ${member.selectedSlotCount}개`;
  // 배정을 하기 전 단계에서는 '배정 없음'이 당연하다 — 고른 수만 적는다.
  const canHaveAssignment = status === 'ASSIGNING' || status === 'SCHEDULED';
  return (
    <MobileMemberRow
      member={member}
      roundStatus={status}
      badge={
        member.unresponded ? { label: '미응답', className: 'bg-warm/20 text-warm-deep' } : roundMemberBadge(member)
      }
      className={cn('px-4', member.unresponded && 'bg-warm/10')}
      onOpenActions={onOpenActions}
    >
      {assignedSlot
        ? formatSlotRange(assignedSlot.startTime, assignedSlot.endTime)
        : canHaveAssignment
          ? `배정 없음 · ${selectedCount}`
          : selectedCount}
      {member.status === 'NO_AVAILABLE_SLOT' && member.alternativeAvailabilityText && (
        <span className="mt-0.5 block">{member.alternativeAvailabilityText}</span>
      )}
    </MobileMemberRow>
  );
}

type MobileMemberRowProps = Pick<RoundMemberListProps, 'onOpenActions'> & {
  member: InterviewRoundDetailMember;
  roundStatus: InterviewRoundDetail['status'];
  badge?: { label: string; className: string };
  /** ⋯ 앞에 바로 내놓는 버튼. */
  action?: ReactNode;
  className?: string;
  /** 이름 아래 한 줄 — 표는 배정된 시간·고른 수, 가능없음 섹션은 적어 낸 가능시간, 남은 사람은 아직 자리가 없는 까닭. */
  children: ReactNode;
};

/** 모바일(768px 미만) 멤버 한 줄 — id·이름표·포커스 규칙은 위 표의 행과 같다. 할 수 있는 일이 있을 때만 ⋯ 를 둔다. */
export function MobileMemberRow({
  member,
  roundStatus,
  badge,
  action,
  className,
  onOpenActions,
  children,
}: MobileMemberRowProps) {
  const rowId = roundMemberRowId(member.memberId);
  const { blockedNote } = roundMemberActions(roundStatus, member);

  return (
    <div
      id={rowId}
      role="group"
      aria-labelledby={`${rowId}-name ${rowId}-student`}
      tabIndex={-1}
      className={cn(
        'flex min-h-16 items-center gap-2 py-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
        className,
      )}
    >
      <div className="min-w-0 flex-1 break-keep text-[13px] text-charcoal-2 [overflow-wrap:anywhere]">
        <p>
          <span id={`${rowId}-name`} className="text-[15px] font-semibold text-ink-deep">
            {member.userName}
          </span>{' '}
          <span id={`${rowId}-student`} className="text-charcoal-3">
            {member.studentId}
          </span>
        </p>
        {children && <p className="mt-0.5">{children}</p>}
        {blockedNote && <p className="mt-0.5 text-charcoal-3">{blockedNote}</p>}
      </div>
      {badge && (
        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', badge.className)}>
          {badge.label}
        </span>
      )}
      {action}
      <MemberActionsButton member={member} roundStatus={roundStatus} onOpenActions={onOpenActions} />
    </div>
  );
}

/** 모바일 멤버 줄의 ⋯ — 할 수 있는 일이 없으면 그리지 않는다. */
export function MemberActionsButton({
  member,
  roundStatus,
  onOpenActions,
}: Pick<MobileMemberRowProps, 'member' | 'roundStatus' | 'onOpenActions'>) {
  const { assignLabel, canExclude } = roundMemberActions(roundStatus, member);
  if (assignLabel === null && !canExclude) return null;
  return (
    <button
      type="button"
      aria-label={`${member.userName} ${member.studentId} 관리`}
      aria-haspopup="dialog"
      onClick={() => onOpenActions(member)}
      className="-mr-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-md text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
    >
      <Ellipsis size={20} aria-hidden />
    </button>
  );
}
