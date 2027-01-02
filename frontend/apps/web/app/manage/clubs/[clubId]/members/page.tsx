'use client';

import { use, useId, useRef, useState } from 'react';
import Link from 'next/link';
import type { ClubMember } from '@duing/types';
import {
  useClubDetailQuery,
  useClubMembersQuery,
  useJoinRequestsQuery,
  useManagedClubsQuery,
  useMeQuery,
  useMyLatestLeaderSuccessionRequestQuery,
  useTransferLeaderMutation,
} from '@duing/hooks';
import { MemberKpis } from './_components/MemberKpis';
import { MemberFilterChips } from './_components/MemberFilterChips';
import { MemberTable } from './_components/MemberTable';
import { MemberDetailPanel } from './_components/MemberDetailPanel';
import { MemberBulkToolbar } from './_components/MemberBulkToolbar';
import { MemberCsvDownloadPopover } from './_components/MemberCsvDownloadPopover';
import { ClubInviteDialog } from './_components/ClubInviteDialog';
import { SuccessionRequestModal } from './_components/SuccessionRequestModal';
import { TransferLeaderDialog } from './_components/TransferLeaderDialog';
import {
  availableGenerations,
  EMPTY_MEMBER_FILTERS,
  filterMembers,
  normalizeMemberFilters,
  type MemberFilters,
} from './_lib/memberFilters';
import { memberPermissions } from './_lib/memberPermissions';
import { successionRequestBadgeText, successionRequestStatusChip } from './_lib/successionRequestStatus';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';
import { LoadingGate } from '@/components/loading/LoadingGate';

