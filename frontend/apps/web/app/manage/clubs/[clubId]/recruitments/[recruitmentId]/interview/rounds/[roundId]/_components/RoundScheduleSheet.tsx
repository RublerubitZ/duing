'use client';

import { useManagedClubsQuery } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { CopyTextSheet } from '@/components/interview/CopyTextSheet';

import { assignedMembers, type ScheduleDay } from '../_lib/roundProgress';
import { confirmedNoticeText, rosterText } from '../_lib/roundShareText';

type RoundScheduleSheetProps = {
  detail: InterviewRoundDetail;
  onCopyNotice: () => void;
  onAddSlots: () => void;
  onClose: () => void;
};

/** 모바일 확정 라운드의 ⋯ 시트 — 확정하면 취소도 마감 연장도 할 수 없어 진행 중 단계의 관리 시트와 항목이 겹치지 않는다. */
export function RoundScheduleSheet({ detail, onCopyNotice, onAddSlots, onClose }: RoundScheduleSheetProps) {
  return (
    <ActionSheet title={`${detail.title} 관리`} description="할 일을 고르세요." descriptionClassName="sr-only" onClose={onClose}>
      <div className="flex flex-col">
        <ActionItem
          label="안내문 복사"
          result="일정이 정해졌다는 글을 단체방에 붙여 넣을 수 있습니다"
          disabled={assignedMembers(detail).length === 0}
          onClick={onCopyNotice}
        />
        <ActionItem
          label="면접 시간 추가"
          result="일정을 바꿀 때 고를 수 있는 시간을 더 만듭니다"
          onClick={onAddSlots}
        />
      </div>
    </ActionSheet>
  );
}

export type RoundCopyKind = 'roster' | 'notice';

type RoundCopySheetProps = {
  kind: RoundCopyKind;
  detail: InterviewRoundDetail;
  clubId: number;
  days: ScheduleDay[];
  /** 명단에 적을 날 */
  day: ScheduleDay;
  onClose: () => void;
};

/** 고른 날의 명단이나 확정 안내문을 미리 보고 복사하는 시트. */
export function RoundCopySheet({ kind, detail, clubId, days, day, onClose }: RoundCopySheetProps) {
  const { data: managedClubs } = useManagedClubsQuery();
  const roundNames = {
    clubName: managedClubs?.find((managedClub) => managedClub.clubId === clubId)?.clubName ?? null,
    roundTitle: detail.title,
    location: detail.location,
  };

  if (kind === 'notice') {
    return (
      <CopyTextSheet
        title="안내문 복사"
        text={confirmedNoticeText({ ...roundNames, days })}
        note="이름은 넣지 않습니다."
        onClose={onClose}
      />
    );
  }

  const roster = rosterText({ ...roundNames, day });
  return roster === null ? (
    <ActionSheet
      title="명단 복사"
      description="이날 명단에 넣을 사람이 없습니다. 불합격한 사람은 넣지 않습니다."
      onClose={onClose}
    >
      {null}
    </ActionSheet>
  ) : (
    <CopyTextSheet
      title="명단 복사"
      text={roster}
      note="이름과 시간만 넣습니다. 학번과 연락처는 넣지 않습니다."
      onClose={onClose}
    />
  );
}
