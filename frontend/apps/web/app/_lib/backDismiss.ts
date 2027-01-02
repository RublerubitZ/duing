'use client';

import { useEffect, useRef, useState } from 'react';

import { awaitSwipedScreen, fillCommittedScreen, recordLeftScreenSize } from './swipeBackSnapshot';

// 오버레이(바텀시트·모달·드로어)가 열려 있는 동안 히스토리 엔트리를 1개 물고 있다가, 뒤로가기를
// 그 엔트리로 흡수해 페이지 이동 대신 최상단 오버레이만 닫는다.
//
// URL 은 바꾸지 않는다 — pushState 에 url 인자를 넘기지 않기 때문이며, 우리 엔트리는 아래 페이지
// 엔트리와 같은 URL 이 된다. 그래서 판정이 어긋나 back 이 한 번 더 일어나도 화면 이동은 발생하지
// 않는다(최악이 "아무 일도 안 일어남").
//
// 버전 의존 주의 — Next 15.5.18 의 app-router.js 를 읽고 확인했고 16.4.3 에서 다시 확인했다(2026-10-31). Next 는
// history.pushState/replaceState 를 패치하지만 state 에 __NA 가 있으면 조기 반환해 원본 API 를
// 그대로 부른다. 그래서 기존 history.state 를 펼쳐 __NA·내부 트리를 우리가 직접 들고 간다
// (Next 가 내부 필드를 복사해 준다는 동작에 기대지 않기 위해서다). state 를 통째로 갈아치우면
// __NA 가 유실돼 그 엔트리로 되돌아올 때 Next 가 location.reload() 를 부른다.
// Next 업그레이드 시 이 전제를 재확인할 것.
//
// 앞으로 가기 방향(#857) — 오버레이를 닫으며 이동하면 [A][죽은 마커(URL=A)][B] 가 남는다. 뒤로가기는 죽은
// 마커를 back 으로 건너 A 에 닿는데, A 에서 앞으로 가기로 그 마커에 착지하면 방향을 모르는 back 스킵이 다시
// A 로 되돌려 B 에 재진입할 수 없었다. 그래서 back 으로 건너뛴 죽은 엔트리를 "내 위쪽" 으로 기억하고, 그
// 엔트리에 A 와 같은 페이지에서 올라왔으면 forward 로 건너뛴다(마커 URL 이 A 라 B 에서 내려오면 다른 페이지다).
// B 가 A 와 같은 URL 이면 판정이 어긋날 수 있지만 forward 스킵 때 기억을 지우므로 최악이 "뒤로가기 2회" 다.
// 기억 없이(점프로) 연속 죽은 엔트리 n개 아래로 내려왔으면 B 까지 forward n+1회다 — 첫 착지는 back 스킵되며 기억되고,
// 중간 엔트리는 wentForward 로 앉는다.
//
// 사용자 조작 전 기록 미루기 — iOS 에서 페이지가 뜨자마자 저절로 열린 시트(학기별 정보 확인 팝업)는 화면을 만진
// 뒤에도 스와이프 백이 시트를 닫지 않고 시트와 그 페이지를 건너뛰어 이전 페이지로 갔다. WebKit(main 소스 기준)은
// 제스처 처리 중도 아니고 마지막 활성화가 10초 안도 아닐 때 pushState 로 쌓인 항목에 표시를 달고, 그 항목에서의
// 스와이프 백·뒤로 버튼은 그것과 그 아래 페이지까지 건너뛴다(그 페이지가 탭의 첫 항목이면 최근 WebKit 은 그 페이지로
// 갈 수 있다 — iOS 26.5 시뮬레이터에서 그랬고, 옛 WebKit 은 뒤로 갈 곳이 없을 수 있다). 그래서 조작 전에 열린
// 오버레이는 기록을 미뤘다가 첫 활성화 이벤트를 처리하는 도중에 쌓는다 — 위의 "열려 있는 동안 엔트리 1개" 는 조작
// 전에는 0개가 되고, 스택은 늘 전부 쌓였거나 전부 미뤄져 있다. 대가로 조작 전 뒤로가기는 오버레이가 아니라 페이지
// 뒤로가기가 된다(탭의 첫 항목이면 iOS Safari 에서는 뒤로 버튼이 꺼졌고, 다른 환경에서는 탭이나 앱 내 브라우저를
// 떠나는 것으로 이어질 수 있다 — 팝업은 다시 들어오면 또 뜬다). 남는 구멍은 hasUserActivation 의 ponytail 주석 참조.
//
// 설계·엣지 케이스 근거: docs/superpowers/specs/2026-08-03-overlay-back-close-design.md

