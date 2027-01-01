'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Route } from 'next';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { runAfterOverlayTraversal } from '@/app/_lib/afterOverlayTraversal';
import {
  clearNavigationPending,
  hasPendingSelfTraversal,
  isNavigationPending,
  subscribeNavigationPending,
  useBackDismiss,
} from '@/app/_lib/backDismiss';
import { toLinkRoute } from '@/app/_lib/route';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';

type GuardOptions = {
  /**
   * 뒤로가기도 묻는다 — 더러운 동안 같은 주소의 히스토리 엔트리를 하나 물고(useBackDismiss) 뒤로가기를 그것으로 받아 확인 창을 연다.
   * 저장 흐름이 이동과 얽히지 않은 화면에서만 켠다(지금은 동아리 등록 신청서).
   */
  guardBack?: boolean;
  /** 임시저장이 있어 새로고침·이동은 묻지 않아도 되는 화면(새 모집 작성) — 임시저장까지 지우는 로그아웃만 묻는다. */
  logoutOnly?: boolean;
};

type SettleLogout = (confirmed: boolean) => void;
type PendingLeave = { kind: 'href'; href: Route } | { kind: 'back' };
// 뒤로가기로 연 확인 창의 결과 — stay·leave 는 창 엔트리 회수 뒤 할 일(아래 effect), away 는 히스토리로 이미 다른 주소에 닿아 묻지 않고 보낸 것,
// stranded 는 나가기로 했지만 돌아갈 곳이 없어 남은 것(탭의 첫 페이지) — 새로고침·링크는 다시 묻고 뒤로가기는 묻지 않는다.
// 거기서 뒤로가기는 탭·앱을 닫는 일뿐이라 다시 물으면 나가기를 골라도 같은 창만 되풀이된다.
// 새로고침이 남긴 같은 주소의 엔트리에 닿은 때도 여기로 온다 — 다음 뒤로가기는 묻지 않고 이전 화면으로 간다.
type BackOutcome = 'stay' | 'leave' | 'away' | 'stranded';

// 나가기로 한 뒤로가기가 이만큼 지나도 같은 주소면 돌아갈 곳이 없던 것으로 본다(stranded).
const BACK_LEAVE_GRACE_MS = 1000;

// 지금 더러운 가드들의 이탈 확인 열기 — 앵커 클릭처럼 먼저 등록된 가드가 묻는다(같은 클릭의 다음 가드는 defaultPrevented 로 건너뛴다).
// 창을 열면 true, 이미 나가기로 보낸 이동이 로딩 중이라 묻지 않으면 false.
const leaveRequesters = new Set<(href: Route) => boolean>();
// 지금 더러운 가드들의 로그아웃 확인 열기 — 답은 settle 로 돌려준다. 반환값과 묻는 순서는 위와 같다.
const logoutAskers = new Set<(settle: SettleLogout, hasDraft: boolean) => boolean>();
let skipsNextUnloadWarning = false;
// 건너뛰기로 한 이벤트 — 한 화면에 더러운 가드가 여럿이면 모두 이 이벤트를 건너뛴다.
let skippedUnloadEvent: BeforeUnloadEvent | null = null;

// 방금 닫은 오버레이(시트·확인 창)의 엔트리 회수(back)가 끝난 뒤에 부른다. 닫힘 커밋과 회수 back() 은 이 타이머보다 먼저 끝난다.
export function runAfterOverlayClose(run: () => void) {
  window.setTimeout(() => {
    runAfterOverlayTraversal(run, !hasPendingSelfTraversal());
  }, 0);
}

/**
 * 링크가 아닌 프로그램 이동(알림 시트 항목의 router.push 등) 전에 부른다. 더러운 가드가 있고 href 가 지금 주소와 다르면
 * 그 가드의 이탈 확인 창을 열고(나가기를 고르면 가드가 href 로 이동한다) true — 부른 곳은 이동하지 않는다. 아니면 false —
 * 나가기로 보낸 이동이 아직 로딩 중일 때도 false 라 부른 곳이 그대로 이동해 그 이동을 이어받는다(링크 클릭과 같다).
 */
export function requestGuardedNavigation(href: Route): boolean {
  const [requestLeave] = leaveRequesters;
  if (requestLeave === undefined) return false;
  if (href === window.location.pathname + window.location.search) return false;
  return requestLeave(href);
}

