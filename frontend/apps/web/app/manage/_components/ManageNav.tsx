'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CalendarCheck,
  ClipboardList,
  ExternalLink,
  Image as ImageIcon,
  Info,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import {
  useClubFacilityBookingsQuery,
  useClubRecruitmentsQuery,
  useManagedClubsQuery,
  useRecruitmentDetailQuery,
} from '@duing/hooks';
import { cn } from '../../_lib/cn';
import { toRoute } from '../../_lib/route';

type ManageNavProps = {
  currentClubId: number;
  /** 데스크탑 사이드바 접힘 상태 — 아이콘만 표시하고 라벨은 sr-only + title 로 옮긴다. */
  collapsed?: boolean;
};

type NavItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** null 이면 비활성 안내 항목 (지원자/면접/통계 — 모집 미선택·외부 폼·면접 미사용). typedRoutes 이므로 Route 타입. */
  href: Route | null;
  active: boolean;
  /** 비활성 사유 문구. href 가 null 일 때만 쓴다. */
  disabledHint?: string;
  /** 콘솔 밖 화면 — 새 창으로 열고 모바일 헤더의 이동 탭에는 넣지 않는다. */
  opensNewWindow?: boolean;
};

type NavGroup = {
  /** null 이면 라벨 없는 최상단 그룹 (대시보드) */
  label: string | null;
  items: NavItem[];
};

const NO_RECRUITMENT_HINT = '모집을 먼저 선택하세요';
const EXTERNAL_MODE_HINT = '외부 폼 모집은 사용하지 않아요';
const NO_INTERVIEW_HINT = '면접을 쓰지 않는 모집이에요';

