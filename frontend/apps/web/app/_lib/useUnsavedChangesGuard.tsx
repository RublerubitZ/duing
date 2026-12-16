'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { Route } from 'next';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { runAfterOverlayTraversal } from '@/app/_lib/afterOverlayTraversal';
import { clearNavigationPending, hasPendingSelfTraversal, useBackDismiss } from '@/app/_lib/backDismiss';
import { toLinkRoute } from '@/app/_lib/route';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';

type GuardOptions = {
  /**
   * 뒤로가기도 묻는다 — 더러운 동안 같은 주소의 히스토리 엔트리를 하나 물고(useBackDismiss) 뒤로가기를 그것으로 받아 확인 창을 연다.
   * 저장 흐름이 이동과 얽히지 않은 화면에서만 켠다(지금은 동아리 등록 신청서).
   */
  guardBack?: boolean;
};

type PendingLeave = { kind: 'href'; href: Route } | { kind: 'back' };

// 지금 더러운 가드들의 이탈 확인 열기 — 앵커 클릭처럼 먼저 등록된 가드가 묻는다(같은 클릭의 다음 가드는 defaultPrevented 로 건너뛴다).
const leaveRequesters = new Set<(href: Route) => void>();

/**
 * 링크가 아닌 프로그램 이동(알림 시트 항목의 router.push 등) 전에 부른다. 더러운 가드가 있고 href 가 지금 주소와 다르면
 * 그 가드의 이탈 확인 창을 열고(나가기를 고르면 가드가 href 로 이동한다) true — 부른 곳은 이동하지 않는다. 아니면 false.
 */
export function requestGuardedNavigation(href: Route): boolean {
  const [requestLeave] = leaveRequesters;
  if (requestLeave === undefined) return false;
  if (href === window.location.pathname + window.location.search) return false;
  requestLeave(href);
  return true;
}

// 회수 back()·죽은 엔트리 건너뛰기가 이어지면 popstate 가 여러 번 온다 — 다 끝난 뒤(마지막 스크롤 복원 뒤) 자리를 되돌린다.
// roundsLeft 는 traversal 회계가 어긋났을 때 끝없이 기다리지 않게 하는 상한이다.
function restoreScrollAfterSelfTraversals(scrollY: number, roundsLeft: number) {
  runAfterOverlayTraversal(() => {
    if (hasPendingSelfTraversal() && roundsLeft > 0) restoreScrollAfterSelfTraversals(scrollY, roundsLeft - 1);
    else window.scrollTo(window.scrollX, scrollY);
  });
}

/**
 * 저장하지 않은 변경이 있을 때 이탈을 막는다 — (1) beforeunload 브라우저 경고, (2) 내부 앵커 클릭을
 * capture 단계에서 가로채 확인 다이얼로그 후 이동(OfflineNavigationGuard 와 같은 판별), (3) requestGuardedNavigation 으로
 * 묻는 프로그램 이동. 뒤로가기는 guardBack 을 켠 화면에서만 막는다. 소비처는 반환된 leaveDialog 를 트리 어딘가에 렌더한다.
 *
 * OfflineNavigationGuard 도 capture 리스너지만 온라인에서는 markNavigationPending() 만 하고 통과하므로
 * 충돌하지 않는다. 오프라인이면 그쪽이 먼저 preventDefault 하고, 같은 노드의 capture 리스너는 모두
 * 실행되므로 여기서는 defaultPrevented 검사로 건너뛴다.
 *
 * guardBack 의 한계(backDismiss 머리 주석의 WebKit 동작) — 가드 엔트리는 입력하는 순간에 쌓여 표시가 붙지 않지만, 뒤로가기로 연
 * 확인 창의 엔트리와 창을 뒤로가기로 닫은 뒤 다시 쌓는 가드 엔트리는 조작 없이 쌓인다. 마지막 조작이 10초보다 오래전이면 iOS 의
 * 다음 스와이프 백이 그 엔트리와 신청 화면을 건너뛰어 이전 페이지로 갈 수 있다(묻지 않고 떠난다 — 가드가 없을 때와 같은 결과).
 */
