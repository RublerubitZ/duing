'use client';

import { useRef } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';

import { useLogout, useMeQuery, useMyClubsQuery } from '@duing/hooks';

import { logoutBlockedMessageOf } from '@/app/_lib/authBoot';
import { showKakaoLogoutNotice } from '@/app/_lib/kakaoLogoutNotice';
import { clearOperatorLocalState } from '@/app/_lib/operatorLocalState';
import { toRoute } from '@/app/_lib/route';
import { useLogoutConfirm } from '@/app/_lib/useLogoutConfirm';
import { useSeededAuthStatus } from '@/app/_lib/useSeededAuthStatus';
import { useToast } from '@/app/_components/toast/ToastProvider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function UserMenu({
  initialAuthenticated = null,
}: {
  initialAuthenticated?: boolean | null;
} = {}) {
  const status = useSeededAuthStatus(initialAuthenticated);
  const meQuery = useMeQuery();
  // 이 메뉴는 전 화면 상단바에 있다 — 게스트에게까지 내 동아리 목록을 묻지 않도록 useMeQuery 와 같은 축으로 막는다.
  const myClubsQuery = useMyClubsQuery({ enabled: status === 'authenticated' });
  const logout = useLogout();
  const router = useGuardedRouter();
  const { addToast } = useToast();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { confirmBeforeLogout, logoutDialog } = useLogoutConfirm(meQuery.data?.id);

  if (status !== 'authenticated') return null;

  // 시드 직후에는 프로필이 아직 없다 — '회원' 폴백이 SSR·시드 구간을 그대로 받는다(기존 폴백 재사용).
  // 이름은 /users/me 응답(useMeQuery) 그대로다 — 시안(210:2824 login 변형)의 "두두잉님" 자리.
  const userName = meQuery.data?.name ?? '회원';
  const isAdmin = meQuery.data?.role === 'ADMIN';

  // 운영진 콘솔 진입점 — 관리 동아리가 하나면 그 동아리로 바로, 여러 개면 /manage 가 마지막에 본 동아리로 보낸다(없으면 첫 동아리).
  const managedClubs = (myClubsQuery.data ?? []).filter(
    (club) => (club.myRole === 'LEADER' || club.myRole === 'OFFICER') && club.status === 'ACTIVE',
  );
  const consoleItem =
    managedClubs.length === 1
      ? { label: `운영진 콘솔 · ${managedClubs[0]!.clubName}`, href: toRoute(`/manage?clubId=${managedClubs[0]!.clubId}`) }
      : managedClubs.length > 1
        ? { label: '운영진 콘솔', href: toRoute('/manage') }
        : null;

  const menuItems: { label: string; href: Route }[] = [
    { label: '마이페이지', href: toRoute('/me') },
    ...(consoleItem ? [consoleItem] : []),
    { label: '설정', href: toRoute('/me/settings') },
  ];

  const handleLogout = async () => {
    const confirmed = await confirmBeforeLogout();
    // 누른 메뉴 항목은 이미 사라져 확인 창이 포커스를 되돌릴 자리가 없다. 로그아웃이 실패하면 이 메뉴가 그대로 남는다.
    triggerRef.current?.focus({ preventScroll: true });
    if (!confirmed) return;
    try {
      await logout();
      clearOperatorLocalState();
      showKakaoLogoutNotice(addToast);
      router.refresh();
    } catch (logoutError) {
      // 다른 탭의 로그인 상태 바뀜으로 막혔으면 네트워크가 아니라 누를 때의 상태(로그아웃됨·못 함)를 보인다(오프라인·타임아웃은 아래 문구 그대로).
      const blockedMessage = logoutBlockedMessageOf(logoutError);
      // 막혔으면 닫을 때까지 남긴다 — 공용 기기에서 로그아웃됐는지·못 했는지가 5초 뒤 사라지지 않게.
      if (blockedMessage !== null) {
        addToast(blockedMessage, { variant: 'error', durationMs: 0 });
      } else {
        addToast(
          '로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도하고 이 기기를 떠나지 마세요.',
          { variant: 'error' },
        );
      }
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {/* 시안의 로그인 상태 트리거는 아바타 없는 흰 알약 "이름님" — PC 높이 34·좌우 20·SemiBold 16,
              모바일은 시안 24·66·13 에서 한 단계 키운 26·70·14(로그인/회원가입 알약과 같은 기하).
              테두리 없이 크림 헤더 위 흰 면으로만 분리된다. */}
          <button
            ref={triggerRef}
            type="button"
            className="tap-44 flex h-[26px] min-w-[70px] items-center justify-center rounded-full bg-paper px-3 text-[14px] font-semibold tracking-tightest text-ink-deep transition hover:bg-graysoft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink md:h-[34px] md:px-5 md:text-[16px]"
          >
            {userName}님
          </button>
        </DropdownMenuTrigger>
        {/* 폭 고정 → 하한만 고정. "운영진 콘솔 · {동아리명}" 은 길이가 제각각이라 240 까지 늘리고 그 너머는 말줄임. */}
        <DropdownMenuContent align="end" sideOffset={8} className="min-w-[160px] max-w-[240px] p-0">
          {menuItems.map((item) => (
            <DropdownMenuItem
              key={item.label}
              asChild
              className="rounded-none border-b border-line px-4 py-3 text-[13.5px] font-semibold text-ink-deep"
            >
              {/* asChild 라 아이템의 flex 가 이 Link 에 얹힌다 — truncate 는 flex 컨테이너가 아니라
                  안쪽 텍스트 상자에 걸어야 말줄임이 산다. */}
              <Link href={item.href} className="min-w-0">
                <span className="truncate">{item.label}</span>
              </Link>
            </DropdownMenuItem>
          ))}
          {isAdmin && (
            <DropdownMenuItem
              asChild
              className="rounded-none border-b border-line px-4 py-3 text-[13.5px] font-semibold text-ink-deep"
            >
              <Link href={toRoute('/admin')}>총동연 콘솔</Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={handleLogout}
            className="rounded-none px-4 py-3 text-[13.5px] font-bold text-danger"
          >
            로그아웃
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {logoutDialog}
    </>
  );
}