/** 운영진 콘솔의 메뉴 — 사이드바·드로어와 모바일 헤더의 이동 탭이 같은 묶음·링크·켜짐 판정을 쓴다. */
export function useManageNavGroups(currentClubId: number): NavGroup[] {
  const pathname = usePathname();

  const dashboardPath = toRoute(`/manage/clubs/${currentClubId}`);
  const recruitmentsPath = toRoute(`/manage/clubs/${currentClubId}/recruitments`);
  const photosPath = toRoute(`/manage/clubs/${currentClubId}/photos`);
  const membersPath = toRoute(`/manage/clubs/${currentClubId}/members`);
  const joinRequestsPath = toRoute(`/manage/clubs/${currentClubId}/members/requests`);
  const feesPath = toRoute(`/manage/clubs/${currentClubId}/fees`);
  const infoPath = toRoute(`/manage/clubs/${currentClubId}/info`);
  const facilityBookingsPath = toRoute(`/manage/clubs/${currentClubId}/facility-bookings`);
  // 공지·일정을 올리는 화면은 콘솔이 아니라 부원 화면에 있다.
  const memberNoticesPath = toRoute(`/clubs/${currentClubId}/member/notices`);

  // 시설 예약은 중앙동아리만 신청할 수 있다(백엔드 ClubEligibilityPolicy) — 중앙동아리가 아니면 메뉴를 숨긴다.
  // 다만 중앙에서 해제돼도 예약은 남으므로(해제가 예약을 취소하지 않는다) 기록이 하나라도 있으면 메뉴를 남긴다.
  // fail-open — 운영 동아리 목록을 아직 모르거나 예약 조회가 실패하면 숨기지 않는다("알려진 비중앙·알려진 0건만 숨김").
  // 예약 조회는 비중앙일 때만 한다.
  const { data: managedClubs } = useManagedClubsQuery();
  const isKnownNonCentral = managedClubs?.find((club) => club.clubId === currentClubId)?.centralClub === false;
  const { data: nonCentralBookings, isError: isBookingsError } = useClubFacilityBookingsQuery(
    isKnownNonCentral ? currentClubId : undefined,
  );
  const showFacilityBookings = !isKnownNonCentral || isBookingsError || (nonCentralBookings?.length ?? 0) > 0;

  // 모집 하위 페이지(상세/지원자/통계/면접 등)를 보는 중이면 해당 모집 컨텍스트로
  // 지원자·면접·통계 진입을 활성화한다. 모집을 선택하지 않은 목록·신규 작성 화면에서는 비활성 안내를 유지한다.
  const recruitmentSubPath = pathname.startsWith(`${recruitmentsPath}/`)
    ? pathname.slice(recruitmentsPath.length + 1).split('/')[0]
    : undefined;
  const activeRecruitmentId =
    recruitmentSubPath && /^\d+$/.test(recruitmentSubPath) ? recruitmentSubPath : undefined;

  // 외부 폼 모집은 지원서·면접·통계를 쓰지 않으므로 세 진입점을 비활성 안내로 바꾼다(스펙 §5.1).
  // fail-open — 모드를 아직 모르는 로딩·조회 실패 상태는 링크를 그대로 둔다("알려진 EXTERNAL 만 숨김").
  const { data: activeRecruitment } = useRecruitmentDetailQuery(
    activeRecruitmentId === undefined ? undefined : Number(activeRecruitmentId),
  );
  const isExternalRecruitment = activeRecruitment?.applicationMode === 'EXTERNAL';

  // 지원자는 모집 컨텍스트가 없어도 클럽 단위 진입 라우트로 열어둔다(아카이브 스펙 §3) —
  // 진입 페이지가 진행 중 모집으로 자동 이동하거나 마감 아카이브를 보여준다.
  // 외부 폼 모집을 보는 중일 때만 예외적으로 비활성 안내를 유지한다(지원자 관리 자체가 없음).
  const applicantsPath = isExternalRecruitment
    ? null
    : activeRecruitmentId
      ? toRoute(`/manage/clubs/${currentClubId}/recruitments/${activeRecruitmentId}/applicants`)
      : toRoute(`/manage/clubs/${currentClubId}/applicants`);
  // 면접·통계는 클럽 단위 진입 라우트가 없다 — 모집 컨텍스트가 없으면 진행 중(raw OPEN) 자체 폼 모집의
  // 화면으로 바로 보낸다(지원자 진입 라우트와 같은 판정). OPEN 은 클럽당 최대 1건(V38)이라 정렬 없이
  // find 로 충분하다. 목록은 대시보드·모집 관리와 같은 쿼리키라 대부분 캐시 재사용이고, 진행 중
  // 모집이 없거나 아직 못 받았으면 비활성 안내를 유지한다.
  const { data: clubRecruitments } = useClubRecruitmentsQuery(currentClubId);
  const openRecruitment = clubRecruitments?.find(
    (recruitment) => recruitment.status === 'OPEN' && recruitment.applicationMode === 'SELF',
  );
  const targetRecruitmentId = activeRecruitmentId ?? openRecruitment?.id;
  const statsPath =
    targetRecruitmentId !== undefined && !isExternalRecruitment
      ? toRoute(`/manage/clubs/${currentClubId}/recruitments/${targetRecruitmentId}/stats`)
      : null;
  // 면접은 모집마다 쓸지 정한다 — 위와 같이 아직 모르면 링크를 둔다("알려진 미사용만 숨김").
  const targetRecruitment = activeRecruitmentId !== undefined ? activeRecruitment : openRecruitment;
  const isInterviewUnused = targetRecruitment?.useInterview === false;
  const interviewPath =
    targetRecruitmentId !== undefined && !isExternalRecruitment && !isInterviewUnused
      ? toRoute(`/manage/clubs/${currentClubId}/recruitments/${targetRecruitmentId}/interview`)
      : null;
  const recruitmentActionHint = isExternalRecruitment ? EXTERNAL_MODE_HINT : NO_RECRUITMENT_HINT;

  const isApplicantsActive = applicantsPath !== null && pathname.startsWith(applicantsPath);
  const isInterviewActive = interviewPath !== null && pathname.startsWith(interviewPath);
  const isStatsActive = statsPath !== null && pathname.startsWith(statsPath);
  // 지원자/면접/통계 하위 페이지에서는 그 항목이 활성이므로 "모집 관리" 중복 강조를 끈다.
  const isRecruitmentsActive =
    pathname.startsWith(recruitmentsPath) && !isApplicantsActive && !isInterviewActive && !isStatsActive;
  const isJoinRequestsActive = pathname.startsWith(joinRequestsPath);

  return [
    {
      label: null,
      items: [
        {
          key: 'dashboard',
          label: '대시보드',
          icon: LayoutDashboard,
          href: dashboardPath,
          active: pathname === dashboardPath,
        },
      ],
    },
    {
      label: '모집',
      items: [
        {
          key: 'recruitments',
          label: '모집 관리',
          icon: ClipboardList,
          href: recruitmentsPath,
          active: isRecruitmentsActive,
        },
        {
          key: 'applicants',
          label: '지원자',
          icon: Users,
          href: applicantsPath,
          active: isApplicantsActive,
          disabledHint: recruitmentActionHint,
        },
        {
          key: 'interview',
          label: '면접',
          icon: MessagesSquare,
          href: interviewPath,
          active: isInterviewActive,
          disabledHint: isInterviewUnused && !isExternalRecruitment ? NO_INTERVIEW_HINT : recruitmentActionHint,
        },
        {
          key: 'stats',
          label: '통계',
          icon: BarChart3,
          href: statsPath,
          active: isStatsActive,
          disabledHint: recruitmentActionHint,
        },
      ],
    },
    {
      label: '운영',
      items: [
        {
          key: 'members',
          label: '부원 관리',
          icon: UsersRound,
          href: membersPath,
          active: pathname.startsWith(membersPath) && !isJoinRequestsActive,
        },
        { key: 'join-requests', label: '가입 요청', icon: UserPlus, href: joinRequestsPath, active: isJoinRequestsActive },
        { key: 'fees', label: '회비 관리', icon: Wallet, href: feesPath, active: pathname.startsWith(feesPath) },
        ...(showFacilityBookings
          ? [
              {
                key: 'facility-bookings',
                label: '시설 예약',
                icon: CalendarCheck,
                href: facilityBookingsPath,
                active: pathname.startsWith(facilityBookingsPath),
              },
            ]
          : []),
        { key: 'photos', label: '활동 피드', icon: ImageIcon, href: photosPath, active: pathname.startsWith(photosPath) },
        {
          key: 'member-notices',
          label: '공지·일정',
          icon: Megaphone,
          href: memberNoticesPath,
          active: false,
          opensNewWindow: true,
        },
      ],
    },
    {
      label: '설정',
      items: [
        { key: 'info', label: '동아리 정보', icon: Info, href: infoPath, active: pathname.startsWith(infoPath) },
      ],
    },
  ];
}

