'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError } from '@duing/api';
import { useManagedClubsQuery, useRecordRosterCheckMutation } from '@duing/hooks';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { toRoute } from '@/app/_lib/route';
import { formatSemesterLabel } from '@/app/_lib/semesterLabel';
import type { OperationItem } from '@duing/types';
import type { TaskRowModel } from './dashboardTaskPresentation';

type Props = {
  clubId: number;
  item: Extract<OperationItem, { type: 'ROSTER_CHECK' }>;
  row: TaskRowModel;
};

/** 부원 명단 점검 줄 — `li` 의 내용만 그린다. 안 보기 버튼은 링크 밖에 두고, 링크의 누르는 영역만 줄(relative) 전체로 넓힌다. */
export function RosterCheckTaskRow({ clubId, item, row }: Props) {
  const { data: managedClubs, refetch: refetchManagedClubs } = useManagedClubsQuery();
  const isLeader = managedClubs?.some((club) => club.clubId === clubId && club.myRole === 'LEADER') ?? false;
  const recordRosterCheck = useRecordRosterCheckMutation(clubId);
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [skipError, setSkipError] = useState<string | null>(null);
  const skipButtonRef = useRef<HTMLButtonElement>(null);
  // 줄이 사라진 뒤에는 거슬러 올라갈 수 없어 창을 열 때 잡아 둔다.
  const cardHeadingRef = useRef<HTMLHeadingElement | null>(null);

  // 성공하면 점검 상태 캐시가 바로 바뀌어 줄과 창이 함께 사라진다 — 창을 따로 닫지 않는다.
  const confirmSkip = () => {
    setSkipError(null);
    recordRosterCheck.mutate(
      { semesterYear: item.semesterYear, semesterTerm: item.semesterTerm, result: 'SKIPPED' },
      {
        onError: (recordError) => {
          setSkipError(recordError.message);
          // 회장이 바뀌었을 수 있다 — 역할을 다시 받으면 버튼이 사라진다.
          if (recordError instanceof ApiError && recordError.status === 403) void refetchManagedClubs();
        },
      },
    );
  };

  return (
    <>
      <Link
        href={toRoute(row.href)}
        className="min-w-0 flex-1 basis-56 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ink"
      >
        <span className="block text-sm font-medium text-charcoal">{row.label}</span>
        <span className="block break-words break-keep text-xs text-charcoal-3">{row.context}</span>
        {/* 보이는 표시는 링크 밖에 있다 — 음성 제어로 '점검하기'라고 말해도 이 링크가 눌리게 이름에 넣는다. */}
        <span className="sr-only">{row.actionLabel}</span>
      </Link>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {isLeader ? (
          <button
            ref={skipButtonRef}
            type="button"
            onClick={(event) => {
              cardHeadingRef.current = event.currentTarget.closest('section')?.querySelector('h2') ?? null;
              setSkipError(null);
              setConfirmOpen(true);
            }}
            // 위아래 음수 여백 — 누르는 높이 44px 때문에 다른 할 일보다 줄이 높아지지 않게 한다.
            className="relative z-10 -my-1.5 min-h-11 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-charcoal-3 underline underline-offset-2 hover:text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          >
            이번 학기 안 보기
          </button>
        ) : null}
        <span aria-hidden="true" className="shrink-0 rounded-md border border-sage-soft bg-paper px-3 py-1.5 text-xs font-semibold text-ink">
          {row.actionLabel}
        </span>
      </span>
      <ConfirmDialog
        open={isConfirmOpen}
        // 학기 시작 전 2주는 달력의 '이번 학기'와 점검 학기가 다르다 — 학기 이름으로 묻는다.
        title={`${formatSemesterLabel(item.semesterYear, item.semesterTerm)} 명단 점검을 안 볼까요?`}
        description={`임원에게도 안 보여요. ${item.semesterTerm === 1 ? 2 : 1}학기 점검 때 다시 알려 드려요. 부원 정리는 부원 관리에서 언제든 할 수 있어요.`}
        confirmLabel="안 보기"
        confirmVariant="primary"
        confirmDisabled={!isLeader}
        isPending={recordRosterCheck.isPending}
        errorMessage={skipError}
        // 누른 버튼이 줄과 함께(또는 회장이 아니게 돼) 사라졌으면 돌아갈 곳이 없다 — 카드 제목으로 보낸다.
        onCloseAutoFocus={(event) => {
          if (skipButtonRef.current !== null) return;
          event.preventDefault();
          cardHeadingRef.current?.focus({ preventScroll: true });
        }}
        onConfirm={confirmSkip}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
