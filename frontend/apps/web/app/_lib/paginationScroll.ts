/**
 * 페이지 버튼을 누른 뒤 새 페이지의 첫머리가 보이게 하고, 키보드 초점도 그곳으로 옮긴다 — 버튼은 목록 아래에 있어,
 * 그대로 두면 새 페이지의 끝부터 보이고 초점도 목록 아래 버튼에 남는다(#1581).
 *
 * - 누른 버튼의 가장 가까운 `[data-pagination-anchor]` 조상(목록이 화면의 첫 내용이 아닌 곳 — 요약·탭 아래 목록, 상세 안 섹션)이
 *   있으면 그 위로 간다. 위가 이미 보이면 움직이지 않는다. 상단 고정 바는 그 요소의 scroll-margin-top(scroll-mt-*)으로 비킨다.
 * - 없으면 화면 맨 위로 간다 — 목록이 그 화면의 첫 내용이다.
 * - 애니메이션 없이 즉시 옮긴다(이전 목록을 훑고 지나가지 않게) — behavior 를 넘기지 않아 문서의 scroll-behavior 를 따르고, 전역 설정이 없어 즉시다.
 * - 초점은 표지가 있으면 표지(위가 이미 보여 움직이지 않아도), 없으면 누른 버튼에서 거슬러 올라가 처음 h1 을 품은 조상의 첫 h1 로 간다.
 *   대화상자 경계를 만나면 바깥 제목으로 빼지 않고 그대로 둔다. tabindex 가 없는 대상에만 -1 과 `data-pagination-focus`(테두리 숨김,
 *   globals.css)를 단다 — 원래 초점을 받던 요소의 테두리는 건드리지 않는다.
 *
 * 페이지 버튼의 클릭 핸들러에서만 부른다. 페이지 effect 에서 부르면 뒤로 가기로 다시 마운트될 때 복원한 스크롤을 덮는다.
 * 표지·제목은 DOM 으로 찾아 `/clubs` 의 데스크탑·모바일 두 트리, 숨긴 채 마운트된 탭에서도 누른 쪽이 잡힌다.
 */
export function scrollToPaginatedListStart(trigger: Element): void {
  const anchor = trigger.closest('[data-pagination-anchor]');
  if (anchor === null) {
    window.scrollTo({ top: 0 });
  } else {
    const stickyOffset = Number.parseFloat(window.getComputedStyle(anchor).scrollMarginTop) || 0;
    // jsdom 에는 scrollIntoView 가 없어 있을 때만 부른다(AdminClubJoinCodesTable 전례).
    if (anchor.getBoundingClientRect().top < stickyOffset) anchor.scrollIntoView?.({ block: 'start' });
  }
  focusPaginatedListStart(anchor ?? findNearestHeading(trigger));
}

function findNearestHeading(trigger: Element): Element | null {
  for (let node = trigger.parentElement; node; node = node.parentElement) {
    if (node.matches('dialog, [role="dialog"]')) return null;
    const heading = node.querySelector('h1');
    if (heading) return heading;
  }
  return null;
}

function focusPaginatedListStart(target: Element | null): void {
  if (!(target instanceof HTMLElement)) return;
  if (!target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1');
    target.setAttribute('data-pagination-focus', '');
  }
  target.focus({ preventScroll: true });
}