type OverlayEntry = { id: number; close: () => void; pushed: boolean };

// 문서 1회 토큰 — 새로고침 이전 문서가 남긴 엔트리와 ID 가 겹치는 것을 막는다.
const DOCUMENT_TOKEN = Math.random().toString(36).slice(2, 10);
// 죽은 엔트리 자동 스킵의 무한 루프 방어 상한. 정상 경로에서 연속으로 쌓이는 죽은 엔트리는 한두 개
// 수준이라 도달하지 않는 값이다 — 도달했다면 이미 상태가 어긋난 것이므로 브라우저 기본 동작에 맡긴다.
const MAX_SKIPS = 10;

const stack: OverlayEntry[] = [];
let nextOverlayId = 1;
// 우리가 유발한 traversal 잔여 수 — 사용자 조작 popstate 와 구분해 스킵 예산을 회계한다.
let selfTraversals = 0;
let skipBudget = MAX_SKIPS;
let installed = false;
// 지금 앉아 있는 엔트리의 오버레이 ID(우리 것이 아니면 null) — 앞으로 가기 판별에 쓴다.
// ID 는 문서 안에서 단조 증가라 "착지 ID > 직전 ID" 면 위로 올라간 것, 즉 forward 다.
let currentMarkerId: number | null = null;
// 그 엔트리의 URL. 시트 안에서 router.replace 가 쿼리를 갱신하면 여기도 따라간다.
let currentHref: string | null = null;
// back 자동 스킵으로 건너뛴 죽은 엔트리("토큰:ID") — "지금 내 위쪽에 있다". 앞으로 가기 방향 판별에 쓴다(#857).
// 토큰까지 키로 잡는다 — 이전 문서가 남긴 마커는 ID 가 1 부터 다시 시작해 ID 만으로는 겹친다.
// pushState 로 잘려 나간 멤버는 다시 착지할 수 없고 ID 는 문서 내 단조 증가라 재사용되지 않아, 비우지 않아도 무해하다.
// 멤버는 대개 그 위에 엔트리가 있지만, 아래에서 forward 로 착지해 back 스킵된 죽은 엔트리도 멤버가 되므로 최상단일 수 있다.
// ponytail: 커밋 전 창(skip 닫힘 뒤 Next 커밋 전)에서 forward 연타 시 forward() 가 no-op 이 되어 selfTraversals 1 이
// 새고 다음 사용자 traversal 이 예산 회복만 건너뛴다. 감지 수단이 없어(history.length 불신) 허용한다.
const deadEntriesAbove = new Set<string>();
let nativeReplaceState: History['replaceState'] | null = null;
// 지금 처리 중인 popstate 가 "URL 은 그대로고 오버레이만 닫는" 이동인지. 뒤로가기 마커가 오버레이 전용 이동을 거르는 데 쓴다.
let overlayOnlyTraversal = false;
// 닫힘과 동시에 앞으로 내비게이션(Link 클릭·router.push)이 일어나는 닫힘이면, 최상단 엔트리 회수 back()
// 을 1회 건너뛴다. 내비게이션은 우리 엔트리 위에 새 엔트리를 쌓는데, 그 커밋이 Next 트랜지션이라
// 지연되어 회수 back() 이 먼저 나가면 아직 커밋 안 된 이동을 되돌려 삼킨다(모바일 콘솔·알림 시트에서
// 메뉴가 안 눌리던 원인). 건너뛴 엔트리는 죽은 엔트리로 남아 이후 뒤로가기에서 자동 스킵된다.
let suppressNextReclaim = false;

// 진행 중 내비게이션 "예약"(#1139). 진입점(useGuardedRouter push/replace · OfflineNavigationGuard 의 내부 앵커
// 캡처)이 세우고, Next 이동 커밋(pushState/replaceState 의 __NA, 우리 마커 없음)·popstate·failsafe 가 지운다.
// 예약 중 닫히는 오버레이는 회수 back() 을 건너뛴다(죽은 엔트리는 자동 스킵) — 커밋 전 창을 소비처 배선 없이
// 닫는다. skipNextOverlayReclaim 과 다르다: 스킵은 "다음 닫힘 1회" 를 무조건 소진하는 명시 계약이고,
// 예약은 "커밋될 때까지" 다. 둘 중 하나만 걸려도 회수를 생략하므로 충돌하지 않는다.
let navigationPending = false;
let pendingFailsafeTimer: ReturnType<typeof setTimeout> | null = null;
const pendingListeners = new Set<() => void>();
// ponytail: RSC 이동엔 상한이 없어 8초는 휴리스틱이다. 초과하면 오늘 동작(회수 back)으로 돌아갈 뿐 악화는 없다.
// 느린 회선 실측에서 8초를 넘는 커밋이 보이면 상향한다.
const NAVIGATION_PENDING_FAILSAFE_MS = 8_000;
let nativePushState: History['pushState'] | null = null;

