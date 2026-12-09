import { useEffect } from 'react';

// SVG 안의 <title> 은 탭 제목이 아니다 — document.title 이 보는 HTML <title> 만 센다.
const hasTitleElement = (): boolean =>
  [...document.getElementsByTagName('title')].some((element) => element instanceof HTMLTitleElement);

/**
 * 데이터 도착 후 탭 제목을 `… | 두잉` 으로 맞춘다 — 서버 메타데이터가 제목을 붙이지 못한 렌더(셸)를 덮는다.
 * 바꿀 때 직전 제목을 기억하고, 정리(언마운트·값 변경) 때 지금 제목이 자기가 쓴 값일 때만 그 제목으로 되돌린다 — 동아리 상세
 * 인터셉트(스펙 P1 §3.6)는 뒤로 와도 제목이 다시 그려지지 않을 수 있다(Next 16.3 은 head 가 목록 것 그대로이고, 16.4 가 head 를 다시
 * 그릴 때는 라우트 공지 영역의 제목 연속성 가드가 보이던 글자를 잇는다). 일반 이동은 다음 라우트 head 가 먼저 제목을 바꿔(커밋의 DOM
 * 단계가 effect 정리보다 앞) 정리가 아무것도 하지 않는다.
 * 캐시된 데이터로 들어오면 이동 커밋의 head 틈(이전 메타데이터 <title> 은 빠지고 새 것은 아직)에 effect 가 돌 수 있다. 그때
 * document.title 을 쓰면 브라우저가 React 가 모르는 <title> 을 새로 만들고 뒤에 붙는 메타데이터 <title> 에 가려진다(#1606) —
 * 요소가 생길 때까지 기다렸다가 쓴다.
 */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (title === null || title === '') return;
    const ownTitle = `${title} | 두잉`;
    let previousTitle: string | null = null;
    const write = () => {
      previousTitle = document.title;
      document.title = ownTitle;
    };

    let titleElementWatcher: MutationObserver | null = null;
    if (hasTitleElement()) {
      write();
    } else {
      titleElementWatcher = new MutationObserver(() => {
        if (!hasTitleElement()) return;
        titleElementWatcher?.disconnect();
        titleElementWatcher = null;
        write();
      });
      titleElementWatcher.observe(document, { childList: true, subtree: true });
    }

    return () => {
      titleElementWatcher?.disconnect();
      if (previousTitle !== null && document.title === ownTitle) document.title = previousTitle;
    };
  }, [title]);
}
