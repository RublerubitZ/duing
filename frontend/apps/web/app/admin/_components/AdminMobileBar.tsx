'use client';

import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAdminPendingCountsQuery, useSubmissionBatchDetailQuery } from '@duing/hooks';
import { ConsoleMobileHeader, type ConsoleMobileHeaderProps } from '@/app/_components/ConsoleMobileHeader';
import { skipNextOverlayReclaim } from '@/app/_lib/backDismiss';
import { consoleTabLabel, resolveConsoleRoute } from '@/app/_lib/consoleRoutes';
import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { toRoute } from '@/app/_lib/route';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { ADMIN_ROUTES, CLUBS_PATH, FEE_DETAIL_PATH, SUBMISSION_BATCH_PATH } from '../_lib/adminRoutes';
import { ADMIN_SECTIONS } from '../_lib/adminSections';
import { buildPeriodQuery, readPeriodValue } from '../fees/_lib/feePeriod';
import { submissionListRoute } from '../facility-bookings/submission/_lib/submissionBatches';
import { AdminHeaderSummary, hasHeaderSummary } from './AdminHeaderSummary';
import { AdminNavContent, badgeOf } from './AdminNavContent';
import { AdminSidebarActions } from './AdminSidebar';

/**
 * 모바일(md 미만) 어드민 헤더와 섹션 내비 — 헤더의 햄버거로 좌측 Sheet 드로어를 연다.
 * 데스크탑은 AdminSidebar(aside)가 담당한다. 화면 이름과 뒤로는 경로 표, 이동 탭은 같은 묶음의 메뉴에서 온다.
 *
 * 드로어는 SheetPortal 로 .duing 스코프 밖(body)에 렌더되므로, 데스크탑 사이드바와
 * 폰트·헤딩 처리를 맞추기 위해 SheetContent 에 `duing` 클래스를 다시 부여하고
 * 배경만 bg-white(utilities)로 .duing 의 bg-cream 을 덮는다.
 */
export function AdminMobileBar() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // 드로어 안 링크 클릭은 아래 래퍼 onClick 이 닫지만, 미저장 이탈 가드가 capture 단계에서 클릭을
  // 멈추면 그 onClick 이 실행되지 않는다 — 확인 후 router.push 로 이동해도 드로어가 열린 채 새 화면을
  // 덮는다. 경로가 바뀌면 무조건 닫아 잔존을 막는다.
  // 회수 back() 은 따로 건너뛰지 않는다 — 이 시점의 히스토리는 이미 이동이 덮었거나(마커 불일치),
  // 아직 커밋 전이면 이동 예약(navigationPending)이 살아 있어 backDismiss 가 양쪽 다 회수하지 않는다.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const { data: pendingCounts } = useAdminPendingCountsQuery();
  const route = resolveConsoleRoute(ADMIN_ROUTES, pathname);
  const currentSection = ADMIN_SECTIONS.find((section) => section.href === route?.path);
  const group = currentSection?.group;
  const pendingLabel = route && PENDING_SUMMARY_LABEL[route.path];
  const header: ConsoleMobileHeaderProps = {
    tone: 'admin',
    // 로고 파일에서 첫 글자(두) 자리만 보이게 자른다.
    logo: (
      <span className="grid h-full w-full place-items-center bg-sage-mist">
        <span className="h-[15px] w-[14px] bg-[url('/duing-logo.svg')] bg-[length:auto_15px] bg-left bg-no-repeat" />
      </span>
    ),
    owner: '총동연 관리자',
    title: route?.title,
    ...(pendingLabel && {
      summary: pendingSummary(
        pendingLabel,
        currentSection?.pendingCountKey && pendingCounts?.[currentSection.pendingCountKey],
      ),
    }),
    // 요약만 따로 마운트해 이 화면에서만 건수를 받는다 — 헤더째 갈아 끼우면 이동 탭의 초점과 가로 위치가 풀린다.
    ...(route && hasHeaderSummary(route.path) && { summary: <AdminHeaderSummary path={route.path} /> }),
    action: route ? HEADER_ACTION[route.path] : undefined,
    backHref: route?.back && toRoute(route.back),
    expanded: route?.expanded,
    tabs: ADMIN_SECTIONS.filter((section) => section.group === group).map((section) => ({
      href: toRoute(section.href),
      label: consoleTabLabel(section.title),
      active: section.href === route?.path,
      count: badgeOf(section, pendingCounts),
    })),
    tabsLabel: group,
    menuLabel: '관리 메뉴 열기',
    onOpenMenu: () => setDrawerOpen(true),
  };
  const submissionBatchId =
    route?.path === SUBMISSION_BATCH_PATH ? parsePositiveIdParam(pathname.split('/')[4] ?? '') : null;

  return (
    <>
      {submissionBatchId !== null ? (
        <SubmissionBatchMobileHeader {...header} batchId={submissionBatchId} />
      ) : route?.path === FEE_DETAIL_PATH ? (
        <FeeDetailMobileHeader {...header} />
      ) : (
        <ConsoleMobileHeader {...header} />
      )}

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          hideClose
          aria-describedby={undefined}
          className="duing w-[82%] max-w-[300px] border-line bg-paper-warm px-3 py-6"
        >
          <SheetTitle className="sr-only">관리 메뉴</SheetTitle>
          {/* 내비 링크(앵커) 클릭 시 드로어를 닫는다. */}
          <div
            onClick={(event) => {
              // 아이콘(svg)을 정확히 눌러도 닫히도록 Element 로 본다 — SVGElement 는 HTMLElement 가 아니다.
              if (event.target instanceof Element && event.target.closest('a')) {
                // 링크 이동과 겹치는 닫힘 — 뒤로가기 흡수 엔트리 회수를 건너뛰어 이동이 삼켜지지 않게 한다.
                // 수정자 키 클릭(새 탭)은 이 탭에 이동이 없으므로 평소처럼 회수한다.
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  skipNextOverlayReclaim();
                }
                setDrawerOpen(false);
              }
            }}
          >
            {/* 드로어는 폭이 충분하므로 접힘을 적용하지 않는다(데스크탑 사이드바 전용 상태). */}
            <AdminNavContent />
            {/* 콘솔을 벗어나는 길(내 페이지·홈으로·로그아웃) — 데스크탑 사이드바 아래와 같은 묶음. */}
            <div className="-mx-3 mt-3 border-t border-line">
              <AdminSidebarActions />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** 큰 제목 옆의 새로 만들기 버튼. */
