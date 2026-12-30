'use client';

import { use, useId, useRef, useState } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { useClubMembersQuery, useClubRosterCheckQuery, useManagedClubsQuery } from '@duing/hooks';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { cn } from '@/app/_lib/cn';
import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { toRoute } from '@/app/_lib/route';
import { formatSemesterLabel } from '@/app/_lib/semesterLabel';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import { ArrowLeft } from '@/components/duing/Icon';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { RosterCheckList } from './_components/RosterCheckList';
import { RosterRemoveConfirmDialog } from './_components/RosterRemoveConfirmDialog';
import { groupRoster } from './_lib/rosterGroups';
import { useFinishRosterCheck, type OpenRosterCheck, type RemovalFailure } from './_lib/useFinishRosterCheck';

// 권한 가드는 [clubId]/layout.tsx 의 ManageGuard 공통이라 이 페이지에는 두지 않는다.
export default function RosterCheckPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId: clubIdParam } = use(params);
  const clubId = parsePositiveIdParam(clubIdParam);
  if (clubId === null) {
    notFound();
  }

  return <RosterCheckView clubId={clubId} />;
}

function RosterCheckView({ clubId }: { clubId: number }) {
  const { data: managedClubs } = useManagedClubsQuery();
  const isLeader = managedClubs?.some((club) => club.clubId === clubId && club.myRole === 'LEADER') ?? false;
  const statusQuery = useClubRosterCheckQuery(clubId);
  const membersQuery = useClubMembersQuery(clubId);
  const members = membersQuery.data;

  // 한 번 열린 점검은 닫지 않는다 — 고르는 중에 다른 운영진이 끝내거나 상태를 다시 받지 못해도 선택이 남는다.
  const [openCheck, setOpenCheck] = useState<OpenRosterCheck | null>(null);
  if (statusQuery.data?.pending && statusQuery.data !== openCheck) setOpenCheck(statusQuery.data);

  // 옛 캐시의 명단으로는 열지 않는다 — 다시 받기가 끝나고 성공해야 연다. 한 번 연 뒤에는 다시 받지 못해도 명단과 선택을 남긴다.
  // isFetching 이 아니라 fetchStatus 로 본다 — 재시도를 기다리다 탭이 가려지면 '멈춤(paused)'이라 isFetching 이 거짓이다.
  const [isRosterOpen, setIsRosterOpen] = useState(false);
  if (!isRosterOpen && membersQuery.isSuccess && membersQuery.fetchStatus === 'idle') setIsRosterOpen(true);

  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set());
  const { checkFirst, others } = groupRoster(members ?? []);
  // 고른 뒤 명단에서 빠졌거나 회장이 아니게 됐으면 고르지 않은 것으로 본다.
  const selectedMembers = isLeader
    ? [...checkFirst, ...others].filter((member) => selectedIds.has(member.memberId))
    : [];

  const finishing = useFinishRosterCheck({ clubId, openCheck, isLeader, onSelectionChange: setSelectedIds });
  // 그 뒤 명단에서 빠진 사람은 실패로 보이지 않는다.
  const removalFailures = finishing.failures.filter((failure) =>
    members?.some((member) => member.memberId === failure.member.memberId),
  );
  const refusedRemovals = removalFailures.filter((failure) => !failure.isResultUnknown);
  const unknownRemovals = removalFailures.filter((failure) => failure.isResultUnknown);
  const removalFailureRef = useRef<HTMLDivElement>(null);
  const finishErrorId = useId();
  // 확인 창이 열려 있으면 창이 대신 보인다 — 진행 표시도, 끝내지 못한 이유도.
  const isDialogOpen = finishing.confirming !== null;
  const isFinishErrorShown = finishing.finishError !== null && !isDialogOpen;
  const isFinishingWithoutDialog = finishing.isRunning && !isDialogOpen;

  const headingRef = useRef<HTMLHeadingElement>(null);
  // 다시 받지 못했으면 옛 캐시의 '점검할 것 없음'을 믿지 않는다.
  const statusFailure = useLoadFailure(withoutStaleData(statusQuery), headingRef);
  const membersFailure = useLoadFailure(isRosterOpen ? membersQuery : withoutStaleData(membersQuery), headingRef);
  const failures = [statusFailure, membersFailure].filter((failure) => failure.isShown);

  const isListShown = openCheck !== null && isRosterOpen && members !== undefined;
  const isNothingToCheck = openCheck === null && !statusFailure.isShown && statusQuery.data?.pending === false;

  function toggleSelect(memberId: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  return (
    <div className="md:flex md:min-h-dvh md:flex-col">
      <div
        className={cn(
          'mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pb-10 md:px-6 md:pt-10',
          // 모바일 고정 바가 마지막 줄을 가리지 않게.
          isListShown && 'max-md:pb-[calc(6.5rem+env(safe-area-inset-bottom))]',
          isListShown && isFinishErrorShown && 'max-md:pb-[calc(10rem+env(safe-area-inset-bottom))]',
        )}
      >
        <header className="max-md:sr-only">
          <Link
            href={toRoute(`/manage/clubs/${clubId}`)}
            className="inline-flex items-center gap-1 text-sm font-medium text-charcoal-3 hover:text-ink max-md:hidden"
          >
            <ArrowLeft size={14} aria-hidden />
            대시보드로
          </Link>
          <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-xl font-bold outline-none">
            부원 명단 점검
          </h1>
        </header>

        {isListShown ? (
          <>
            <div>
              <p className="text-[17px] font-bold text-ink-deep md:text-[15px]">
                {formatSemesterLabel(openCheck.semesterYear, openCheck.semesterTerm)}
              </p>
              <p className="mt-0.5 break-keep text-sm text-charcoal-2">
                {isLeader
                  ? '그만둔 부원을 골라 주세요. 고른 사람만 명단에서 빠져요.'
                  : '그만둔 부원이 있으면 회장에게 알려 주세요. 탈퇴 처리는 회장만 할 수 있어요.'}
              </p>
            </div>
            {removalFailures.length > 0 && (
              <div
                ref={removalFailureRef}
                role="alert"
                tabIndex={-1}
                className="space-y-2 break-keep rounded-md bg-coral/5 px-4 py-3 text-sm text-coral-deep outline-none [overflow-wrap:anywhere]"
              >
                <RemovalFailureGroup
                  heading={`${refusedRemovals.length}명을 탈퇴 처리하지 못했어요.`}
                  failures={refusedRemovals}
                />
                <RemovalFailureGroup
                  heading={`${unknownRemovals.length}명은 처리됐는지 확인하지 못했어요. 연결을 확인하고 다시 눌러 주세요.`}
                  failures={unknownRemovals}
                />
              </div>
            )}
            <fieldset disabled={finishing.isRunning} className="min-w-0 space-y-4">
              <RosterCheckList
                checkFirst={checkFirst}
                others={others}
                selectable={isLeader}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
              />
            </fieldset>
          </>
        ) : isNothingToCheck ? (
          <div className="card px-6 py-12 text-center">
            <p className="text-sm font-semibold text-charcoal-2">지금은 점검할 것이 없어요.</p>
            <Link href={toRoute(`/manage/clubs/${clubId}/members`)} className="btn btn-secondary mt-4">
              부원 관리
            </Link>
          </div>
        ) : failures.length > 0 ? (
          <ListLoadError
            message="부원 명단을 불러오지 못했어요."
            onRetry={() => failures.forEach((failure) => failure.retry())}
            isRetrying={failures.some((failure) => failure.isRetrying)}
          />
        ) : (
          <LoadingGate label="부원 명단 불러오는 중" />
        )}
      </div>

      {isListShown && (
        <div
          role="region"
          aria-label="명단 점검 작업"
          data-bottom-bar
          // md 부터는 본문 안에 붙인다 — 화면 전체에 고정하면 늘 떠 있는 이 바가 사이드바 아래쪽(로그아웃)을 덮는다.
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:sticky md:mt-auto"
        >
          <div className="mx-auto max-w-3xl px-4 py-3 md:px-6">
            {isFinishErrorShown && (
              <p id={finishErrorId} role="alert" className="mb-2 break-keep text-sm text-coral-deep [overflow-wrap:anywhere]">
                {finishing.finishError}
              </p>
            )}
            <div className="flex items-center">
              {/* 확인 창이 떠 있어도 이 영역은 읽힌다 — 처리되며 줄어드는 인원은 알리지 않는다. */}
              <span aria-live="polite" className="sr-only">
                {isFinishingWithoutDialog && '점검 끝내는 중'}
                {!finishing.isRunning && selectedMembers.length > 0 && `${selectedMembers.length}명 선택`}
              </span>
              {selectedMembers.length > 0 && (
                <p aria-hidden="true" className="text-sm font-semibold text-charcoal max-md:hidden">
                  {selectedMembers.length}명 선택
                </p>
              )}
              <button
                type="button"
                // disabled 는 누른 버튼의 초점을 떨어뜨려 실패 뒤 처음부터 다시 찾게 한다 — 처리 중 누름은 start 가 무시한다.
                aria-disabled={finishing.isRunning || undefined}
                aria-describedby={isFinishErrorShown ? finishErrorId : undefined}
                onClick={() => finishing.start(selectedMembers)}
                className={cn(
                  'btn btn-primary min-h-12 max-md:flex-1 md:ml-auto md:min-h-11',
                  finishing.isRunning && 'cursor-not-allowed opacity-50 hover:bg-ink',
                )}
              >
                {isFinishingWithoutDialog && <ButtonSpinner />}
                {selectedMembers.length > 0
                  ? `${selectedMembers.length}명 탈퇴 처리하고 점검 끝내기`
                  : '모두 맞아요, 점검 끝내기'}
              </button>
            </div>
          </div>
        </div>
      )}

      <RosterRemoveConfirmDialog
        open={finishing.confirming === 'REMOVE'}
        members={finishing.targets}
        isPending={finishing.isRunning}
        confirmDisabled={!isLeader}
        // 처리하지 못한 사람이 있으면 목록 위 안내로 옮긴다 — 아래 버튼으로 돌아가면 긴 명단에서는 안내가 화면 밖이다.
        onCloseAutoFocus={(event) => {
          if (removalFailureRef.current === null) return;
          event.preventDefault();
          removalFailureRef.current.focus();
        }}
        onConfirm={finishing.confirm}
        onCancel={finishing.cancel}
      />
      <ConfirmDialog
        open={finishing.confirming === 'FINISH'}
        title="명단 점검을 끝낼까요?"
        description="회장의 할 일에서도 사라져요. 그만둔 부원이 있으면 끝내지 말고 회장에게 알려 주세요."
        confirmLabel="점검 끝내기"
        confirmVariant="primary"
        isPending={finishing.isRunning}
        busyLabel="점검 끝내는 중"
        errorMessage={finishing.finishError}
        onConfirm={finishing.confirm}
        onCancel={finishing.cancel}
      />
    </div>
  );
}

function RemovalFailureGroup({ heading, failures }: { heading: string; failures: RemovalFailure[] }) {
  if (failures.length === 0) return null;
  return (
    <div>
      <p className="font-semibold">{heading}</p>
      <ul className="mt-1 list-disc pl-4">
        {failures.map(({ member, message }) => (
          <li key={member.memberId}>
            {member.name} <span className="tabular-nums">{member.studentId}</span> · {message}
          </li>
        ))}
      </ul>
    </div>
  );
}