/**
 * 지금 처리 중인 popstate 가 오버레이만 닫는(=페이지가 바뀌지 않는) 이동인지 알려준다.
 *
 * <p>뒤로가기 마커(backNavigationViewTransition)가 읽는다 — 오버레이만 닫는 이동은 페이지가 그대로라 마커를
 * 세우지 않는다(세우면 내릴 커밋이 없어, 바로 이어지는 앞으로 이동이 뒤로 가기로 읽힌다).
 */
export function isOverlayOnlyTraversal(): boolean {
  return overlayOnlyTraversal;
}

/**
 * 우리가 건 history 이동(닫힘 회수 back·죽은 엔트리 건너뛰기)의 popstate 가 아직 오지 않았는지 알려준다.
 *
 * <p>오버레이 닫힘 뒤 그 popstate(스크롤 복원)를 기다렸다 할 일이 있는 소비처가 읽는다 — false 면 이미 지나갔거나 회수할
 * 엔트리가 없던 닫힘이라 기다릴 popstate 가 없다.
 */
export function hasPendingSelfTraversal(): boolean {
  return selfTraversals > 0;
}

/**
 * 오버레이를 "닫으면서 곧바로 앞으로 이동"하는 소비처(모바일 콘솔 메뉴 링크·알림 항목 탭 등)가
 * 닫기 직전에 호출한다. 다음 최상단 오버레이 닫힘 1회는 회수 back() 을 건너뛰어, 진행 중인
 * 내비게이션을 back() 이 되돌려 삼키는 것을 막는다. 건너뛴 엔트리는 자동 스킵되므로 히스토리도 안전하다.
 *
 * <p>열린 오버레이가 없으면 아무것도 하지 않는다 — 데스크탑 사이드바처럼 오버레이 밖 경로와 코드를
 * 공유하는 소비처가 무조건 호출해도, 소비될 닫힘이 없는 플래그가 잔존해 나중의 무관한 닫힘을
 * 오염시키지 않게 하기 위해서다.
 *
 * <p>오프라인이면 아무것도 하지 않는다 — 소비처의 이동은 전부 useGuardedRouter/OfflineNavigationGuard
 * 가 거부하므로 실제 이동이 없고, skip 을 걸면 사용자가 앉을 죽은 엔트리만 남긴다(뒤로가기 1회 낭비).
 */
export function skipNextOverlayReclaim(): void {
  if (stack.length === 0) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  suppressNextReclaim = true;
}

function notifyPendingListeners(): void {
  pendingListeners.forEach((listener) => listener());
}

/**
 * 내비게이션을 시작하는 진입점이 호출한다. 예약 중에는 오버레이 코드 닫힘이 회수 back() 을 건너뛴다.
 * 오프라인이면 아무것도 하지 않는다 — 이동 자체가 guarded router/앵커 가드에서 거부된다.
 * 다시 호출하면 failsafe 만 연장한다(예약 상태·통지는 그대로).
 */
export function markNavigationPending(): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (pendingFailsafeTimer !== null) clearTimeout(pendingFailsafeTimer);
  pendingFailsafeTimer = setTimeout(clearNavigationPending, NAVIGATION_PENDING_FAILSAFE_MS);
  if (navigationPending) return;
  navigationPending = true;
  notifyPendingListeners();
}

/** Next 이동 커밋·popstate·failsafe 가 호출한다. 테스트는 afterEach 드레인으로 쓴다. */
export function clearNavigationPending(): void {
  if (pendingFailsafeTimer !== null) {
    clearTimeout(pendingFailsafeTimer);
    pendingFailsafeTimer = null;
  }
  if (!navigationPending) return;
  navigationPending = false;
  notifyPendingListeners();
}

export function isNavigationPending(): boolean {
  return navigationPending;
}

/** useSyncExternalStore 용 구독. 예약이 세워지거나 풀릴 때 통지한다. */
export function subscribeNavigationPending(listener: () => void): () => void {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}

