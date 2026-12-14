import { afterEach, describe, expect, it, vi } from 'vitest';

import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';

type AnchoredList = { anchor: HTMLElement; button: HTMLButtonElement; scrollIntoView: ReturnType<typeof vi.fn> };

/** 표지(목록 영역) 안에 페이지 버튼이 있는 DOM — jsdom 은 배치를 계산하지 않아 위치·스크롤을 대역으로 준다. */
function buildAnchoredList(anchorTop: number, scrollMarginTop?: string): AnchoredList {
  const anchor = document.createElement('section');
  anchor.setAttribute('data-pagination-anchor', '');
  // jsdom 29 는 인라인 scroll-margin-top 을 getComputedStyle 로 그대로 읽는다(Tailwind 클래스는 계산하지 않는다).
  if (scrollMarginTop !== undefined) anchor.setAttribute('style', `scroll-margin-top: ${scrollMarginTop}`);
  anchor.getBoundingClientRect = () => new DOMRect(0, anchorTop, 320, 900);
  const scrollIntoView = vi.fn();
  anchor.scrollIntoView = scrollIntoView;
  const button = document.createElement('button');
  button.textContent = '다음';
  anchor.append(document.createElement('ul'), button);
  document.body.append(anchor);
  return { anchor, button, scrollIntoView };
}

describe('scrollToPaginatedListStart', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('표지가 없으면 화면 맨 위로 간다 — 목록이 그 화면의 첫 내용이다', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const button = document.createElement('button');
    document.body.append(button);

    scrollToPaginatedListStart(button);

    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  it('표지의 위가 화면 위로 벗어났으면 그 위로 간다', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const { button, scrollIntoView } = buildAnchoredList(-480);

    scrollToPaginatedListStart(button);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('표지의 위가 이미 보이면 움직이지 않는다', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const { button, scrollIntoView } = buildAnchoredList(120);

    scrollToPaginatedListStart(button);

    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('표지의 위가 상단 고정 바 밑(scroll-margin-top 안)이면 가려진 것이라 움직인다', () => {
    const { button, scrollIntoView } = buildAnchoredList(40, '64px');

    scrollToPaginatedListStart(button);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('표지가 겹치면 누른 버튼에 가장 가까운 표지로 간다', () => {
    const outer = document.createElement('main');
    outer.setAttribute('data-pagination-anchor', '');
    outer.getBoundingClientRect = () => new DOMRect(0, -900, 320, 2000);
    const outerScrollIntoView = vi.fn();
    outer.scrollIntoView = outerScrollIntoView;
    document.body.append(outer);
    const { anchor, button, scrollIntoView } = buildAnchoredList(-200);
    outer.append(anchor);

    scrollToPaginatedListStart(button);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(outerScrollIntoView).not.toHaveBeenCalled();
  });

  describe('초점 — 페이지를 바꾸면 키보드 초점도 새 페이지의 첫머리로', () => {
    it('표지가 있으면 표지에 초점을 준다 — tabindex -1 과 테두리를 지우는 표시 속성을 단다', () => {
      const { anchor, button } = buildAnchoredList(-480);
      button.focus();

      scrollToPaginatedListStart(button);

      expect(document.activeElement).toBe(anchor);
      expect(anchor.getAttribute('tabindex')).toBe('-1');
      expect(anchor.hasAttribute('data-pagination-focus')).toBe(true);
    });

    it('표지의 위가 이미 보여 움직이지 않아도 초점은 표지로 옮긴다', () => {
      const { anchor, button, scrollIntoView } = buildAnchoredList(120);
      button.focus();

      scrollToPaginatedListStart(button);

      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(anchor);
    });

    it('표지가 없으면 누른 버튼에서 거슬러 올라가 처음 만나는 화면 제목(h1)에 초점을 준다', () => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      document.body.innerHTML = '<main><header><h1>공지사항</h1></header><ul></ul><nav><button>다음</button></nav></main>';
      const button = document.querySelector('button');
      const heading = document.querySelector('h1');
      if (button === null || heading === null) throw new Error('DOM 준비 실패');
      button.focus();

      scrollToPaginatedListStart(button);

      expect(document.activeElement).toBe(heading);
      expect(heading.getAttribute('tabindex')).toBe('-1');
      expect(heading.hasAttribute('data-pagination-focus')).toBe(true);
    });

    it('제목이 있는 트리가 둘이면 누른 버튼 쪽 트리의 제목에 초점을 준다 — /clubs 데스크탑·모바일', () => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      document.body.innerHTML =
        '<div><h1>A</h1><ul></ul><nav><button>다음</button></nav></div>' +
        '<div><h1>B</h1><ul></ul><nav><button>다음</button></nav></div>';
      const secondButton = document.querySelector('div:nth-of-type(2) button');
      const secondHeading = document.querySelector('div:nth-of-type(2) h1');
      if (!(secondButton instanceof HTMLButtonElement) || secondHeading === null) throw new Error('DOM 준비 실패');
      secondButton.focus();

      scrollToPaginatedListStart(secondButton);

      expect(document.activeElement).toBe(secondHeading);
    });

    it.each([
      ['role="dialog"', '<div role="dialog"><ul></ul><nav><button>다음</button></nav></div>'],
      ['<dialog>', '<dialog open><ul></ul><nav><button>다음</button></nav></dialog>'],
    ])('대화상자(%s) 안이면 바깥 제목으로 초점을 빼지 않는다', (_label, dialogHtml) => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      document.body.innerHTML = `<main><h1>바깥 제목</h1>${dialogHtml}</main>`;
      const button = document.querySelector('button');
      if (button === null) throw new Error('DOM 준비 실패');
      button.focus();

      scrollToPaginatedListStart(button);

      expect(document.activeElement).toBe(button);
    });

    it('표지도 제목도 없으면 초점을 그대로 둔다', () => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      const button = document.createElement('button');
      document.body.append(button);
      button.focus();

      scrollToPaginatedListStart(button);

      expect(document.activeElement).toBe(button);
    });

    it('대상에 이미 tabindex 가 있으면 덮지 않고 표시 속성도 달지 않는다 — 원래 포커스 테두리를 지우지 않는다', () => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      document.body.innerHTML = '<main><h1 tabindex="0">찜한 동아리</h1><nav><button>다음</button></nav></main>';
      const button = document.querySelector('button');
      const heading = document.querySelector('h1');
      if (button === null || heading === null) throw new Error('DOM 준비 실패');
      button.focus();

      scrollToPaginatedListStart(button);

      expect(document.activeElement).toBe(heading);
      expect(heading.getAttribute('tabindex')).toBe('0');
      expect(heading.hasAttribute('data-pagination-focus')).toBe(false);
    });
  });
});
