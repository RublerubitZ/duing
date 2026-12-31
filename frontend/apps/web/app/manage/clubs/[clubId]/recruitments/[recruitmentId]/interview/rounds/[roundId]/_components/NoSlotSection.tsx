'use client';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { roundMemberActions } from './memberStatusLabels';
import { MobileMemberRow, roundMemberRowId, type RoundMemberListProps } from './RoundMemberTable';
import { ROUND_SLOTS_SECTION_ID } from './RoundSlotsSection';

// 가능없음(NO_AVAILABLE_SLOT) 멤버 전용 섹션 — 대체 가능시간 텍스트 +
// [추가 슬롯 생성](슬롯 섹션 앵커) + [수동 배정](ASSIGNING) + [제외](비터미널).

type NoSlotSectionProps = RoundMemberListProps & {
  /** 모바일의 [추가 슬롯 생성] — 슬롯 추가 시트를 연다(본문에 폼이 펼쳐져 있지 않다). */
  onAddSlots: () => void;
};

export function NoSlotSection({ detail, onExclude, onManualAssign, onOpenActions, onAddSlots }: NoSlotSectionProps) {
  const isBelowMd = useIsBelowMd();
  const { status } = detail;
  const noSlotMembers = detail.members.filter(
    (member) => member.status === 'NO_AVAILABLE_SLOT',
  );
  const canCreateSlots = status === 'DRAFT' || status === 'COLLECTING';

  if (noSlotMembers.length === 0) return null;

  const handleScrollToSlots = () => {
    document
      .getElementById(ROUND_SLOTS_SECTION_ID)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (isBelowMd) {
    return (
      <div className="rounded-xl border border-warm/40 bg-warm/10 p-4">
        <h2 className="break-keep text-[15px] font-semibold text-warm-deep">
          가능한 시간이 없는 지원자 ({noSlotMembers.length}명)
        </h2>
        {noSlotMembers.map((member) => (
          <MobileMemberRow key={member.memberId} member={member} roundStatus={status} onOpenActions={onOpenActions}>
            {member.alternativeAvailabilityText}
          </MobileMemberRow>
        ))}
        {canCreateSlots && (
          <button type="button" aria-haspopup="dialog" onClick={onAddSlots} className="btn btn-secondary btn-sm mt-2 min-h-11 w-full">
            추가 슬롯 생성
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-warm/40 bg-warm/10 px-5 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-warm-deep">
          가능한 시간이 없는 지원자 ({noSlotMembers.length}명)
        </h2>
        {/* 새 폼을 중복 배치하지 않고 슬롯 섹션으로 이동시키는 앵커 버튼 */}
        {canCreateSlots && (
          <button
            type="button"
            onClick={handleScrollToSlots}
            className="shrink-0 rounded-md border border-warm/40 px-2 py-1 text-xs text-warm-deep hover:bg-warm/20"
          >
            추가 슬롯 생성
          </button>
        )}
      </div>
      <div className="space-y-2">
        {noSlotMembers.map((member) => {
          // 결과가 정해져 배정이 막힌 이유는 이름 아래에 적는다 — 동작 칸(shrink-0)에 두면 좁은 폭에서 글 + [제외]가 이름 칸을 누른다.
          const { assignLabel, blockedNote, canExclude } = roundMemberActions(status, member);
          return (
            // 표의 행과 같은 규칙 — 창이 닫힌 뒤 포커스를 받는 자리(RoundMemberTable 주석)
            <div
              key={member.memberId}
              id={roundMemberRowId(member.memberId)}
              role="group"
              aria-labelledby={`${roundMemberRowId(member.memberId)}-name ${roundMemberRowId(member.memberId)}-student`}
              tabIndex={-1}
              className="flex items-start justify-between gap-3 rounded-md bg-white px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span id={`${roundMemberRowId(member.memberId)}-name`} className="text-sm font-medium text-ink-deep">
                    {member.userName}
                  </span>
                  <span id={`${roundMemberRowId(member.memberId)}-student`} className="text-xs text-charcoal-3">{member.studentId}</span>
                </div>
                {member.alternativeAvailabilityText && (
                  <p className="mt-1 text-sm text-charcoal-2">
                    {member.alternativeAvailabilityText}
                  </p>
                )}
                {blockedNote && <p className="mt-1 break-keep text-xs text-charcoal-3">{blockedNote}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {assignLabel && (
                  <button
                    type="button"
                    onClick={() => onManualAssign(member)}
                    className="rounded-md px-2 py-1 text-xs text-ink hover:bg-sage-tint"
                  >
                    {assignLabel}
                  </button>
                )}
                {canExclude && (
                  <button
                    type="button"
                    onClick={() => onExclude(member)}
                    className="rounded-md px-2 py-1 text-xs text-danger hover:bg-danger/5"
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