export function ManageNav({ currentClubId, collapsed = false }: ManageNavProps) {
  const groups = useManageNavGroups(currentClubId);

  return (
    <nav
      aria-label="운영 메뉴"
      className={cn('min-h-0 flex-1 overflow-y-auto pb-2', collapsed ? 'px-3.5' : 'px-4')}
    >
      {groups.map((group, groupIndex) => (
        <div key={group.label ?? 'top'} className="mb-1.5">
          {group.label &&
            (collapsed ? (
              groupIndex > 0 && <div aria-hidden className="h-2" />
            ) : (
              <p className="px-3 pb-1 pt-2.5 text-xs font-semibold text-white/60">
                {group.label}
              </p>
            ))}
          {group.items.map((item) => (
            <ManageNavItem key={item.key} item={item} collapsed={collapsed} />
          ))}
        </div>
      ))}
    </nav>
  );
}

function ManageNavItem({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const Icon = item.icon;

  if (item.href === null) {
    // 지원자/면접/통계 — 모집 컨텍스트가 없거나 외부 폼 모집·면접 미사용일 때의 비활성 안내
    const hint = item.disabledHint ?? NO_RECRUITMENT_HINT;
    if (collapsed) {
      return (
        <span
          title={`${item.label} — ${hint}`}
          className="my-0.5 flex cursor-not-allowed select-none justify-center rounded-md py-2.5 text-white/25"
        >
          <Icon size={19} aria-hidden className="shrink-0" />
          <span className="sr-only">{`${item.label} — ${hint}`}</span>
        </span>
      );
    }
    return (
      <span className="my-0.5 block cursor-not-allowed select-none rounded-md px-3 py-2.5 text-[13.5px] text-white/35">
        <span className="flex items-center gap-3">
          <Icon size={19} aria-hidden className="shrink-0 text-white/25" />
          {item.label}
        </span>
        {/* 안내 문구는 읽혀야 하는 설명이라 비활성 라벨보다 밝게 둔다(진한 바탕 위 4.5:1 이상). */}
        <span className="mt-0.5 block pl-8 text-xs leading-tight text-white/60">{hint}</span>
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      target={item.opensNewWindow ? '_blank' : undefined}
      rel={item.opensNewWindow ? 'noopener noreferrer' : undefined}
      aria-current={item.active ? 'page' : undefined}
      title={collapsed ? `${item.label}${item.opensNewWindow ? ' (새 창)' : ''}` : undefined}
      className={cn(
        'relative my-0.5 flex items-center gap-3 rounded-md py-2.5 text-[13.5px] font-semibold outline-none',
        'focus-visible:ring-2 focus-visible:ring-sage motion-safe:transition-colors motion-safe:duration-200',
        collapsed ? 'justify-center px-0' : 'px-3',
        item.active ? 'bg-white/10 font-bold text-white' : 'text-white/75 hover:bg-white/5 hover:text-white',
      )}
    >
      {item.active && (
        <span
          aria-hidden
          className={cn(
            'absolute top-1/2 h-[26px] w-[5px] -translate-y-1/2 rounded-full bg-sage',
            collapsed ? '-left-3.5' : '-left-4',
          )}
        />
      )}
      <Icon size={19} aria-hidden className={cn('shrink-0', item.active && 'text-sage')} />
      {collapsed ? (
        <span className="sr-only">{item.label}</span>
      ) : (
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
      )}
      {item.opensNewWindow && (
        <>
          <span className="sr-only"> (새 창)</span>
          {!collapsed && <ExternalLink size={14} aria-hidden className="shrink-0 text-white/55" />}
        </>
      )}
    </Link>
  );
}