/**
 * 로그아웃을 서버에 요청하기 전에 부른다 — 저장하지 않은 입력이 있으면 확인 창을 열고 답을 돌려준다(없으면 바로 true).
 * 요청한 뒤에 물으면 취소해도 이미 로그아웃돼 저장할 수 없고, /me 는 세션이 사라지는 순간 폼이 내려가 묻지도 못한다.
 * 로그아웃이 지울 임시저장이 있으면 askDraft 를 넘긴다 — 화면에 쓰던 입력이 없을 때 대신 묻는다(useLogoutConfirm).
 */
export function confirmUnsavedBeforeLogout(askDraft?: (settle: SettleLogout) => void): Promise<boolean> {
  return new Promise((settle) => {
    const [askLogout] = logoutAskers;
    if (askLogout?.(settle, askDraft !== undefined)) return;
    if (askDraft === undefined) settle(true);
    else askDraft(settle);
  });
}

/** 로그아웃을 마치고 문서를 떠나기 직전에 부른다 — confirmUnsavedBeforeLogout 이 이미 물었으니 브라우저 경고를 한 번 건너뛴다. */
export function skipNextUnloadWarning(): void {
  skipsNextUnloadWarning = true;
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
 * 묻는 프로그램 이동, (4) confirmUnsavedBeforeLogout 으로 묻는 로그아웃. 뒤로가기는 guardBack 을 켠 화면에서만 막는다.
 * 소비처는 반환된 leaveDialog 를 트리 어딘가에 렌더한다.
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
  { guardBack = false, logoutOnly = false }: GuardOptions = {},
): { leaveDialog: ReactNode } {
  const router = useGuardedRouter();
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  const [pendingLogout, setPendingLogout] = useState<{ settle: SettleLogout } | null>(null);
  // 창과 함께 비우지 않는다 — 닫히는 동안 문구가 바뀐다.
  const [logoutLosesDraft, setLogoutLosesDraft] = useState(false);
  // 뒤로가기로 연 확인 창이 닫힌 뒤 할 일 — 창 엔트리 회수(back)가 끝난 다음에 한다(아래 effect).
  const [backOutcome, setBackOutcome] = useState<BackOutcome | null>(null);
  const guarding = isDirty && backOutcome !== 'leave' && backOutcome !== 'away';
  const guardsNavigation = guarding && !logoutOnly;
  // 뒤로가기를 받아 연 창이 있는 동안·닫힌 직후에는 가드 엔트리를 쌓지 않는다 — 창 엔트리 위에 쌓이면 다음 뒤로가기가 창 대신 가드를 집는다.
  const backGuardArmed = guardBack && guardsNavigation && pendingLeave?.kind !== 'back' && backOutcome === null;
  // 가드를 쌓은 주소와, 그동안 사용자가 머문 스크롤 자리(스크롤 이벤트로 따라간다 — 아래 effect).
  const armedHrefRef = useRef<string | null>(null);
  const lastScrollYRef = useRef(0);
  // 뒤로가기가 창을 연 순간의 스크롤 자리(머무르기 때 되돌린다)·포커스 자리(창이 닫히면 되돌린다).
  const backScrollYRef = useRef(0);
  const backFocusRef = useRef<{ target: Element | null } | null>(null);
  // 링크 이탈 확인에서 나가기로 보낸 이동이 로딩 중이다 — 그동안 누른 다른 링크·시트 항목은 막지 않는다(아래 onClick·requestLeave).
  // 이동 예약의 수명을 따른다: 오프라인이라 이동이 안 나갔으면 켜지 않고, 예약이 풀리면(커밋·popstate·failsafe) 끈다 — 이동이 버려지거나
  // 실패해 더러운 폼에 남아도 다시 묻는다. 예약 판정을 클릭 때 하면 안 된다 — OfflineNavigationGuard 가 같은 클릭에 예약을 먼저 세운다.
  const leavingRef = useRef(false);
  useEffect(
    () =>
      subscribeNavigationPending(() => {
        if (!isNavigationPending()) leavingRef.current = false;
      }),
    [],
  );

  useBackDismiss(backGuardArmed, () => {
    // 히스토리 메뉴·빠른 연타로 이미 다른 주소에 닿았으면 묻지 않고 보낸다 — 창을 열면 떠나는 이전 페이지 위에 창 엔트리가 쌓인다.
    if (window.location.pathname + window.location.search !== armedHrefRef.current) {
      setBackOutcome('away');
      return;
    }
    // 이 popstate 의 스크롤 복원(가드를 쌓던 첫 입력 때 자리)을 되돌린다. Chromium 은 popstate 전에 복원해 지금 scrollY 가 이미 옛 자리라,
    // 복원이 낸 scroll 이벤트가 오기 전(다음 프레임)에 따라 둔 값을 쓴다. 되돌리기는 복원 뒤 그리기 전(다음 프레임 rAF)에 한다.
    const keptScrollY = lastScrollYRef.current;
    backScrollYRef.current = keptScrollY;
    backFocusRef.current = { target: document.activeElement };
    runAfterOverlayTraversal(() => window.scrollTo(window.scrollX, keptScrollY), true);
    setPendingLeave({ kind: 'back' });
  });

  // 가드 엔트리를 화면 전환과 함께 거두면(제출 완료·현황으로 — 언마운트) 회수 popstate 의 스크롤 복원이 엔트리를 쌓던 때(첫 입력) 자리로
  // 되돌려 페이지가 올려 둔 맨 위를 덮는다(afterOverlayTraversal 주석). 이 커밋 뒤 자리를 적어 두었다가 회수가 다 끝나면 되돌린다.
  // 회수할 것이 없으면(뒤로가기가 이미 가져갔거나 다른 페이지로 이동) 아무것도 하지 않는다.
  useEffect(() => {
    if (!backGuardArmed) return;
    armedHrefRef.current = window.location.pathname + window.location.search;
    lastScrollYRef.current = window.scrollY;
    const trackScroll = () => {
      lastScrollYRef.current = window.scrollY;
    };
    window.addEventListener('scroll', trackScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', trackScroll);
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
    if (backOutcome !== 'stay' && backOutcome !== 'leave') return;
    let cancelled = false;
    let cancelWait = () => {};
    let stayedTimer = 0;
    // 창 닫힘 커밋의 회수 back() 은 이 effect 뒤 마이크로태스크에서 나간다 — 그다음에 기다릴지 정한다. 함께 내보내면 두 traversal 이 겹친다.
    queueMicrotask(() => {
      if (cancelled) return;
      cancelWait = runAfterOverlayTraversal(() => {
        // 나가기 — 가드가 받아 둔 원래 뒤로가기를 한 번 한다. 머무르기 — 창 엔트리 회수의 스크롤 복원을 되돌리고 가드 엔트리를 다시
        // 쌓는다(그 push 가 지금 자리를 페이지 엔트리에 적어 다음 뒤로가기의 복원도 이 자리가 된다).
        if (backOutcome === 'leave') {
          // 창 엔트리는 창을 연 커밋(다음 프레임의 자리 되돌리기 전)에 쌓여 페이지 엔트리에 옛 자리가 적혔을 수 있다 — 방금 회수
          // popstate 가 그리로 돌려 놓았으니 떠나는 traversal 이 끝날 때까지 폼 맨 위가 보이지 않게 머문 자리로 먼저 돌린다.
          window.scrollTo(window.scrollX, backScrollYRef.current);
          window.history.back();
          // 돌아갈 곳이 없으면 back() 은 아무 일도 하지 않는다 — 꺼 둔 새로고침·링크 확인을 되살린다. 주소가 이미 바뀌었으면(앱 안 이전 화면
          // 로딩 중) 두고 떠난다. 다른 사이트가 느리게 로딩 중이면 주소가 그대로라 되살아나지만 그 이동은 취소되지 않는다.
          stayedTimer = window.setTimeout(() => {
            if (window.location.pathname + window.location.search === armedHrefRef.current) setBackOutcome('stranded');
          }, BACK_LEAVE_GRACE_MS);
          return;
        }
        window.scrollTo(window.scrollX, backScrollYRef.current);
        setBackOutcome(null);
      }, !hasPendingSelfTraversal());
    });
    return () => {
      cancelled = true;
      cancelWait();
      window.clearTimeout(stayedTimer);
    };
  }, [backOutcome]);

  useEffect(() => {
    if (!guarding) return;
    const askLogout = (settle: SettleLogout, hasDraft: boolean) => {
      // 나가기로 보낸 이동이 로딩 중이면 이미 버리기로 한 입력이다.
      if (leavingRef.current) return false;
      // 상단 메뉴는 같은 클릭에서 닫힌다(히스토리 엔트리는 없다) — 닫힌 다음에 연다.
      runAfterOverlayClose(() => {
        setLogoutLosesDraft(hasDraft);
        setPendingLogout({ settle });
      });
      return true;
    };
    logoutAskers.add(askLogout);
    return () => {
      logoutAskers.delete(askLogout);
    };
  }, [guarding]);

  useEffect(() => {
    if (!guardsNavigation) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (skipsNextUnloadWarning) {
        skipsNextUnloadWarning = false;
        skippedUnloadEvent = event;
      }
      if (skippedUnloadEvent === event) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const onClick = (clickEvent: MouseEvent) => {
      if (clickEvent.defaultPrevented) return;
      // 나가기로 보낸 이동이 아직 로딩 중이다 — 막고 예약을 풀면 다시 연 창을 취소할 때 회수 back() 이 그 이동을 버린다(#1139 와 같은 삼킴).
      // 새 링크가 이동을 이어받게 그대로 통과시킨다.
      if (leavingRef.current) return;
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
      if (leavingRef.current) return false;
      // 부르는 곳(알림 시트 항목)은 같은 클릭에서 시트를 닫는다 — 시트 엔트리 회수(back)가 끝난 뒤에 연다. 먼저 열면 창 엔트리가
      // 시트 엔트리 위에 쌓여 시트 엔트리가 회수되지 못하고 죽은 엔트리로 남는다.
      runAfterOverlayClose(() => setPendingLeave({ kind: 'href', href }));
      return true;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    leaveRequesters.add(requestLeave);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      leaveRequesters.delete(requestLeave);
    };
  }, [guardsNavigation]);

  const settleLogout = (confirmed: boolean) => {
    const settle = pendingLogout?.settle;
    setPendingLogout(null);
    // 확인 창 엔트리의 회수 back() 이 로그아웃 뒤의 문서 이동을 되돌리지 않게 회수가 끝난 뒤 답한다.
    if (settle) runAfterOverlayClose(() => settle(confirmed));
  };

  const leaveDialog = (
    <>
      <ConfirmDialog
        open={pendingLeave !== null}
        title="저장하지 않은 변경이 있어요"
        description="지금 나가면 입력한 내용이 사라져요."
        confirmLabel="나가기"
        onCloseAutoFocus={(event) => {
          // 뒤로가기로 연 창은 되돌아갈 열기 버튼이 없고, 열기 직전 자리가 입력칸이면 공용 복귀가 건너뛰어 body 로 빠진다 —
          // 뒤로가기 때 포커스가 있던 자리로(사라졌으면 페이지 제목으로) 되돌린다. 링크·시트로 연 창은 공용 복귀(누른 링크)에 맡긴다.
          const backFocus = backFocusRef.current;
          if (backFocus === null) return;
          backFocusRef.current = null;
          event.preventDefault();
          if (backOutcome === 'leave') return;
          const target =
            backFocus.target instanceof HTMLElement && backFocus.target.isConnected && backFocus.target !== document.body
              ? backFocus.target
              : document.querySelector<HTMLElement>('h1[tabindex]');
          target?.focus({ preventScroll: true });
        }}
        onCancel={() => {
          if (pendingLeave?.kind === 'back') setBackOutcome('stay');
          setPendingLeave(null);
        }}
        onConfirm={() => {
          const leave = pendingLeave;
          setPendingLeave(null);
          if (leave?.kind === 'back') setBackOutcome('leave');
          else if (leave) {
            router.push(leave.href);
            // 오프라인이면 push 가 막혀(토스트만) 예약이 서지 않는다 — 그때는 계속 묻는다.
            leavingRef.current = isNavigationPending();
          }
        }}
      />
      <ConfirmDialog
        open={pendingLogout !== null}
        title="저장하지 않은 변경이 있어요"
        description={`지금 로그아웃하면 입력한 내용${logoutLosesDraft ? '과 임시저장한 모집 글' : ''}이 사라져요.`}
        confirmLabel="로그아웃"
        cancelLabel="계속 쓰기"
        onCancel={() => settleLogout(false)}
        onConfirm={() => settleLogout(true)}
      />
    </>
  );
  return { leaveDialog };
}