const HEADER_ACTION: Record<string, ConsoleMobileHeaderProps['action']> = {
  [CLUBS_PATH]: { href: toRoute('/admin/clubs/new'), label: '새 동아리' },
  '/admin/notices': { href: toRoute('/admin/notices/new'), label: '새 공지' },
  '/admin/faqs': { href: toRoute('/admin/faqs/new'), label: '새 FAQ' },
  '/admin/global-events': { href: toRoute('/admin/global-events/new'), label: '새 이벤트' },
  '/admin/promotions': { href: toRoute('/admin/promotions/new'), label: '배너 등록' },
};

/** 큰 제목 아래에 남은 일의 건수를 적는 화면 — 건수는 메뉴 배지와 같은 값이다. */
const PENDING_SUMMARY_LABEL: Record<string, string | undefined> = {
  [CLUBS_PATH]: '승인 대기',
  // 이 건수에는 충돌도 들어 있어 '승인 대기'라고 적지 않는다.
  '/admin/facility-bookings': '처리 대기',
  // 제출 뒤 7일이 지난 미처리만 센 값이다 — 목록 카드의 '미처리'(제출 직후부터)와 다르므로 기준을 적는다.
  '/admin/recruitments': '7일 지난 미처리 모집',
  '/admin/inquiries': '답변할 문의',
  '/admin/reports': '처리 대기',
  '/admin/promotion-requests': '처리 대기',
  '/admin/leader-succession': '처리 대기',
};

/** 아직 모르면(받는 중·실패·옛 백엔드) 빈 줄로 자리만 지킨다. */
const pendingSummary = (label: string, count: number | undefined): string => {
  if (count === undefined) return '';
  return count > 0 ? `${label} ${count}건` : `${label} 없음`;
};

/** 제출 목록 상세의 뒤로는 제출 상태에 따라 갈린다 — 이 화면에서만 마운트해 다른 화면에 요청이 늘지 않게 한다. */
function SubmissionBatchMobileHeader({ batchId, ...header }: ConsoleMobileHeaderProps & { batchId: number }) {
  const { data: detail } = useSubmissionBatchDetailQuery(batchId);
  return <ConsoleMobileHeader {...header} backHref={submissionListRoute(detail?.batch)} />;
}

/** 회비 감사 상세의 뒤로는 고른 기간을 물고 간다 — 지난 학기로 여러 동아리를 차례로 볼 때 이번 학기로 풀리지 않게 한다. */
function FeeDetailMobileHeader(header: ConsoleMobileHeaderProps) {
  const period = readPeriodValue(useSearchParams());
  return <ConsoleMobileHeader {...header} backHref={toRoute(`/admin/fees${buildPeriodQuery(period)}`)} />;
}
