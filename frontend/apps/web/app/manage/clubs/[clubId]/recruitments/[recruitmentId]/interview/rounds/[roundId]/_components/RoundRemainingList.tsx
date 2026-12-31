'use client';

import { freeSeatCount, remainingMembers, remainingReason } from '../_lib/roundProgress';
import { roundMemberActions } from './memberStatusLabels';
import { MobileMemberRow, type RoundMemberListProps } from './RoundMemberTable';

type Props = Pick<RoundMemberListProps, 'detail' | 'onManualAssign' | 'onOpenActions'>;

/** 모바일 배정 검토의 남은 사람 — 왜 아직인지와 할 일(시간 정하기)을 한 줄에 둔다. */
export function RoundRemainingList({ detail, onManualAssign, onOpenActions }: Props) {
  const members = remainingMembers(detail);

  if (members.length === 0) {
    return <p className="rounded-xl bg-white p-4 text-[13px] text-charcoal-2 forced-colors:border">남은 사람이 없습니다</p>;
  }

  return (
    <div className="overflow-hidden rounded-xl bg-white forced-colors:border">
      <p className="px-4 pt-3 text-[13px] text-charcoal-3">남은 자리 {freeSeatCount(detail.slots)}개</p>
      <div className="divide-y divide-line">
        {members.map((member) => (
          <MobileMemberRow
            key={member.memberId}
            member={member}
            roundStatus={detail.status}
            className="px-4"
            onOpenActions={onOpenActions}
            // 결과가 정해진 지원은 배정이 막혀 있다 — 줄이 버튼 대신 까닭을 적는다.
            action={
              roundMemberActions(detail.status, member).assignLabel && (
                <button
                  type="button"
                  aria-label={`${member.userName} 시간 정하기`}
                  aria-haspopup="dialog"
                  onClick={() => onManualAssign(member)}
                  className="btn btn-secondary btn-sm min-h-11 shrink-0 whitespace-nowrap px-3"
                >
                  시간 정하기
                </button>
              )
            }
          >
            {remainingReason(member)}
          </MobileMemberRow>
        ))}
      </div>
    </div>
  );
}
