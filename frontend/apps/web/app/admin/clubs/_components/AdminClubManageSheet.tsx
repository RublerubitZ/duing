'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';

import { formatDateKst } from '@duing/hooks';
import type { AdminClubSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { X } from '@/components/duing/Icon';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

import {
  PENDING_CLEANUP_ACTION_LABEL,
  STATUS_ACTIONS,
  isDeletableClub,
  needsRegistrationReview,
  type StatusAction,
} from '../_lib/clubStatus';
import { pendingCleanupCounts, pendingCleanupRowText, type PendingCleanupCounts } from '../_lib/pendingCleanup';

type AdminClubManageSheetProps = {
  club: AdminClubSummary;
  /** 확인 창의 요청이 나가 있는 동안 — 시트도 닫히지 않는다. */
  busy: boolean;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onActionClick: (club: AdminClubSummary, action: StatusAction) => void;
  onCentralClubToggleClick: (club: AdminClubSummary) => void;
  onSecuredTargetToggleClick: (club: AdminClubSummary) => void;
  onCloseClick: (club: AdminClubSummary) => void;
  onPendingCleanupClick: (club: AdminClubSummary, counts: PendingCleanupCounts) => void;
};

const ITEM_CLASS =
  'block min-h-14 w-full rounded-md px-3 py-2.5 text-left outline-none hover:bg-graysoft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink';

/** 모바일 목록의 ⋯ 가 여는 관리 시트 — 할 일과 그 결과를 함께 적는다. 누르면 표와 같은 확인 창이 이 위에 뜬다. */
export function AdminClubManageSheet({
  club,
  busy,
  onClose,
  onCloseAutoFocus,
  onActionClick,
  onCentralClubToggleClick,
  onSecuredTargetToggleClick,
  onCloseClick,
  onPendingCleanupClick,
}: AdminClubManageSheetProps) {
  const cleanupCounts = pendingCleanupCounts(club);
  const title = `${club.name} 관리`;
  const details = [
    club.leaderName
      ? `회장 ${club.leaderName}${club.leaderStudentId ? `(${club.leaderStudentId})` : ''}`
      : '회장 정보 없음',
    club.division,
    club.statusChangedByName && club.statusChangedAt
      ? `최근 변경 ${club.statusChangedByName}, ${formatDateKst(club.statusChangedAt)}`
      : null,
  ].filter((detail) => detail !== null);

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <SheetContent
        side="bottom"
        hideClose
        busy={busy}
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        className="duing bg-card"
      >
        <div className="sticky top-0 z-10 flex items-start gap-3 bg-card px-5 pb-2 pt-4">
          <div className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
            <SheetTitle className="text-lg">{title}</SheetTitle>
            <p className="mt-0.5 text-[13px] text-charcoal-2">{details.join(' · ')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="닫기"
            className="-mr-3 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-charcoal-3 outline-none hover:bg-graysoft hover:text-ink focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {club.status === 'REJECTED' && club.rejectionReason && (
          <p className="mx-5 mb-2 break-keep rounded-md bg-coral/5 px-3 py-2 text-[13px] text-coral-deep [overflow-wrap:anywhere]">
            <span className="font-semibold">거절 사유: </span>
            {club.rejectionReason}
          </p>
        )}

        <ul className="px-2 pb-3">
          <ManageItem
            label={club.centralClub ? '중앙동아리 해제' : '중앙동아리 지정'}
            result={`목록과 상세에 중앙 표시를 ${club.centralClub ? '뺍니다' : '답니다'}`}
            onClick={() => onCentralClubToggleClick(club)}
          />
          <ManageItem
            label={club.facilitySecuredTimeTarget ? '확보 대상 해제' : '확보 대상 지정'}
            result={
              club.facilitySecuredTimeTarget
                ? '이 동아리의 크롤 예약 시간대를 다시 막습니다'
                : '이 동아리의 크롤 예약 시간대를 다른 동아리가 신청할 수 있게 엽니다'
            }
            onClick={() => onSecuredTargetToggleClick(club)}
          />
          {cleanupCounts && (
            <ManageItem
              danger
              label={PENDING_CLEANUP_ACTION_LABEL}
              result={`${pendingCleanupRowText(cleanupCounts)}건을 한 번에 끝냅니다`}
              onClick={() => onPendingCleanupClick(club, cleanupCounts)}
            />
          )}
          {needsRegistrationReview(club) ? (
            <li>
              <Link href={`/admin/clubs/${club.id}`} className={ITEM_CLASS}>
                <ItemText label="신청서 보기" result="신청 자료를 보고 승인하거나 거절합니다" />
              </Link>
            </li>
          ) : (
            STATUS_ACTIONS[club.status].map((action) => (
              <ManageItem
                key={action.nextStatus}
                danger={action.tone === 'danger'}
                label={action.label}
                result={action.result}
                onClick={() => onActionClick(club, action)}
              />
            ))
          )}
          {isDeletableClub(club) && (
            <ManageItem danger label="삭제" result="되돌릴 수 없습니다" onClick={() => onCloseClick(club)} />
          )}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

function ManageItem({ danger, onClick, ...text }: ItemTextProps & { onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={ITEM_CLASS}>
        <ItemText danger={danger} {...text} />
      </button>
    </li>
  );
}

type ItemTextProps = { label: string; result: ReactNode; danger?: boolean };

function ItemText({ label, result, danger = false }: ItemTextProps) {
  return (
    <>
      <span className={cn('block text-[15px] font-semibold', danger ? 'text-danger' : 'text-ink-deep')}>{label}</span>{' '}
      <span className="mt-0.5 block break-keep text-[13px] text-charcoal-2">{result}</span>
    </>
  );
}
