import type { RefObject } from 'react';

import type { AdminClubJoinCode } from '@duing/types';

import { CopyButton } from '@/app/_components/CopyButton';
import { cn } from '@/app/_lib/cn';
import { joinLinkUrl } from '@/app/_lib/joinLinkUrl';
import {
  JOIN_CODE_STATUS_BADGE_CLASS,
  JOIN_CODE_STATUS_LABEL,
  joinCodeDateTimeLabel,
  joinCodeKindLabel,
} from '../_lib/joinCodeLabels';

type Props = {
  joinCodes: ReadonlyArray<AdminClubJoinCode>;
  highlightJoinCodeId: number | null;
  listRef: RefObject<HTMLUListElement | null>;
  highlightRef: RefObject<HTMLLIElement | null>;
  onRevoke: (joinCode: AdminClubJoinCode) => void;
};

/** 모바일(768px 미만) 가입 링크 목록 — 표의 값을 링크마다 카드 하나에 담는다. */
export function AdminClubJoinCodeList({ joinCodes, highlightJoinCodeId, listRef, highlightRef, onRevoke }: Props) {
  return (
    <ul ref={listRef} tabIndex={-1} aria-label="가입 링크 목록" className="space-y-3 outline-none">
      {joinCodes.map((joinCode) => {
        const highlighted = joinCode.joinCodeId === highlightJoinCodeId;
        return (
          <li
            key={joinCode.joinCodeId}
            ref={highlighted ? highlightRef : undefined}
            data-highlighted={highlighted ? 'true' : undefined}
            className={cn(
              'card p-4 text-sm [overflow-wrap:anywhere]',
              highlighted && 'bg-sage-tint ring-2 ring-inset ring-ink',
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 break-keep text-[15px] font-semibold leading-snug text-ink-deep">
                {joinCodeKindLabel(joinCode)}
              </p>
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                  JOIN_CODE_STATUS_BADGE_CLASS[joinCode.status],
                )}
              >
                {JOIN_CODE_STATUS_LABEL[joinCode.status]}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 [&>button]:min-h-11 [&>button]:shrink-0 [&>button]:border [&>button]:border-line [&>button]:bg-paper [&>button]:px-3.5 [&>button]:text-[13px]">
              <span className="text-xl font-semibold tabular-nums tracking-wider text-ink-deep">{joinCode.code}</span>
              <CopyButton label="링크 복사" value={joinLinkUrl(joinCode.code)} />
            </div>
            <dl className="mt-3 space-y-2">
              {joinCodeFacts(joinCode).map((fact) => (
                <div key={fact.label} className="flex gap-3">
                  <dt className="w-[72px] shrink-0 text-[13px] leading-5 text-charcoal-2">{fact.label}</dt>
                  <dd className="min-w-0 break-keep tabular-nums">{fact.value}</dd>
                </div>
              ))}
            </dl>
            {/* 끊을 수 있는 건 활성 링크뿐이다 — 판정은 서버 상태만 본다. */}
            {joinCode.status === 'ACTIVE' && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  aria-label={`${joinCodeKindLabel(joinCode)} 링크 강제 폐기`}
                  onClick={() => onRevoke(joinCode)}
                  className="btn btn-danger-quiet min-h-11 border border-danger/30 py-0"
                >
                  강제 폐기
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 표에서 '-' 로 비우던 자동 승인(모집 링크)과 폐기(미폐기)는 줄째 뺀다. */
const joinCodeFacts = (joinCode: AdminClubJoinCode): { label: string; value: string }[] => [
  { label: '사용', value: `${joinCode.usedCount} / ${joinCode.maxUses} · 대기 ${joinCode.pendingCount}건` },
  ...(joinCode.linkType === 'CLUB_INVITE'
    ? [{ label: '자동 승인', value: joinCode.autoApprove ? '사용' : '사용 안 함' }]
    : []),
  { label: '만료', value: joinCodeDateTimeLabel(joinCode.joinExpiresAt) },
  {
    label: '발급',
    value: `${joinCode.createdByName ?? '탈퇴한 회원'} · ${joinCodeDateTimeLabel(joinCode.createdAt)}`,
  },
  ...(joinCode.revokedAt === null
    ? []
    : [
        {
          label: '폐기',
          value: `${joinCode.revokedByName ?? '탈퇴한 회원'} · ${joinCodeDateTimeLabel(joinCode.revokedAt)}`,
        },
      ]),
];
