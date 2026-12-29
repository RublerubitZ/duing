'use client';

import type { ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

import type { ManagedClub } from '@duing/types';

import { ClubLogo } from '../../_components/ClubLogo';
import { ConsoleMobileHeader, type ConsoleMobileHeaderProps } from '../../_components/ConsoleMobileHeader';
import { consoleTabLabel, resolveConsoleRoute } from '../../_lib/consoleRoutes';
import { toRoute } from '../../_lib/route';
import {
  APPLICANT_DETAIL_PATH,
  FEES_PATH,
  INTERVIEW_PATH,
  JOIN_REQUESTS_PATH,
  MANAGE_ROUTES,
  PHOTOS_PATH,
} from '../_lib/manageRoutes';
import { FeesHeaderSummary } from './FeesHeaderSummary';
import { InterviewHeaderSummary } from './InterviewHeaderSummary';
import { JoinRequestsHeaderSummary } from './JoinRequestsHeaderSummary';
import { useManageNavGroups } from './ManageNav';

type Props = {
  club: ManagedClub;
  onOpenMenu: () => void;
};

/** 운영진 콘솔의 모바일 헤더 — 화면 이름과 뒤로는 경로 표, 이동 탭은 지금 켜진 메뉴의 묶음에서 온다. */
export function ManageMobileHeader({ club, onOpenMenu }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const groups = useManageNavGroups(club.clubId);
  const activeGroup = groups.find((group) => group.items.some((item) => item.active));

  const route = resolveConsoleRoute(MANAGE_ROUTES, pathname);
  let backPath = route?.back;
  if (backPath && route?.path === APPLICANT_DETAIL_PATH) {
    // 목록이 상세 링크에 실어 보낸 필터를 그대로 돌려준다. 이름·학번 검색어(q)는 목록과 같이 싣지 않는다.
    const listParams = new URLSearchParams(searchParams);
    listParams.delete('q');
    const listQuery = listParams.toString();
    if (listQuery) backPath = `${backPath}?${listQuery}`;
  }

  let summary: ReactNode;
  if (route?.path === JOIN_REQUESTS_PATH) summary = <JoinRequestsHeaderSummary clubId={club.clubId} />;
  else if (route?.path === FEES_PATH) summary = <FeesHeaderSummary clubId={club.clubId} />;
  else if (route?.path === PHOTOS_PATH) summary = '대표 활동 사진과 소개';

  let action: ConsoleMobileHeaderProps['action'];
  const recruitmentId = Number(pathname.split('/')[5]);
  // 숫자가 아닌 모집 번호로 들어오면 본문은 오류다 — 그 번호로 조회하거나 만들기로 보내지 않는다.
  if (route?.path === INTERVIEW_PATH && Number.isInteger(recruitmentId)) {
    summary = <InterviewHeaderSummary recruitmentId={recruitmentId} />;
    action = {
      href: toRoute(`/manage/clubs/${club.clubId}/recruitments/${recruitmentId}/interview/rounds/new`),
      label: '새 라운드',
    };
  }

  return (
    <ConsoleMobileHeader
      tone="operator"
      logo={
        <span className="grid h-full w-full place-items-center bg-gradient-to-br from-ink to-ink-soft text-[13px] font-extrabold text-white">
          <ClubLogo logoUrl={club.logoUrl}>{club.clubName.charAt(0)}</ClubLogo>
        </span>
      }
      owner={club.clubName}
      title={route?.title}
      summary={summary}
      action={action}
      backHref={backPath && toRoute(backPath)}
      expanded={route?.expanded}
      // 지금 열 수 없는 화면은 뺀다 — 이유는 메뉴가 알려 준다.
      tabs={activeGroup?.items.flatMap((item) =>
        item.href === null || item.opensNewWindow
          ? []
          : [{ href: item.href, label: consoleTabLabel(item.label), active: item.active }],
      )}
      tabsLabel={activeGroup?.label ?? undefined}
      menuLabel="메뉴 열기"
      onOpenMenu={onOpenMenu}
    />
  );
}