// 권한 가드는 [clubId]/layout.tsx 의 ManageGuard 공통이라 이 페이지에는 두지 않는다.
export default function ClubMembersPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId: clubIdParam } = use(params);
  const currentClubId = Number(clubIdParam);
  const isValidId = !isNaN(currentClubId);

  const { data: me, isLoading: isMeLoading } = useMeQuery();
  const { data: managedClubs, isLoading: isManagedLoading } = useManagedClubsQuery();
  const membersQuery = useClubMembersQuery(isValidId ? currentClubId : undefined);
  const members = membersQuery.data;
  // 실패한 뒤 받은 명단 없이 다시 받는 중 — 실패 안내를 두고 버튼만 잠근다. isFetching 이 아니라 fetchStatus 인 이유는 찜 목록과 같다(#1756).
  const isRetryingMembers =
    membersQuery.fetchStatus !== 'idle' && membersQuery.isFetchedAfterMount && members === undefined;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRetry = useRetrySuccessFocus(headingRef, members === undefined, isRetryingMembers);
  const { data: clubDetail, isLoading: isDetailLoading } = useClubDetailQuery(
    isValidId ? currentClubId : undefined,
  );
  const transferLeader = useTransferLeaderMutation(currentClubId);
  // 헤더 배지용 대기 건수. 실패해도 배지만 빠지고 화면은 그대로다(로딩 게이트에 넣지 않는다).
  const { data: pendingJoinRequests } = useJoinRequestsQuery(
    isValidId ? currentClubId : undefined,
    'PENDING',
  );
  // 내 최근 승계 요청 — 로딩·오류(404 포함)면 undefined 라 배지 없이 버튼을 지금처럼 둔다(fail-open, 로딩 게이트에 넣지 않는다).
  const { data: myLatestSuccessionRequest } = useMyLatestLeaderSuccessionRequestQuery(
    isValidId ? currentClubId : undefined,
  );
  const successionBadgeId = useId();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<MemberFilters>(EMPTY_MEMBER_FILTERS);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(() => new Set());
  // 상세 패널은 id 만 들고 렌더 시 전체 목록에서 파생한다 — 뮤테이션 invalidate 후 최신값을 반영하고,
  // 명단에서 사라지면(탈퇴 등 refetch) find 미스로 자동 닫힌다. 객체 스냅샷을 잡으면 스테일 데이터가 남는다.
  const [detailMemberId, setDetailMemberId] = useState<number | null>(null);
  const [transferTarget, setTransferTarget] = useState<ClubMember | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [successionOpen, setSuccessionOpen] = useState(false);

  const isMembersLoading = !isRetryingMembers && membersQuery.isPending;
  if (isMeLoading || isManagedLoading || isMembersLoading || isDetailLoading) {
    return <LoadingGate label="부원 목록 불러오는 중" />;
  }
  // me 쿼리만 실패한 극단 창(인증 만료급)에서 -1 폴백으로 자기 행 보호(isSelf)가 꺼진 채
  // 관리 버튼이 보이는 것을 막는다 — 권한 가드가 아니라 데이터 부재 fail-soft 다.
  if (!me) {
    return <LoadingGate label="부원 목록 불러오는 중" />;
  }

  const managedClub = managedClubs?.find((club) => club.clubId === currentClubId);
  // 레이아웃 가드를 통과했으므로 managedClub·me 는 사실상 항상 있다. 타입상의 옵셔널만
  // 최소 권한 쪽 기본값으로 닫는다 — 값이 비어도 회장·임원 전용 액션이 열리지 않는 방향.
  const viewerRole = managedClub?.myRole ?? 'MEMBER';
  const clubName = managedClub?.clubName ?? '';
  const viewerUserId = me.id;
  const useGeneration = clubDetail?.useGeneration ?? false;
  // 역할별로 무엇이 열리는지는 memberPermissions 가 단독 정의한다 — 이 페이지·벌크 툴바·상세 패널이 같은 표를 본다.
  const permissions = memberPermissions(viewerRole, { useGeneration });
  const memberList = members ?? [];
  const pendingCount = pendingJoinRequests?.length ?? 0;
  const successionBadgeText = myLatestSuccessionRequest
    ? successionRequestBadgeText(myLatestSuccessionRequest, new Date(), permissions.canRequestSuccession)
    : null;
  const isSuccessionPending =
    permissions.canRequestSuccession && myLatestSuccessionRequest?.status === 'PENDING';
  const generations = availableGenerations(memberList);
  // 사라진 기수를 가리키는 필터는 렌더 시점에 무효화 — 상태를 되돌리지 않아도 화면과 목록이 어긋나지 않는다.
  const effectiveFilters = normalizeMemberFilters(filters, generations);

  const filtered = filterMembers(memberList, { query, filters: effectiveFilters, useGeneration });
  const filteredIds = new Set(filtered.map((member) => member.memberId));

  // 필터와 무관하게 전체 목록에서 파생 — 필터로 가려져도 패널은 유지되고, 명단에서 빠지면 자동 닫힘.
  const detailMember =
    detailMemberId === null
      ? null
      : memberList.find((member) => member.memberId === detailMemberId) ?? null;
  const detailOpen = detailMember !== null;

  // 필터(칩·기수)가 바뀌면 화면에서 사라진 회원의 선택을 조용히 남기지 않도록 교집합으로 정리한다.
  // 검색어에는 적용하지 않는다 — 타이핑 한 글자에 선택이 영구 소실되고, 검색어를 지워도 복구되지 않는다.
  // 검색 중 가려진 선택은 벌크 툴바가 filtered 와 교집합만 대상으로 삼아 실행되지 않는다.
  function handleFiltersChange(nextFilters: MemberFilters) {
    setFilters(nextFilters);
    // 검색어를 빼고 계산한다 — 검색어를 포함하면 칩 클릭 한 번에 "검색에 안 걸린 선택"까지 사라져
    // 위 규칙(검색어는 선택을 건드리지 않는다)이 다른 입구로 깨진다.
    const visibleByFilters = new Set(
      filterMembers(memberList, { query: '', filters: nextFilters, useGeneration }).map(
        (member) => member.memberId,
      ),
    );
    setSelectedIds((prev) => new Set([...prev].filter((id) => visibleByFilters.has(id))));
  }

  function toggleSelect(memberId: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds((prev) => {
      const everyVisibleSelected =
        filtered.length > 0 && filtered.every((member) => prev.has(member.memberId));
      const next = new Set(prev);
      if (everyVisibleSelected) {
        filtered.forEach((member) => next.delete(member.memberId));
      } else {
        filtered.forEach((member) => next.add(member.memberId));
      }
      return next;
    });
  }

  function openDetail(member: ClubMember) {
    setDetailMemberId(member.memberId);
  }

  async function doTransfer() {
    if (!transferTarget) return;
    setTransferError(null);
    try {
      await transferLeader.mutateAsync(transferTarget.memberId);
      setTransferTarget(null);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : '회장 인계 실패');
    }
  }

  return (
    <div
      // 벌크 툴바 사용 가능 시 하단 여백: 선택하면 나타나는 fixed 툴바가 콘텐츠를 가리지 않도록 자리 확보(레이아웃 점프 회피).
      // 상·하 여백을 pt/pb 로 나눠 쓴다 — py 로 묶으면 아래 조건부 pb 와 그룹이 갈려 반응형 우선순위가 뒤집힌다.
      className={cn(
        'mx-auto max-w-6xl space-y-6 px-4 pb-10 pt-6 sm:px-6 sm:pb-10 sm:pt-10',
        // 모바일 툴바는 액션이 2행(2열 그리드)이라 데스크탑보다 높다 — 실측 136px 을 덮도록 더 크게 잡는다.
        permissions.bulkSelectable && 'pb-36 sm:pb-28',
      )}
    >
      {/* lg 미만은 제목 아래로 액션을 내린다 — 액션 묶음이 shrink-0 라 한 줄에 두면 뷰포트를 넘겨
          가로 스크롤이 생기고 제목이 한 글자씩 접힌다(임원 4버튼 실측: 375px→528px, 768px→813px).
          md 부터는 사이드바가 280px 을 먹어 오히려 더 좁으므로, 액션이 확실히 들어가는 lg 에서만 한 줄로 둔다. */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none max-md:sr-only">
            부원 관리
          </h1>
          <p className="mt-1 text-sm text-charcoal-3">
            {useGeneration
              ? '부원을 검색·필터하고 기수를 정리할 수 있어요. 역할 변경·탈퇴·회장 인계는 회장 전용이에요.'
              : '부원을 검색·필터할 수 있어요. 역할 변경·탈퇴·회장 인계는 회장 전용이에요.'}
          </p>
        </div>
        {/* 승계 요청 배지는 액션 묶음 밖 둘째 줄(버튼 아래) — 묶음 안에 두면 lg 에서 묶음이 배지만큼 넓어져 제목 칸이 눌린다. */}
        <div className="flex flex-col items-start gap-2 lg:shrink-0 lg:items-end">
          <div className="flex flex-wrap items-center gap-2">
            {/* 가입 요청 처리·부원 초대는 운영진(LEADER/OFFICER) 공통 권한이다. 모집과 무관한
                부원 초대 링크가 실기능으로 추가돼 초대 진입점을 복원했다(스펙 2026-08-08 §7). */}
            <ClubInviteDialog clubId={currentClubId} useGeneration={useGeneration} />
            <Link
              href={toRoute(`/manage/clubs/${currentClubId}/members/requests`)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-charcoal-2 hover:border-ink hover:text-ink"
            >
              가입 요청
              {pendingCount > 0 && (
                <span className="rounded-full bg-danger px-1.5 py-0.5 text-xs font-semibold text-paper">
                  {pendingCount}
                </span>
              )}
            </Link>
            {/* 명단 다운로드는 운영진(LEADER/OFFICER) 공통 — 운영 권한 자체는 레이아웃 가드가 이미 보장한다. */}
            {members !== undefined && (
              <MemberCsvDownloadPopover
                clubId={currentClubId}
                clubName={clubName}
                memberIds={filteredIds}
                useGeneration={useGeneration}
              />
            )}
            {/* 대기 중이면 disabled 대신 aria-disabled — 제출 직후 재조회로 잠겨도 포커스가 body 로 빠지지 않고, Tab 으로 닿아 배지 설명이 읽힌다. */}
            {permissions.canRequestSuccession && (
              <button
                type="button"
                onClick={() => {
                  if (!isSuccessionPending) setSuccessionOpen(true);
                }}
                aria-disabled={isSuccessionPending || undefined}
                aria-describedby={isSuccessionPending ? successionBadgeId : undefined}
                className="shrink-0 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-charcoal-2 hover:border-ink hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:border-line aria-disabled:hover:text-charcoal-2"
              >
                회장 승계 요청
              </button>
            )}
          </div>
          {myLatestSuccessionRequest && successionBadgeText !== null && (
            <span
              id={successionBadgeId}
              className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
                successionRequestStatusChip(myLatestSuccessionRequest.status).badgeClass,
              )}
            >
              {successionBadgeText}
            </span>
          )}
        </div>
      </header>

      {members === undefined ? (
        <ListLoadError
          message="부원 목록을 불러오지 못했어요."
          onRetry={() => {
            markRetry();
            void membersQuery.refetch();
          }}
          isRetrying={isRetryingMembers}
        />
      ) : (
        <>
          <MemberKpis members={memberList} useGeneration={useGeneration} />

          <div className="space-y-3">
            <MemberFilterChips
              query={query}
              filters={effectiveFilters}
              onQueryChange={setQuery}
              onChange={handleFiltersChange}
              useGeneration={useGeneration}
              generations={generations}
            />
            <p className="text-sm font-medium text-charcoal-2">결과 {filtered.length}명</p>
          </div>

          <div
            className={
              detailOpen
                ? 'gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start'
                : undefined
            }
          >
            <div className="min-w-0">
              <MemberTable
                members={filtered}
                useGeneration={useGeneration}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleAll={toggleAll}
                onOpenDetail={openDetail}
                query={query}
                selectable={permissions.bulkSelectable}
              />
            </div>
            <div className="lg:sticky lg:top-4">
              <MemberDetailPanel
                member={detailMember}
                clubId={currentClubId}
                useGeneration={useGeneration}
                viewerRole={viewerRole}
                viewerUserId={viewerUserId}
                open={detailOpen}
                onClose={() => setDetailMemberId(null)}
                onTransferLeader={(target) => {
                  setDetailMemberId(null);
                  setTransferTarget(target);
                }}
              />
            </div>
          </div>
        </>
      )}

      {permissions.bulkSelectable && (
        <MemberBulkToolbar
          clubId={currentClubId}
          selectedIds={selectedIds}
          members={filtered}
          useGeneration={useGeneration}
          viewerRole={viewerRole}
          refetchMembers={async () => {
            // 실패한 일괄 요청이 이미 시작한 재조회가 있으면 그 결과를 쓴다.
            const { data, isSuccess } = await membersQuery.refetch({ cancelRefetch: false });
            return isSuccess ? data : undefined;
          }}
          onDone={() => setSelectedIds(new Set())}
        />
      )}

      {transferError && <p className="text-sm text-coral-deep">{transferError}</p>}

      {transferTarget && (
        <TransferLeaderDialog
          target={transferTarget}
          clubId={currentClubId}
          clubName={clubName}
          isPending={transferLeader.isPending}
          onConfirm={doTransfer}
          onCancel={() => {
            setTransferTarget(null);
            setTransferError(null);
          }}
        />
      )}

      {successionOpen && (
        <SuccessionRequestModal
          clubId={currentClubId}
          clubName={clubName}
          latestRequest={myLatestSuccessionRequest ?? null}
          onClose={() => setSuccessionOpen(false)}
        />
      )}
    </div>
  );
}