// Next HistoryUpdater 의 이동 커밋인가 — 항상 __NA:true 를 싣고 preserveCustomHistoryState=false 라 우리 마커가 없다.
// 우리 오버레이 열기 pushState 는 withMarker 가 기존 state 의 __NA 를 그대로 복사하므로 마커 유무로 구분한다.
// 뒤로·앞으로 이동의 복원 커밋만 기존 state 를 보존한다 — 마커가 있는 기록에 도착한 복원은 커밋으로 읽지 않는다.
// 앱의 raw history.replaceState(쿼리 동기화 등)도 Next 패치를 거쳐 __NA 를 달고 오므로 커밋으로 읽힌다 —
// 그 경우 예약이 일찍 풀려 그 닫힘에 한해 오늘 동작(회수 back)으로 돌아갈 뿐 악화는 없다.
function isNextNavigationCommit(state: unknown): boolean {
  if (typeof state !== 'object' || state === null) return false;
  return '__NA' in state && !('__overlayToken' in state);
}

function readMarker(state: unknown): { token: string | null; id: number | null } {
  if (typeof state !== 'object' || state === null) return { token: null, id: null };
  const rawToken = '__overlayToken' in state ? state.__overlayToken : null;
  const rawId = '__overlayId' in state ? state.__overlayId : null;
  return {
    token: typeof rawToken === 'string' ? rawToken : null,
    id: typeof rawId === 'number' ? rawId : null,
  };
}

// 떠나온 URL 과 지금 URL 이 같은 페이지인지(쿼리 변화는 같은 페이지로 본다 — 시트 안 필터 동기화).
function isSamePageAs(previousHref: string | null): boolean {
  if (previousHref === null) return true;
  const previous = new URL(previousHref, window.location.href);
  return (
    previous.pathname === window.location.pathname && previous.hash === window.location.hash
  );
}

// 기존 history.state 를 보존한 채 오버레이 마커만 얹는다(__NA·Next 내부 트리 유실 방지).
function withMarker(marker: { __overlayToken?: string; __overlayId?: number }): object {
  const current: unknown = window.history.state;
  const base = typeof current === 'object' && current !== null ? current : {};
  return { ...base, ...marker };
}

// 문서가 사용자 조작(지속 활성화)을 받았는가. WebKit(main 소스 기준)은 제스처 처리 중도 아니고 마지막 활성화가 10초
// 넘게 지난 pushState 항목에 "조작 없이 JS 가 만든 항목" 표시를 달고, 그 항목에서의 스와이프 백·뒤로 버튼은 그것과
// 그 아래 페이지까지 건너뛴다(iOS 시뮬레이터 실측: 저절로 뜬 시트에서 스와이프 백이 시트를 닫지 않고 이전 페이지로
// 갔다). 그래서 조작 전에 열린 오버레이는 기록을 미뤘다가 첫 활성화 이벤트를 처리하는 도중에 쌓는다. 판정할 수 없는
// 환경(API 없음 — jsdom·오래된 브라우저)은 지금처럼 바로 쌓는다.
// ponytail: 지속 활성화라 마지막 조작 뒤 10초가 지나 제스처 밖에서 쌓으면(느린 조회 뒤 뜬 오버레이·전송 중 닫기 거부 뒤 재등록) 여전히
// 표시가 붙을 수 있다. 일시 활성화(isActive)로 좁히려면 쌓은·미룬 엔트리가 섞이는 상태를 다시 설계해야 해 후속으로 둔다.
function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined' || !('userActivation' in navigator)) return true;
  return navigator.userActivation.hasBeenActive;
}

// 활성화를 주는 입력(HTML: 마우스는 누를 때, 터치는 뗄 때, 키보드는 Esc 외)과 그 뒤의 click — 받는 즉시 미룬 기록을 쌓는다.
const ACTIVATION_EVENT_TYPES = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'touchend',
  'keydown',
  'click',
] as const;
let listeningForActivation = false;

function pushEntry(entry: OverlayEntry) {
  window.history.pushState(
    withMarker({ __overlayToken: DOCUMENT_TOKEN, __overlayId: entry.id }),
    '',
  );
  entry.pushed = true;
  currentMarkerId = entry.id;
  currentHref = window.location.href;
}

// 미룬 엔트리를 스택 순서대로 쌓는다 — 스택은 늘 "전부 쌓였거나 전부 미뤄짐" 이라 기록 순서가 스택 순서와 같다.
function pushDeferredEntries() {
  if (!hasUserActivation()) return; // Esc 처럼 활성화를 주지 않는 입력 — 그때 쌓으면 미룬 보람이 없다.
  stopListeningForActivation();
  for (const entry of stack) {
    if (!entry.pushed) pushEntry(entry);
  }
}

