import type { ClubMember } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { RosterMemberBadges } from './RosterCheckList';

type Props = {
  open: boolean;
  /** 탈퇴 처리할 사람 — 창을 열 때 고정한 값이다. */
  members: ClubMember[];
  isPending: boolean;
  confirmDisabled: boolean;
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => void;
  onCancel: () => void;
};

export function RosterRemoveConfirmDialog({ members, ...dialogProps }: Props) {
  return (
    <ConfirmDialog
      {...dialogProps}
      title={`${members.length}명을 탈퇴 처리할까요?`}
      description="되돌릴 수 없어요. 다시 들어오려면 새로 가입해야 해요. 미납 회비 청구는 그대로 남아요."
      confirmLabel="탈퇴 처리"
      busyLabel="탈퇴 처리 중"
    >
      {/* 인원이 많으면 목록만 스크롤한다. 안에 포커스 받는 요소가 없어 영역이 받아야 키보드로도 스크롤된다(ConfirmRoundDialog 선례). */}
      <div
        role="region"
        aria-label="탈퇴 처리할 부원"
        tabIndex={0}
        className="max-h-[40dvh] overflow-y-auto rounded-[14px] bg-cream px-3.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        <ul>
          {members.map((member) => (
            <li key={member.memberId} className="flex min-h-10 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 py-1">
              <span className="break-keep text-[15px] font-semibold text-ink-deep [overflow-wrap:anywhere]">
                {member.name}{' '}
                <span className="text-[13px] font-normal tabular-nums text-charcoal-3">{member.studentId}</span>
              </span>{' '}
              <span className="flex items-center gap-1.5">
                <RosterMemberBadges member={member} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ConfirmDialog>
  );
}