export function useUnsavedChangesGuard(
  isDirty: boolean,
  { guardBack = false }: GuardOptions = {},
): { leaveDialog: ReactNode } {
  const router = useGuardedRouter();
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  // 뒤로가기로 연 확인 창이 닫힌 뒤 할 일 — 창 엔트리 회수(back)가 끝난 다음에 한다(아래 effect).
  const [backOutcome, setBackOutcome] = useState<'stay' | 'leave' | null>(null);
  const guarding = isDirty && backOutcome !== 'leave';
  // 뒤로가기를 받아 연 창이 있는 동안·닫힌 직후에는 가드 엔트리를 쌓지 않는다 — 창 엔트리 위에 쌓이면 다음 뒤로가기가 창 대신 가드를 집는다.
  const backGuardArmed = guardBack && guarding && pendingLeave?.kind !== 'back' && backOutcome === null;
  useBackDismiss(backGuardArmed, () => setPendingLeave({ kind: 'back' }));

  // 가드 엔트리를 화면 전환과 함께 거두면(제출 완료·현황으로 — 언마운트) 회수 popstate 의 스크롤 복원이 엔트리를 쌓던 때(첫 입력) 자리로
  // 되돌려 페이지가 올려 둔 맨 위를 덮는다(afterOverlayTraversal 주석). 이 커밋 뒤 자리를 적어 두었다가 회수가 다 끝나면 되돌린다.
  // 회수할 것이 없으면(뒤로가기가 이미 가져갔거나 다른 페이지로 이동) 아무것도 하지 않는다.
  useEffect(() => {
    if (!backGuardArmed) return;
    return () => {
      // 커밋의 effect(페이지의 맨 위 올리기)가 끝난 뒤 자리를 읽고, 같은 커밋에서 닫힌 확인 창의 회수 back() 까지 나간 다음 판단한다.
      queueMicrotask(() => {
        const keptScrollY = window.scrollY;
        queueMicrotask(() => {
          if (hasPendingSelfTraversal()) restoreScrollAfterSelfTraversals(keptScrollY, 3);
        });
      });
    };
  }, [backGuardArmed]);

  useEffect(() => {
    if (backOutcome === null) return;
    let cancelled = false;
    let cancelWait = () => {};
    // 창 닫힘 커밋의 회수 back() 은 이 effect 뒤 마이크로태스크에서 나간다 — 그다음에 기다릴지 정한다. 함께 내보내면 두 traversal 이 겹친다.
    queueMicrotask(() => {
      if (cancelled) return;
      cancelWait = runAfterOverlayTraversal(() => {
        // 나가기 — 가드가 받아 둔 원래 뒤로가기를 한 번 한다. 머무르기 — 가드 엔트리를 다시 쌓는다.
        if (backOutcome === 'leave') window.history.back();
        else setBackOutcome(null);
      }, !hasPendingSelfTraversal());
    });
    return () => {
      cancelled = true;
      cancelWait();
    };
  }, [backOutcome]);

  useEffect(() => {
    if (!guarding) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (clickEvent: MouseEvent) => {
      if (clickEvent.defaultPrevented) return;
      // 수정자 키 클릭(새 탭 등)은 브라우저 기본 동작에 맡긴다.
      if (clickEvent.metaKey || clickEvent.ctrlKey || clickEvent.shiftKey || clickEvent.altKey) return;
      const target = clickEvent.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a');
      if (!anchor) return;
      // 내부 라우트('/x')만 대상 — 외부·프로토콜 상대('//')·해시·다운로드·새 탭은 통과(toLinkRoute 판별).
      const route = toLinkRoute(anchor.getAttribute('href'));
      if (!route) return;
      // 지금 보고 있는 화면과 같은 주소(활성 탭·현재 메뉴)면 이탈이 아니다 — 확인 없이 통과시킨다.
      if (route === window.location.pathname + window.location.search) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      clickEvent.preventDefault();
      clickEvent.stopPropagation();
      // 먼저 등록된 OfflineNavigationGuard 가 이 클릭에 이동 예약을 세웠다 — 막은 이동이라 풀어 둔다. 남기면(최대 8초) 확인 창을
      // 취소할 때 창 엔트리 회수가 건너뛰어져 죽은 엔트리가 가드 위에 남고, 다음 뒤로가기가 아무 일도 하지 않는다.
      clearNavigationPending();
      setPendingLeave({ kind: 'href', href: route });
    };
    const requestLeave = (href: Route) => {
      // 부르는 곳(알림 시트 항목)은 같은 클릭에서 시트를 닫는다 — 시트 엔트리 회수(back)가 끝난 뒤에 연다. 먼저 열면 창 엔트리가
      // 시트 엔트리 위에 쌓여 시트 엔트리가 회수되지 못하고 죽은 엔트리로 남는다. 그 커밋과 회수 back() 은 이 타이머보다 먼저 끝난다.
      window.setTimeout(() => {
        runAfterOverlayTraversal(() => setPendingLeave({ kind: 'href', href }), !hasPendingSelfTraversal());
      }, 0);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    leaveRequesters.add(requestLeave);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      leaveRequesters.delete(requestLeave);
    };
  }, [guarding]);

  const leaveDialog = (
    <ConfirmDialog
      open={pendingLeave !== null}
      title="저장하지 않은 변경이 있어요"
      description="지금 나가면 입력한 내용이 사라져요."
      confirmLabel="나가기"
      onCancel={() => {
        if (pendingLeave?.kind === 'back') setBackOutcome('stay');
        setPendingLeave(null);
      }}
      onConfirm={() => {
        const leave = pendingLeave;
        setPendingLeave(null);
        if (leave?.kind === 'back') setBackOutcome('leave');
        else if (leave) router.push(leave.href);
      }}
    />
  );
  return { leaveDialog };
}
