'use client';

import { useEffect, useRef } from 'react';
import { skipNextOverlayReclaim } from '@/app/_lib/backDismiss';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { requestGuardedNavigation } from '@/app/_lib/useUnsavedChangesGuard';
import Link from 'next/link';
import {
  useNotificationListQuery,
  useNotificationSourceAwareReadMutation,
  useNotificationReadAllMutation,
} from '@duing/hooks';
import type { Notification } from '@duing/types';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { Spinner } from '@/components/loading/Spinner';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { X } from '@/components/duing/Icon';
import { toLinkRoute } from '../_lib/route';
import { NotificationItem } from './NotificationItem';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unreadCount: number;
};

/**
 * 데스크탑(lg 이상) 전용 우측 알림 패널.
 * 현재 페이지를 유지한 채 최근 알림을 확인하고, 상세 관리는 /notifications 로 넘긴다.
 * 무한 스크롤·읽음 처리는 /notifications 페이지와 동일한 쿼리/뮤테이션을 재사용한다.
 * ESC·바깥 클릭 닫기·포커스 트랩은 Sheet(Radix Dialog)가 제공한다.
 */
export function NotificationSheet({ open, onOpenChange, unreadCount }: Props) {
  const router = useGuardedRouter();
  const listQuery = useNotificationListQuery(false, open);
  const readMutation = useNotificationSourceAwareReadMutation();
  const readAllMutation = useNotificationReadAllMutation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = listQuery;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!open || !sentinel || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { root },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const notifications = listQuery.data?.pages.flatMap((page) => page.content) ?? [];

  const handleItemClick = (notification: Notification) => {
    readMutation.mutate({ source: notification.source, id: notification.id, type: notification.type });
    const destination = toLinkRoute(notification.linkUrl);
    // 적던 내용이 있는 화면이면 이탈 확인이 대신 묻는다 — 시트는 평소처럼 닫히고(엔트리 회수), 창은 그 뒤에 열려 나가기를 고르면 그쪽이 이동한다.
    const navigates = destination !== null && !requestGuardedNavigation(destination);
    // 시트 닫기와 겹치는 이동 — 뒤로가기 흡수 엔트리 회수가 router.push 를 되돌려 삼키지 않게 한다.
    if (navigates) skipNextOverlayReclaim();
    onOpenChange(false);
    if (navigates) router.push(destination);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        hideClose
        aria-describedby={undefined}
        className="duing inset-y-[8vh] right-8 flex h-auto max-h-[88vh] w-[420px] max-w-[90vw] flex-col overflow-hidden rounded-[32px] border border-line bg-cream p-0 shadow-4"
      >
        {/* 상단 — 제목·안읽음 개수·모두 읽음·닫기 */}
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <SheetTitle>알림</SheetTitle>
            {unreadCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-paper">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => readAllMutation.mutate()}
              disabled={readAllMutation.isPending}
              className="rounded-md px-2 py-1 text-xs font-medium text-charcoal-3 hover:text-ink disabled:opacity-50"
            >
              모두 읽음
            </button>
            <SheetClose
              aria-label="알림 닫기"
              className="rounded-md p-1.5 text-charcoal-3 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              <X size={18} />
            </SheetClose>
          </div>
        </div>

        {/* 본문 — 무한 스크롤 리스트 */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {listQuery.isLoading ? (
            <ListRowsSkeleton
              rows={5}
              rowClassName="h-[72px] rounded-xl"
              label="알림 목록 불러오는 중"
              className="px-3 py-2"
            />
          ) : notifications.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-charcoal-3">새 알림이 없어요</p>
          ) : (
            <ul className="space-y-1 px-2 py-1.5">
              {notifications.map((notification) => (
                <li key={`${notification.source}:${notification.id}`}>
                  <NotificationItem notification={notification} onClick={handleItemClick} />
                </li>
              ))}
            </ul>
          )}
          <div ref={sentinelRef} className="h-8" />
          {isFetchingNextPage && (
            <div role="status" aria-label="다음 알림 불러오는 중" className="flex justify-center py-4">
              <Spinner size={18} className="text-charcoal-3" />
            </div>
          )}
        </div>

        {/* 하단 — 전체 알림 페이지로 */}
        <div className="shrink-0 border-t border-line px-5 py-3">
          <Link
            href="/notifications"
            onClick={(event) => {
              // 이동과 겹치는 닫힘 — 회수 back() 이 이동을 되돌리지 않게 건너뛴다.
              // 수정자 키 클릭(새 탭)은 이 탭에 이동이 없으므로 평소처럼 회수한다.
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                skipNextOverlayReclaim();
              }
              onOpenChange(false);
            }}
            className="block rounded-lg py-2 text-center text-sm font-medium text-ink hover:bg-graysoft"
          >
            전체 알림 보기
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