function startListeningForActivation() {
  if (listeningForActivation) return;
  listeningForActivation = true;
  for (const type of ACTIVATION_EVENT_TYPES) {
    window.addEventListener(type, pushDeferredEntries, { capture: true, passive: true });
  }
}

function stopListeningForActivation() {
  if (!listeningForActivation) return;
  listeningForActivation = false;
  for (const type of ACTIVATION_EVENT_TYPES) {
    window.removeEventListener(type, pushDeferredEntries, { capture: true });
  }
}

function handlePopState(event: PopStateEvent) {
  // 사용자 traversal·우리 회수 back() 모두 진행 중 이동 예약을 무효화한다(#1139).
  clearNavigationPending();
  // 판정은 동기로 끝낸다 — 마이크로태스크 안에서 history.state 를 다시 읽으면 뒤로가기 연타 시
  // 이미 다음 popstate 의 값이라 엉뚱한 대상을 집는다.
  const { token, id } = readMarker(window.history.state);
  const leftHref = currentHref;

  const isSelfTraversal = selfTraversals > 0;
  if (isSelfTraversal) selfTraversals -= 1;
  else skipBudget = MAX_SKIPS; // 사용자 조작이면 예산 회복

  // 우리가 이어서 건 두 번째 이동에서는 하지 않는다 — 떠난 화면의 크기가 돌아갈 화면의 기록을 덮고, 첫 이동의 판정이 지워진다.
  if (!isSelfTraversal) {
    if (leftHref !== null) recordLeftScreenSize(leftHref);
    awaitSwipedScreen(event);
  }

  const landedIndex =
    token === DOCUMENT_TOKEN && id !== null ? stack.findIndex((entry) => entry.id === id) : -1;
  const landedOnLiveEntry = landedIndex !== -1;
  // 마커는 있는데 주인이 없다 = 코드로 닫힌 중간 오버레이의 잔해거나 이전 문서의 엔트리.
  const landedOnDeadEntry = id !== null && !landedOnLiveEntry;
  // 우리 마커가 있는 동안(currentMarkerId) 다른 문서가 남긴 엔트리는 늘 그 아래다 — 우리 마커를 쌓을 때 위쪽이 잘렸고 그 문서는
  // 더 쌓지 못한다. 그래서 그쪽 착지는 뒤로 내려온 것이다(#1708). 오버레이 ID 는 문서마다 1부터 세므로 ID 로는 가릴 수 없다.
  const otherDocumentBelowUs = token !== DOCUMENT_TOKEN && currentMarkerId !== null;
  // 앞으로 가기로 죽은 엔트리에 올라온 경우까지 건너뛰면 그 위 엔트리에 영원히 도달할 수 없다.
  const wentForward =
    !otherDocumentBelowUs && id !== null && currentMarkerId !== null && id > currentMarkerId;

  // 위쪽으로 기억한 죽은 엔트리에 같은 페이지(=그 아래 A)에서 올라왔으면 앞으로 가기다. 집합만 보면 히스토리
  // 메뉴로 여러 칸 건너 B 로 간 뒤 뒤로가기로 착지한 경우를 앞으로로 오판해 뒤로가기가 바운스한다.
  const landedEntryKey = `${token}:${id}`;
  const arrivedFromBelow =
    !otherDocumentBelowUs && deadEntriesAbove.has(landedEntryKey) && isSamePageAs(leftHref);
  const canSkipForward = landedOnDeadEntry && arrivedFromBelow && skipBudget > 0;
  const canSkipBack = landedOnDeadEntry && !canSkipForward && !wentForward && skipBudget > 0;
  const canSkip = canSkipForward || canSkipBack;
  // 라이브 오버레이 위의 기억되지 않은 죽은 마커에 forward 로 올라와 앉는 착지 — 닫지도 건너뛰지도 않는다.
  const satOnForwardDeadEntry = landedOnDeadEntry && wentForward;

  // 먼저 스택에서 제거한다 — 재진입 popstate 가 같은 오버레이를 두 번 집지 못하게 하는 장치는
  // 게이트 플래그가 아니라 이 순서다(게이트를 두면 아래 자동 스킵 연쇄가 끊긴다).
  //
  // 주인 없는 엔트리에 착지했으면 아무것도 닫지 않는다 — 그 엔트리 **아래**에 있던 오버레이는
  // 여전히 열려 있어야 하고, 어느 것이 그런지는 한 칸 더 내려간 다음 위치에서만 알 수 있다.
  // 마커 없는 페이지 엔트리(id 없음) 착지는 오버레이 영역을 벗어난 것이라 전부 닫는다.
  // forward 로 올라온 착지면 라이브 엔트리는 전부 그 아래에 있으므로 하나도 닫지 않는다.
  // (스킵 예산이 바닥나 더 내려갈 수 없을 때만 안전망으로 전부 닫는다.)
  const dismissed = landedOnLiveEntry
    ? stack.splice(landedIndex + 1)
    : canSkip || satOnForwardDeadEntry
      ? []
      : stack.splice(0);
  if (!stack.some((entry) => !entry.pushed)) stopListeningForActivation();

  // 이 popstate 가 우리 몫이고 페이지(pathname·hash)가 그대로면 "오버레이 전용 이동" 신호를 켠다 — 뒤이어 실행될
  // 뒤로가기 마커 리스너가 읽고 마커를 세우지 않는다. 리스너 등록 순서상 이 핸들러가 먼저 실행되므로 플래그가
  // 제때 보인다. 같은 태스크가 끝나면 해제한다.
  // forward 로 죽은 마커에 앉는 착지도 아래 페이지와 URL 이 같으므로 포함한다.
  // 아래 leftHref 복원도 함께 켜지는데, back 방향 착지와 대칭이라 의도된 동작이다.
  // 쌓지 않은 엔트리만 닫힌 popstate 는 실제 페이지 이동이라 오버레이 전용 이동이 아니다.
  const overlayTraversal =
    dismissed.some((entry) => entry.pushed) || isSelfTraversal || canSkip || satOnForwardDeadEntry;
  const stayedOnSamePage = isSamePageAs(leftHref);
  overlayOnlyTraversal = overlayTraversal && stayedOnSamePage;
  if (overlayOnlyTraversal) {
    window.setTimeout(() => {
      overlayOnlyTraversal = false;
    }, 0);
  }

  if (dismissed.length > 0) {
    queueMicrotask(() => {
      // 최상단부터 닫는다(LIFO).
      for (const entry of [...dismissed].reverse()) entry.close();
    });
  }

  if (canSkipBack) {
    skipBudget -= 1;
    deadEntriesAbove.add(landedEntryKey);
    queueMicrotask(() => {
      selfTraversals += 1;
      window.history.back();
    });
  }

  if (canSkipForward) {
    skipBudget -= 1;
    // 지워 두어야 B 가 A 와 같은 URL 일 때 오판된 forward 스킵이 한 번으로 끝난다(다음 착지는 back 스킵).
    deadEntriesAbove.delete(landedEntryKey);
    // 최상단 멤버면 no-op 이라 popstate 가 없다 — 상한은 deadEntriesAbove 선언부 주석 참조.
    queueMicrotask(() => {
      selfTraversals += 1;
      window.history.forward();
    });
  }

  currentMarkerId = token === DOCUMENT_TOKEN ? id : null;
  currentHref = window.location.href;

  // 우리 엔트리를 떠났는데 그 사이 URL 이 바뀌어 있었다면(시트 안에서 router.replace 로 필터·쿼리를
  // 갱신한 경우) 그 URL 을 착지한 엔트리에 다시 얹는다. 그러지 않으면 "시트만 닫았을 뿐인데 필터가
  // 초기화되는" 되감기가 생긴다. 소비처가 replace 를 쓴 것은 "뒤로가기 단계로 만들지 말라"는 뜻이다.
  // 같은 페이지 안(쿼리만 다름)일 때만 되돌린다 — 여러 칸을 건너뛰어 실제로 다른 페이지로 간
  // 이동에서 복원하면, 착지한 페이지의 엔트리 URL 을 시트가 있던 페이지 주소로 덮어쓴다.
  if (
    overlayTraversal &&
    stayedOnSamePage &&
    leftHref !== null &&
    leftHref !== window.location.href
  ) {
    queueMicrotask(() => {
      // __NA 를 넣지 않는다 — Next 패치가 내부 필드를 복사하면서 라우터의 canonicalUrl 까지
      // 새 URL 로 동기화하게 두어야 useSearchParams 와 주소창이 어긋나지 않는다.
      window.history.replaceState({}, '', leftHref);
      currentHref = window.location.href;
    });
  }
}

