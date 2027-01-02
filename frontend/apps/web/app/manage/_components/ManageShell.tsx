'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleHelp, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { ManagedClub } from '@duing/types';
import { useLogout, useManagedClubsQuery, useMeQuery } from '@duing/hooks';
import { NotificationBell } from '@/app/_components/NotificationBell';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { logoutBlockedMessageOf, sessionChangeNotice } from '@/app/_lib/authBoot';
import { skipNextOverlayReclaim } from '@/app/_lib/backDismiss';
import { cn } from '@/app/_lib/cn';
import { deferKakaoLogoutNotice } from '@/app/_lib/kakaoLogoutNotice';
import { clearOperatorLocalState } from '@/app/_lib/operatorLocalState';
import { useLogoutConfirm } from '@/app/_lib/useLogoutConfirm';
import { skipNextUnloadWarning } from '@/app/_lib/useUnsavedChangesGuard';
import { BrandMark } from '@/components/duing/BrandMark';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { LAST_CLUB_STORAGE_KEY } from '../_lib/lastClubStorage';
import { ClubSwitcher } from './ClubSwitcher';
import { ManageGuard } from './ManageGuard';
import { ManageMobileHeader } from './ManageMobileHeader';
import { ManageNav } from './ManageNav';

type ManageShellProps = {
  currentClubId: number | null;
  children: ReactNode;
};

/** 사이드바 폭 — 디자인 변경 시 여기 한 곳만 수정한다. */
const SIDEBAR_WIDTH = { expanded: 280, collapsed: 84 } as const;
const COLLAPSED_STORAGE_KEY = 'duing:manage:sidebar-collapsed';
/** 다크 그린 그라데이션 표면 — 데스크탑 aside 와 모바일 Sheet 드로어가 공유한다. */
const SIDEBAR_SURFACE_CLASS = 'bg-gradient-to-b from-console to-console-deep';

