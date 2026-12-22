'use client';

import { Check, ChevronDown } from 'lucide-react';
import type { ManagedClub } from '@duing/types';
import { ClubLogo } from '@/app/_components/ClubLogo';
import { cn } from '@/app/_lib/cn';
import { clubMemberRoleLabel } from '@/app/_lib/clubMemberRoleLabel';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { requestGuardedNavigation } from '@/app/_lib/useUnsavedChangesGuard';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toRoute } from '../../_lib/route';

type ClubSwitcherProps = {
  managedClubs: ManagedClub[];
  currentClubId: number | null;
  /**
   * 클럽 선택 직후 호출 — 모바일 드로어 닫기용. 드롭다운은 포털로 렌더되어 Sheet 의 anchor 클릭 감지가 닿지 않는다.
   * navigated: 실제 페이지 이동(router.push)이 시작됐는지 — 현재 동아리를 다시 고르거나, 저장하지 않은 글이 있어 이탈 가드가 먼저 물으면 false.
   */
  onNavigate?: (navigated: boolean) => void;
};

/** 클럽 로고(실패 시 첫 글자 폴백). ClubLogo 규약대로 컨테이너가 relative·사이즈·모양·배경을 책임진다. */
function ClubAvatar({
  club,
  className,
  textClassName,
}: {
  club: ManagedClub;
  className: string;
  textClassName: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden bg-gradient-to-br from-ink to-ink-soft font-extrabold text-white',
        className,
      )}
    >
      <ClubLogo logoUrl={club.logoUrl}>
        <span className={textClassName}>{club.clubName.charAt(0)}</span>
      </ClubLogo>
    </span>
  );
}

export function ClubSwitcher({ managedClubs, currentClubId, onNavigate }: ClubSwitcherProps) {
  const router = useGuardedRouter();
  const currentClub = managedClubs.find((club) => club.clubId === currentClubId) ?? managedClubs[0];
  if (!currentClub) {
    return null;
  }

  // 0건이면 칩을 달지 않는다 — 기간만 끝나고 아직 마감 전인 모집도 0건으로 세어져 '모집종료'라 단정할 수 없다.
  const recruiting = currentClub.activeRecruitmentCount > 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`동아리 전환 — 현재 ${currentClub.clubName}`}
          className={cn(
            'group flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left outline-none',
            'hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-sage data-[state=open]:bg-white/10',
            'motion-safe:transition-colors motion-safe:duration-200',
          )}
        >
          <ClubAvatar club={currentClub} className="h-10 w-10 rounded-[13px]" textClassName="text-[17px]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-extrabold text-white">{currentClub.clubName}</span>
            <span className="mt-0.5 flex items-center gap-1.5">
              <span className="shrink-0 rounded-full bg-sage px-1.5 py-px text-[11px] font-extrabold text-ink-deep">
                {clubMemberRoleLabel(currentClub.myRole)}
              </span>
              {/* 표시 상태가 아니라 실제로 열린 모집 수(activeRecruitmentCount = 백엔드 effectivelyOpen) 기준이라 상태 라벨 테이블을 쓰지 않는다. */}
              {recruiting && (
                <span className="shrink-0 rounded-full bg-sage/20 px-1.5 py-px text-[11px] font-bold text-sage-mist">
                  모집중
                </span>
              )}
            </span>
          </span>
          <ChevronDown
            size={16}
            aria-hidden
            className="shrink-0 text-white/55 motion-safe:transition-transform motion-safe:duration-200 group-data-[state=open]:rotate-180"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={6}
        // 운영 동아리가 많으면 뷰포트 아래로 잘린다 — Radix 가 계산한 가용 높이 안에서 스크롤한다.
        // 공용 dropdown-menu 의 overflow-hidden 과 공존해도 overflow-y 가 y 축을 이긴다.
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-[248px] overflow-y-auto border-white/10 bg-console-deep p-1.5 text-white shadow-4"
      >
        <DropdownMenuLabel className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-white/60">
          내 동아리 {managedClubs.length}
        </DropdownMenuLabel>
        {managedClubs.map((club) => {
          const isCurrent = club.clubId === currentClubId;
          return (
            <DropdownMenuItem
              key={club.clubId}
              onSelect={() => {
                const route = toRoute(`/manage/clubs/${club.clubId}`);
                const navigates = !isCurrent && !requestGuardedNavigation(route);
                if (navigates) router.push(route);
                onNavigate?.(navigates);
              }}
              className="cursor-pointer gap-2.5 rounded-sm px-2.5 py-2 focus:bg-white/10 focus:text-white"
            >
              <ClubAvatar club={club} className="h-[30px] w-[30px] rounded-[9px]" textClassName="text-[13px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-white">{club.clubName}</span>
                <span className="block text-xs text-white/65">
                  {clubMemberRoleLabel(club.myRole)}
                  {/* 표시 상태가 아니라 실제로 열린 모집 수(activeRecruitmentCount = 백엔드 effectivelyOpen) 기준이라 상태 라벨 테이블을 쓰지 않는다. */}
                  {club.activeRecruitmentCount > 0 && (
                    <>
                      {' · '}
                      <span className="text-sage-mist">모집중</span>
                    </>
                  )}
                </span>
              </span>
              {isCurrent && (
                <>
                  <Check size={15} aria-hidden className="shrink-0 text-sage" />
                  <span className="sr-only">현재 선택됨</span>
                </>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