/**
 * popstate 리스너 설치 + 이전 문서가 남긴 마커 제거. providers 에서 문서 로드 시점에 1회 호출한다.
 *
 * <p>오버레이를 열 때(lazy) 설치하면, 새 문서로 진입해 오버레이를 한 번도 열지 않은 사용자는
 * 이전 문서가 남긴 엔트리를 만나도 스킵하지 못한다(뒤로가기 1회 소모). 로드 시점 설치가 그 틈을 막는다.
 * SSR 안전 — window 가 없으면 아무것도 하지 않는다.
 */
export function installBackDismiss() {
  if (installed) return;
  if (typeof window === 'undefined') return;
  installed = true;

  // 이전 문서가 남긴 마커가 현재 엔트리에 붙어 있으면 마커 두 개만 지운다. 자동 히스토리 이동은
  // 하지 않는다 — 판정이 틀렸을 때 "매 페이지 로드마다 히스토리를 한 칸 먹는" 훨씬 나쁜 실패 모드가 된다.
  // ponytail: 시트를 연 채 새로고침하면 그 잔존 엔트리 위에서 문서가 시작해 뒤로가기 1회가 먹힌다
  // (같은 URL 이라 화면 변화는 없음). 해소하려면 로드 시 자동 back 이 필요해 의도적으로 남긴다.
  const { token } = readMarker(window.history.state);
  if (token !== null && token !== DOCUMENT_TOKEN) {
    window.history.replaceState(
      withMarker({ __overlayToken: undefined, __overlayId: undefined }),
      '',
    );
  }

  currentMarkerId = null;
  currentHref = window.location.href;

  // 이동 커밋 관측(#1139) — Next 의 history 패치는 이 래퍼를 original 로 잡는다(providers 모듈 평가가 먼저).
  nativePushState = window.history.pushState.bind(window.history);
  window.history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    const isNavigationCommit = isNextNavigationCommit(data);
    if (isNavigationCommit) recordLeftScreenSize(window.location.href);
    nativePushState?.(data, unused, url);
    if (isNavigationCommit) {
      clearNavigationPending();
      // Next 이동 커밋 직후는 마커 없는 새 페이지 엔트리다 — 떠날 때 비교할 기준 주소도 옮긴다. 옮기지 않으면 오버레이 안에서
      // 이동한 뒤(죽은 엔트리 잔존) 첫 뒤로가기 hop 이 "같은 페이지 착지"로 보여 오버레이 전용으로 오분류되고, 그러면
      // 뒤로 가기 마커를 세우지 않아 돌아온 화면에 등장 연출이 재생된다.
      currentHref = window.location.href;
    }
  };

  // Next 의 HistoryUpdater 는 navigate/refresh/서버액션/server-patch 경로에서 커스텀 history state 를
  // 보존하지 않는다(preserveCustomHistoryState=false → state 를 {__NA, tree} 로 통째 교체).
  // 오버레이가 열린 채 router.replace 나 refresh 가 한 번이라도 일어나면 우리 마커가 증발하고,
  // 그러면 엔트리를 회수할 수도 죽은 엔트리로 인식할 수도 없어 죽은 뒤로가기가 계속 쌓인다.
  // 우리 엔트리 위에서 일어나는 replace 에 한해 마커를 다시 얹는다.
  nativeReplaceState = window.history.replaceState.bind(window.history);
  window.history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    // 같은 URL 재이동은 Next 가 replaceState 로 커밋한다 — 여기서도 예약을 푼다.
    if (isNextNavigationCommit(data)) {
      clearNavigationPending();
      fillCommittedScreen();
    }
    const topEntry = stack.at(-1);
    const { token, id } = readMarker(window.history.state);
    if (topEntry !== undefined && token === DOCUMENT_TOKEN && id === topEntry.id) {
      const base = typeof data === 'object' && data !== null ? data : {};
      nativeReplaceState?.(
        { ...base, __overlayToken: DOCUMENT_TOKEN, __overlayId: topEntry.id },
        unused,
        url,
      );
      currentHref = window.location.href;
      return;
    }
    nativeReplaceState?.(data, unused, url);
  };

  // 리스너는 문서 수명 동안 1개만 유지한다. 스택이 빌 때마다 해제하면 코드 닫기가 예약한 back() 의
  // popstate 를 놓쳐 자기 유발 traversal 회계가 어긋난다. installed 플래그로 중복 등록은 없다.
  window.addEventListener('popstate', handlePopState);
}