// 사이드바 내용(로고·클럽 전환·내비·푸터) — 데스크탑 aside 와 모바일 Sheet 드로어가 공유한다.
// 알림·접기 토글은 데스크탑 전용(onToggleCollapse 미전달 시 숨김 — 모바일은 헤더가 알림을 맡는다), 드로어는 항상 펼침 구성.
function ManageSidebarContent({
  managedClubs,
  currentClubId,
  collapsed,
  onToggleCollapse,
  onNavigate,
}: {
  managedClubs: ManagedClub[] | undefined;
  currentClubId: number | null;
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: (navigated: boolean) => void;
}) {
  return (
    <>
      {/* 상단 행 — 로고(홈 링크)와 알림·접기 토글. 아래 클럽 전환 블록과 클릭 영역을 분리한다. */}
      <div
        className={cn(
          'flex shrink-0 items-center pb-1.5 pt-4',
          collapsed ? 'flex-col gap-2.5 px-0' : 'justify-between px-4',
        )}
      >
        <Link
          href="/"
          aria-label="두잉 홈으로"
          title="두잉 홈으로"
          className="rounded-sm px-1 outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <BrandMark size={collapsed ? 19 : 21} light />
        </Link>
        {onToggleCollapse && (
          // 알림(40px)이 접기 버튼(32px)보다 커서, 펼친 줄은 음수 여백으로 높이를 접기 버튼에 맞춘다.
          <div className={cn('flex items-center', collapsed ? 'flex-col gap-2' : '-my-1 gap-1')}>
            <NotificationBell onDark />
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
              aria-pressed={collapsed}
              title={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
              className={cn(
                'grid h-8 w-8 shrink-0 place-items-center rounded-[10px] border border-white/15 bg-white/5 text-white/80',
                'outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sage',
                'motion-safe:transition-colors',
              )}
            >
              {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          </div>
        )}
      </div>

      {/* 클럽 전환 헤더 — 접힘 시 숨김(목업 기준) */}
      {!collapsed && managedClubs && managedClubs.length > 0 && (
        <div className="shrink-0 px-4 pb-2 pt-1.5">
          <ClubSwitcher managedClubs={managedClubs} currentClubId={currentClubId} onNavigate={onNavigate} />
        </div>
      )}

      {currentClubId !== null ? (
        <ManageNav currentClubId={currentClubId} collapsed={collapsed} />
      ) : (
        <div aria-hidden className="flex-1" />
      )}

      <ManageSidebarFooter collapsed={collapsed} />
    </>
  );
}

/** 푸터 — 내 이름 + 로그아웃. 역할은 헤더 배지가 담당하므로 여기서는 표시하지 않는다. */
function ManageSidebarFooter({ collapsed }: { collapsed: boolean }) {
  const { data: me } = useMeQuery();
  const logout = useLogout();
  const { addToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const { confirmBeforeLogout, logoutDialog } = useLogoutConfirm(me?.id);

  const handleLogout = async () => {
    if (!(await confirmBeforeLogout())) return;
    setLoggingOut(true);
    try {
      await logout();
      clearOperatorLocalState();
      deferKakaoLogoutNotice();
      // 문서 하드 이동 — 라우터 캐시에 남은 인증 트리(/me·/manage, staleTimes.dynamic 180초)를 버리고
      // 메모리 상태를 통째로 비운다(공용 단말). router.replace 는 캐시를 남겨 로그아웃 직후 MY 탭이
      // 미들웨어 대신 옛 셸을 재생했다(#1225 의 반대 방향).
      // 하드 이동은 응답이 커밋될 때까지 문서가 살아 있다 — 그 사이 확인 모달·드로어가 닫히며 내보내는 회수
      // back() 이 진행 중인 이동을 취소할 수 있으므로(#855 실측 경합), 다음 닫힘 1회의 회수를 건너뛴다.
      skipNextOverlayReclaim();
      skipNextUnloadWarning();
      window.location.replace('/');
    } catch (logoutError) {
      // 다른 탭의 로그인 상태 바뀜으로 막혔으면 네트워크가 아니라 누를 때의 상태(로그아웃됨·못 함)를 보인다(오프라인·타임아웃은 아래 문구 그대로).
      const blockedMessage = logoutBlockedMessageOf(logoutError);
      // 막혔으면 닫을 때까지 남긴다 — 공용 기기에서 로그아웃됐는지·못 했는지가 5초 뒤 사라지지 않게.
      if (blockedMessage !== null) {
        addToast(blockedMessage, { variant: 'error', durationMs: 0 });
      } else {
        addToast('로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도해 주세요.', {
          variant: 'error',
        });
      }
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div
      className={cn(
        'mt-1 flex shrink-0 items-center gap-2.5 py-3',
        // 접힘 폭(84px)에는 아이콘 두 개(도움말·로그아웃)가 가로로 안 들어간다 — 세로로 쌓는다.
        collapsed ? 'flex-col justify-center px-3' : 'px-4',
      )}
    >
      {!collapsed &&
        (me ? (
          <>
            <span
              aria-hidden
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-[13px] font-extrabold text-white"
            >
              {me.name.charAt(0)}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold text-white">{me.name}</span>
          </>
        ) : (
          // me 로딩/실패 — 이름 없이 로그아웃만 남긴다 (fail-soft)
          <span aria-hidden className="flex-1" />
        ))}
      {/* 도움말(FAQ) — 접힘/펼침 모두 같은 아이콘 링크라 분기하지 않는다.
          새 창으로 연다 — 콘솔에서 작업하다 도움말을 보면 되돌아올 길이 없어(콘솔 밖 페이지) 이탈이 된다. */}
      <Link
        href="/faq"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="도움말 (새 창)"
        title="도움말"
        className={cn(
          'grid h-8 w-8 shrink-0 place-items-center rounded-[10px] text-white/55 outline-none',
          'hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sage motion-safe:transition-colors',
        )}
      >
        <CircleHelp size={17} />
      </Link>
      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        aria-label="로그아웃"
        title="로그아웃"
        className={cn(
          'grid h-8 w-8 shrink-0 place-items-center rounded-[10px] text-white/55 outline-none',
          'hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sage',
          'disabled:opacity-60 motion-safe:transition-colors',
        )}
      >
        <LogOut size={17} />
      </button>
      {logoutDialog}
    </div>
  );
}

export function ManageShell({ currentClubId, children }: ManageShellProps) {
  const { data: managedClubs, isLoading, fetchStatus, isFetchedAfterMount, isPlaceholderData, refetch } =
    useManagedClubsQuery();
  // 데이터 없이 다시 받으면 TanStack 은 조회 중(pending)으로 돌아간다 — 이 화면에서 실패한 뒤의 조회는 첫 로딩이 아니라 다시 시도로 본다(다른 화면과 같은 식).
  // isFetching 이 아니라 fetchStatus 로 본다 — 자동 재시도를 기다리다 탭이 가려지면 조회가 멈추고(paused) isFetching 은 거짓이 된다.
  const isRetrying = fetchStatus !== 'idle' && isFetchedAfterMount && (managedClubs === undefined || isPlaceholderData);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  // 서버 렌더와 첫 페인트는 항상 펼친 상태로 맞추고 저장값은 마운트 후 반영한다
  // (localStorage 를 초기값으로 읽으면 하이드레이션 불일치가 난다).
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1');
    } catch {
      // 저장소를 못 쓰는 환경 — 접힘 기억만 포기하고 기본(펼침)으로 둔다.
    }
  }, []);

  useEffect(() => {
    if (currentClubId === null) return;
    try {
      window.localStorage.setItem(LAST_CLUB_STORAGE_KEY, String(currentClubId));
    } catch {
      // 저장 실패는 이번 세션의 콘솔 동작을 막지 않는다 — 다음 /manage 진입이 첫 동아리로 갈 뿐이다.
    }
  }, [currentClubId]);

  // 떠난 문서는 자료가 그려진 채 보관됐다가 뒤로가기로 되살아난다(bfcache) — 그사이 로그아웃했으면 AuthSessionBootstrap 이
  // 새로고침하지만 끝날 때까지 이전 사용자의 자료가 보인다. 보관되기 전에 가리고, 로그인 상태가 그대로일 때만 되돌린다.
  useEffect(() => {
    const hideBeforeFreeze = (event: PageTransitionEvent) => {
      if (event.persisted) document.body.style.visibility = 'hidden';
    };
    // visible 만 본다 — 보관되기 직전에도 visibilitychange(hidden)가 와서, 그때 되돌리면 가린 뜻이 없다.
    const revealIfSameSession = () => {
      if (document.visibilityState === 'visible' && sessionChangeNotice() === null) document.body.style.visibility = '';
    };
    window.addEventListener('pagehide', hideBeforeFreeze);
    window.addEventListener('pageshow', revealIfSameSession);
    // pageshow 없이 살아난 문서가 빈 화면으로 남지 않게 다시 보일 때도 되돌린다.
    document.addEventListener('visibilitychange', revealIfSameSession);
    return () => {
      window.removeEventListener('pagehide', hideBeforeFreeze);
      window.removeEventListener('pageshow', revealIfSameSession);
      document.removeEventListener('visibilitychange', revealIfSameSession);
    };
  }, []);

  // 드로어 안 링크 클릭은 아래 래퍼 onClick 이 닫지만, 미저장 이탈 가드가 capture 단계에서 클릭을
  // 멈추면 그 onClick 이 실행되지 않는다 — 확인 후 router.push 로 이동해도 드로어가 열린 채 새 화면을
  // 덮는다. 경로가 바뀌면 무조건 닫아 잔존을 막는다.
  // 회수 back() 은 따로 건너뛰지 않는다 — 이 시점의 히스토리는 이미 이동이 덮었거나(마커 불일치),
  // 아직 커밋 전이면 이동 예약(navigationPending)이 살아 있어 backDismiss 가 양쪽 다 회수하지 않는다.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const applyCollapsed = (next: boolean) => {
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // 저장 실패가 이번 세션의 접힘 동작을 막지는 않는다.
    }
  };

  const currentClub = managedClubs?.find((club) => club.clubId === currentClubId);

  return (
    <ManageGuard
      managedClubs={managedClubs}
      currentClubId={currentClubId}
      isLoading={isLoading}
      isRetrying={isRetrying}
      onRetry={() => void refetch()}
    >
      <div className="duing flex min-h-dvh bg-cream">
        {/* 데스크탑 플로팅 카드 사이드바 (모바일은 드로어로 대체) */}
        <aside
          aria-label="운영진 콘솔 사이드바"
          style={{ width: collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.expanded }}
          className={cn(
            'sticky top-0 hidden h-[calc(100dvh-1.5rem)] shrink-0 flex-col self-start overflow-hidden md:flex',
            'm-3 rounded-xl shadow-4',
            SIDEBAR_SURFACE_CLASS,
          )}
        >
          <ManageSidebarContent
            managedClubs={managedClubs}
            currentClubId={currentClubId}
            collapsed={collapsed}
            onToggleCollapse={() => applyCollapsed(!collapsed)}
          />
        </aside>

        {/* overflow-y-auto 금지 — min-h-dvh 윈도우 스크롤 레이아웃에서 스크롤 없는 컨테이너가
            sticky 기준만 가로채 하위 sticky(미리보기·모바일 헤더)를 죽인다 */}
        <main className="min-w-0 flex-1 bg-cream">
          {currentClub && <ManageMobileHeader club={currentClub} onOpenMenu={() => setDrawerOpen(true)} />}

          {/* 모바일에서만 각 화면의 위 여백을 헤더에 맞춰 줄인다. 인쇄에는 걸지 않는다(영수증). */}
          <div className="max-md:[@media_screen]:[&>:first-child]:pt-5">{children}</div>
        </main>
      </div>

      {/* 모바일 메뉴 드로어 — 데스크탑 펼침 상태와 동일한 정보 구조. 내비 링크 클릭(앵커)은 아래 div 로 감지해
          닫고, 클럽 전환은 포털 드롭다운이라 anchor 감지가 안 닿아 onNavigate 콜백으로 닫는다. */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          hideClose
          aria-describedby={undefined}
          className={cn('flex w-[82%] max-w-[300px] flex-col gap-0 border-white/10 p-0', SIDEBAR_SURFACE_CLASS)}
        >
          <SheetTitle className="sr-only">운영진 콘솔 메뉴</SheetTitle>
          <div
            className="contents"
            onClick={(event) => {
              // 아이콘(svg)을 정확히 눌러도 닫히도록 Element 로 본다 — SVGElement 는 HTMLElement 가 아니다.
              const anchor = event.target instanceof Element ? event.target.closest('a') : null;
              if (anchor) {
                // 링크 이동과 겹치는 닫힘 — 뒤로가기 흡수 엔트리 회수를 건너뛰어 이동이 삼켜지지 않게 한다.
                // 수정자 키 클릭·target=_blank(도움말·공지·일정)은 이 탭에 이동이 없으므로 평소처럼 회수한다.
                const opensNewTab =
                  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
                  (anchor.target !== '' && anchor.target !== '_self');
                if (!opensNewTab) skipNextOverlayReclaim();
                setDrawerOpen(false);
              }
            }}
          >
            <ManageSidebarContent
              managedClubs={managedClubs}
              currentClubId={currentClubId}
              collapsed={false}
              onNavigate={(navigated) => {
                // 클럽 전환(router.push)과 겹치는 닫힘만 회수를 건너뛴다 — 현재 동아리를 다시 고른
                // 닫힘은 이동이 없으므로 평소처럼 엔트리를 회수해야 히스토리가 깨끗하다.
                if (navigated) skipNextOverlayReclaim();
                setDrawerOpen(false);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </ManageGuard>
  );
}
