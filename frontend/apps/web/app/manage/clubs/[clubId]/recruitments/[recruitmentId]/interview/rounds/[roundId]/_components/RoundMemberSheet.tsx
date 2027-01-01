'use client';

import type { InterviewRoundDetailMember, InterviewRoundStatus } from '@duing/types';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';

import { roundMemberActions, roundMemberBadge } from './memberStatusLabels';

type Props = {
  member: InterviewRoundDetailMember;
  roundStatus: InterviewRoundStatus;
  /** 줄에 배정 버튼이 따로 있으면 넘기지 않는다 — 시트에 같은 일을 또 두지 않는다. */
  onManualAssign?: () => void;
  onExclude: () => void;
  onClose: () => void;
};

/** 모바일 지원자 행의 ⋯ 시트 — 데스크탑 행의 버튼과 같은 일(규칙은 roundMemberActions). */
export function RoundMemberSheet({ member, roundStatus, onManualAssign, onExclude, onClose }: Props) {
  const { assignLabel, blockedNote, canExclude } = roundMemberActions(roundStatus, member);

  const memberState = member.unresponded ? '미응답' : roundMemberBadge(member).label;
  return (
    <ActionSheet
      title={member.userName}
      description={[member.studentId, memberState, `선택 ${member.selectedSlotCount}개`, blockedNote].filter(Boolean).join(' · ')}
      onClose={onClose}
    >
      <div className="flex flex-col">
        {assignLabel && onManualAssign && (
          <ActionItem
            label={assignLabel}
            result={
              assignLabel === '일정 변경'
                ? '바꾸면 지원자에게 일정 변경 알림이 갑니다'
                : '면접 슬롯을 직접 골라 배정합니다'
            }
            onClick={onManualAssign}
          />
        )}
        {canExclude && (
          <ActionItem
            label="제외"
            result="이 라운드에서 빠지고 대기열로 돌아갑니다. 지원자에게 알림은 가지 않습니다"
            danger
            onClick={onExclude}
          />
        )}
      </div>
    </ActionSheet>
  );
}