/**
 * 오버레이가 열려 있는 동안 뒤로가기(안드로이드 버튼·제스처, iOS 엣지 스와이프, 브라우저 뒤로가기)를
 * 흡수해 페이지 이동 대신 이 오버레이만 닫는다.
 *
 * <p>사용자 조작 전에 열린 오버레이는 첫 조작 때 기록을 쌓으므로, 그 전의 뒤로가기는 페이지 뒤로가기다(머리 주석 참조).
 *
 * @param open 오버레이 표시 여부. 마운트 자체가 열림인 컴포넌트는 `true` 를 넘긴다.
 * @param onClose 뒤로가기로 닫을 때 호출할 콜백. 없으면(닫을 수 없는 다이얼로그) 아무것도 하지 않는다.
 */
export function useBackDismiss(open: boolean, onClose?: (() => void) | null): void {
  const onCloseRef = useRef(onClose);
  // 인라인 화살표 함수를 넘겨도 effect 가 재등록되지 않도록 콜백은 ref 로만 읽는다.
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // popstate 가 엔트리를 소비한 뒤 소비처가 닫기를 거부하면(전송 중 가드 등) 다시 push 하기 위한 트리거.
  const [consumedGeneration, setConsumedGeneration] = useState(0);
  // onClose 가 열린 뒤에 뒤늦게 붙는 소비처를 위해 존재 여부를 의존성에 넣는다 — ref 만 보면
  // 그런 소비처에서 엔트리가 영영 등록되지 않아 뒤로가기가 페이지를 이탈시킨다.
  const canDismiss = Boolean(onClose);

  useEffect(() => {
    if (!open || !canDismiss) return;
    // providers 에서 이미 설치됐지만, 단위 테스트처럼 providers 없이 훅만 쓰는 경로를 위한 폴백이다.
    installBackDismiss();

    const entry: OverlayEntry = {
      id: nextOverlayId,
      close: () => {
        setConsumedGeneration((current) => current + 1);
        onCloseRef.current?.();
      },
      pushed: false,
    };
    nextOverlayId += 1;
    stack.push(entry);
    // 조작 뒤면 미룬 것부터 스택 순서대로 다 쌓고(이 엔트리가 마지막), 조작 전이면 첫 조작 때 쌓는다.
    if (hasUserActivation()) pushDeferredEntries();
    else startListeningForActivation();

    return () => {
      // skip 플래그는 닫힘이 popstate 에 선점당한 경우(index === -1)에도 반드시 소진한다 — 여기서
      // 살아남으면 시간이 한참 지난 무관한 닫힘의 회수를 억제하는 원격 오염이 된다.
      const reclaimSuppressed = suppressNextReclaim;
      suppressNextReclaim = false;
      const index = stack.indexOf(entry);
      if (index === -1) return; // popstate 가 이미 소비했다 — 히스토리도 이미 정리됐다.
      const wasTop = index === stack.length - 1;
      stack.splice(index, 1);
      if (!stack.some((other) => !other.pushed)) stopListeningForActivation();
      // 쌓지 않은 엔트리 — 회수할 기록이 없다.
      if (!entry.pushed) return;
      // 이 닫힘이 내비게이션과 겹친다고 소비처가 표시했거나(skip) 진입점이 이동을 예약해 뒀으면(navigationPending),
      // 회수 back() 을 건너뛰고 죽은 엔트리로 남긴다(내비게이션이 우리 엔트리 위에 쌓는 새 엔트리를 back() 이
      // 되돌려 이동을 삼키는 것을 막는다). 중간 오버레이는 히스토리를 건드리지 않는다 — 그 엔트리는 죽은
      // 엔트리로 남아 나중에 자동 스킵된다. 이것이 back() 호출을 줄이면서 "죽은 뒤로가기 1회"를 없애는 핵심이다.
      if (!wasTop || reclaimSuppressed || navigationPending) return;

      queueMicrotask(() => {
        const { token, id } = readMarker(window.history.state);
        // 페이지 이동이 이미 히스토리를 덮었으면 회수하지 않는다 — 여기서 back() 하면 이전 페이지로 튕긴다.
        // ponytail: 커밋 전 창은 진입점의 이동 예약(navigationPending)이 닫는다. 진입점 밖 이동(useRouter 를
        // 직접 쓰는 외부 스크립트 등)은 여전히 창이 남고, 가드에 걸리면 엔트리는 죽은 상태로 남았다가 자동 스킵된다.
        if (token !== DOCUMENT_TOKEN || id !== entry.id) return;
        selfTraversals += 1;
        window.history.back();
      });
    };
  }, [open, canDismiss, consumedGeneration]);
}
