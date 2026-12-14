import { render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDocumentTitle } from '@/app/_lib/useDocumentTitle';

function Probe({ title }: { title: string | null }) {
  useDocumentTitle(title);
  return null;
}

describe('useDocumentTitle', () => {
  it('값이 있으면 document.title 을 "값 | 두잉" 으로 바꾸고, null 이면 건드리지 않는다', () => {
    document.title = '두잉 | 대구대학교 동아리 플랫폼';
    const { rerender } = render(<Probe title={null} />);
    expect(document.title).toBe('두잉 | 대구대학교 동아리 플랫폼');
    rerender(<Probe title="다섯손가락" />);
    expect(document.title).toBe('다섯손가락 | 두잉');
  });

  it('언마운트 때 제목이 자기가 쓴 값이면 직전 제목으로 되돌린다 — 인터셉트 상세에서 목록으로 돌아올 때(스펙 P1 §3.6)', () => {
    document.title = '동아리 탐색 | 두잉';
    const { rerender, unmount } = render(<Probe title={null} />);
    rerender(<Probe title="다섯손가락" />);
    expect(document.title).toBe('다섯손가락 | 두잉');

    unmount();
    expect(document.title).toBe('동아리 탐색 | 두잉');
  });

  it('그 사이 다른 값으로 바뀌었으면(다음 라우트 head 가 먼저 그림) 정리 때 그대로 둔다', () => {
    document.title = '동아리 탐색 | 두잉';
    const { unmount } = render(<Probe title="다섯손가락" />);
    document.title = '마이페이지 | 두잉';

    unmount();
    expect(document.title).toBe('마이페이지 | 두잉');
  });

  it('값이 바뀌면 앞 값의 정리가 먼저 직전 제목으로 되돌리고 새 값이 그 제목을 다시 기억한다 — 상세→상세', () => {
    document.title = '동아리 탐색 | 두잉';
    const { rerender, unmount } = render(<Probe title="다섯손가락" />);
    rerender(<Probe title="두잉 코딩" />);
    expect(document.title).toBe('두잉 코딩 | 두잉');

    unmount();
    expect(document.title).toBe('동아리 탐색 | 두잉');
  });
  it('<title> 요소가 없을 때는 쓰지 않고 기다렸다가, 요소가 생기면 그 요소에 쓴다 — 주인 없는 <title> 을 만들지 않는다(#1606)', async () => {
    for (const element of [...document.getElementsByTagName('title')]) element.remove();
    render(<Probe title="다섯손가락" />);
    expect(document.getElementsByTagName('title')).toHaveLength(0);

    const metadataTitle = document.createElement('title');
    metadataTitle.textContent = '두잉 | 대구대학교 동아리 플랫폼';
    document.head.append(metadataTitle);

    await waitFor(() => expect(document.title).toBe('다섯손가락 | 두잉'));
    expect(document.getElementsByTagName('title')).toHaveLength(1);
    expect(metadataTitle.textContent).toBe('다섯손가락 | 두잉');
  });

  it('기다리는 동안 언마운트되면 나중에 <title> 이 생겨도 쓰지 않는다', async () => {
    for (const element of [...document.getElementsByTagName('title')]) element.remove();
    const { unmount } = render(<Probe title="다섯손가락" />);
    unmount();

    const nextRouteTitle = document.createElement('title');
    nextRouteTitle.textContent = '마이페이지 | 두잉';
    document.head.append(nextRouteTitle);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.title).toBe('마이페이지 | 두잉');
    expect(document.getElementsByTagName('title')).toHaveLength(1);
  });
  it('기다리다 다음 화면 <title> 에 먼저 써도, 정리가 그 요소의 원래 글자로 되돌린다 — 관찰 콜백이 정리보다 먼저 도는 순서', async () => {
    for (const element of [...document.getElementsByTagName('title')]) element.remove();
    const { unmount } = render(<Probe title="다섯손가락" />);

    const nextRouteTitle = document.createElement('title');
    nextRouteTitle.textContent = '마이페이지 | 두잉';
    document.head.append(nextRouteTitle);
    await waitFor(() => expect(document.title).toBe('다섯손가락 | 두잉'));

    unmount();
    expect(document.title).toBe('마이페이지 | 두잉');
    expect(document.getElementsByTagName('title')).toHaveLength(1);
  });

  it('SVG 안의 <title> 만 있으면 탭 제목 요소가 없는 것으로 보고 기다린다', () => {
    for (const element of [...document.getElementsByTagName('title')]) element.remove();
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.append(document.createElementNS('http://www.w3.org/2000/svg', 'title'));
    document.body.append(icon);

    const { unmount } = render(<Probe title="다섯손가락" />);
    expect([...document.getElementsByTagName('title')].filter((element) => element instanceof HTMLTitleElement)).toHaveLength(0);

    unmount();
    icon.remove();
  });
});
