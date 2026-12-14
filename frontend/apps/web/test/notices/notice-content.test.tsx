import { render, screen, fireEvent, createEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/notices/_components/NoticeMarkdown', () => ({
  NoticeMarkdown: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}));

import { NoticeContent } from '../../app/notices/_components/NoticeContent';

describe('NoticeContent', () => {
  it('HTML 포맷은 sanitize 된 마크업을 렌더하고 script 를 제거한다', () => {
    const { container } = render(
      <NoticeContent format="HTML" content={'<p>본문</p><script>alert(1)</script>'} />,
    );
    expect(container.querySelector('p')?.textContent).toBe('본문');
    expect(container.querySelector('script')).toBeNull();
  });

  it('MARKDOWN 포맷은 NoticeMarkdown 에 위임한다', () => {
    render(<NoticeContent format="MARKDOWN" content={'## 제목'} />);
    expect(screen.getByTestId('markdown')).toHaveTextContent('## 제목');
  });

  it('format 이 없으면(백엔드 미배포) HTML 로 렌더한다 — 태그를 문자열로 노출하지 않는다', () => {
    const { container } = render(
      <NoticeContent content={'<h2>제목</h2><p><strong>굵게</strong></p>'} />,
    );
    expect(container.querySelector('h2')?.textContent).toBe('제목');
    expect(container.querySelector('strong')?.textContent).toBe('굵게');
    expect(screen.queryByTestId('markdown')).toBeNull();
  });

  it('본문 이미지를 탭하면 그 이미지로 라이트박스가 열리고, 닫은 뒤 다른 이미지를 탭하면 전환된다', () => {
    render(
      <NoticeContent
        format="HTML"
        content={'<p><img src="https://cdn.test/a.jpg" alt="A" /><img src="https://cdn.test/b.jpg" alt="B" /></p>'}
      />,
    );
    const first = screen.getByAltText('A');
    const second = screen.getByAltText('B');

    fireEvent.pointerDown(first, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(first, { clientX: 0, clientY: 0 });
    expect(screen.getByTestId('notice-lightbox-image')).toHaveAttribute('src', 'https://cdn.test/a.jpg');

    fireEvent.click(screen.getByRole('button', { name: '닫기' }));

    fireEvent.pointerDown(second, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(second, { clientX: 0, clientY: 0 });
    expect(screen.getByTestId('notice-lightbox-image')).toHaveAttribute('src', 'https://cdn.test/b.jpg');
  });

  it('이미지에서 시작해도 이동량이 크면(스크롤 제스처) 라이트박스가 열리지 않는다', () => {
    render(
      <NoticeContent format="HTML" content={'<p><img src="https://cdn.test/a.jpg" alt="A" /></p>'} />,
    );
    const image = screen.getByAltText('A');

    fireEvent.pointerDown(image, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(image, { clientX: 200, clientY: 200 });
    expect(screen.queryByTestId('notice-lightbox-image')).not.toBeInTheDocument();
  });

  it('본문 텍스트(이미지 아님)를 탭하면 라이트박스가 열리지 않는다', () => {
    render(
      <NoticeContent format="HTML" content={'<p>본문 텍스트</p>'} />,
    );
    const paragraph = screen.getByText('본문 텍스트');

    fireEvent.pointerDown(paragraph, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(paragraph, { clientX: 0, clientY: 0 });
    expect(screen.queryByTestId('notice-lightbox-image')).not.toBeInTheDocument();
  });

  it('<a> 로 감싼 본문 이미지는 탭 시 링크 이동 대신 라이트박스가 열린다', () => {
    render(
      <NoticeContent
        format="HTML"
        content={'<p><a href="https://ext.example.com"><img src="https://cdn.test/c.jpg" alt="C" /></a></p>'}
      />,
    );
    const image = screen.getByAltText('C');

    const clickEvent = createEvent.click(image);
    fireEvent(image, clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);

    fireEvent.pointerDown(image, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(image, { clientX: 0, clientY: 0 });
    expect(screen.getByTestId('notice-lightbox-image')).toHaveAttribute('src', 'https://cdn.test/c.jpg');
  });

  it('pointercancel 로 취소된 제스처는 이어진 pointerup 에서 라이트박스를 열지 않는다', () => {
    render(
      <NoticeContent format="HTML" content={'<p><img src="https://cdn.test/a.jpg" alt="A" /></p>'} />,
    );
    const image = screen.getByAltText('A');

    fireEvent.pointerDown(image, { clientX: 0, clientY: 0 });
    fireEvent.pointerCancel(image);
    fireEvent.pointerUp(image, { clientX: 0, clientY: 0 });
    expect(screen.queryByTestId('notice-lightbox-image')).not.toBeInTheDocument();
  });
});

// 위 describe 는 위임만 보려고 NoticeMarkdown 을 목으로 바꿨다 — 여기서는 실제 모듈을 그린다.
describe('NoticeMarkdown', () => {
  // react-markdown 은 블록 사이에 '\n' 텍스트 노드를 넣는다 — 루트가 pre-wrap 이면 그것이 블록마다 빈 줄로 그려진다.
  // pre-wrap 은 문단에만 걸어 문단 안 소프트 줄바꿈만 살린다.
  it('pre-wrap 은 문단에만 걸고, 문단 안 줄바꿈 문자는 그대로 둔다', async () => {
    const { NoticeMarkdown } = await vi.importActual<typeof import('../../app/notices/_components/NoticeMarkdown')>(
      '../../app/notices/_components/NoticeMarkdown',
    );
    const { container } = render(<NoticeMarkdown content={'줄1\n줄2\n\n- 항목'} />);

    const root = container.firstElementChild;
    expect(root).not.toHaveClass('whitespace-pre-wrap');
    expect(root).toHaveClass('[&_p]:whitespace-pre-wrap');
    expect(container.querySelector('p')?.textContent).toBe('줄1\n줄2');
  });

  it('목록 항목 안 줄바꿈은 살리고, 항목 안 블록 사이 줄바꿈 노드는 남기지 않는다', async () => {
    const { NoticeMarkdown } = await vi.importActual<typeof import('../../app/notices/_components/NoticeMarkdown')>(
      '../../app/notices/_components/NoticeMarkdown',
    );
    const { container } = render(<NoticeMarkdown content={'- 1학년\n- 2학년\n[활동 내용]\n\n---\n\n- 상위\n  - 하위\n\n- 느슨한 항목'} />);

    expect(container.firstElementChild).toHaveClass('[&_li]:whitespace-pre-wrap', '[&_ul]:whitespace-normal', '[&_ol]:whitespace-normal', '[&_blockquote]:whitespace-normal');
    expect(container.querySelectorAll('li')[1]?.textContent).toBe('2학년\n[활동 내용]');
    const lineBreakNodes = [...container.querySelectorAll('li')].flatMap((item) =>
      [...item.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE && child.nodeValue === '\n'),
    );
    expect(lineBreakNodes).toHaveLength(0);
  });

  it('문단 안 강제 줄바꿈은 한 번만 줄바꿈하고, 소프트 줄바꿈은 그대로 둔다', async () => {
    const { NoticeMarkdown } = await vi.importActual<typeof import('../../app/notices/_components/NoticeMarkdown')>(
      '../../app/notices/_components/NoticeMarkdown',
    );
    const paragraphHtml = (content: string) => render(<NoticeMarkdown content={content} />).container.querySelector('p')?.innerHTML;

    expect(paragraphHtml('줄1  \n줄2')).toBe('줄1<br>줄2');
    expect(paragraphHtml('줄1\\\n줄2')).toBe('줄1<br>줄2');
    expect(paragraphHtml('줄1\\\n\\\n줄3')).toBe('줄1<br><br>줄3');
    expect(render(<NoticeMarkdown content={'줄1\n줄2'} />).container.querySelector('p')?.textContent).toBe('줄1\n줄2');
  });

  it('굵게·링크로 끝난 줄 뒤 소프트 줄바꿈은 강제 줄바꿈 앞에서도 남긴다(문단·목록 항목)', async () => {
    const { NoticeMarkdown } = await vi.importActual<typeof import('../../app/notices/_components/NoticeMarkdown')>(
      '../../app/notices/_components/NoticeMarkdown',
    );
    const { container } = render(<NoticeMarkdown content={'**굵게**\n\\\n줄3\n\n[링크](https://a.com)\n\\\n줄3\n\n- **굵게**\n  \\\n  줄3'} />);

    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs[0]?.innerHTML).toBe('<strong>굵게</strong>\n<br>줄3');
    expect(paragraphs[1]?.innerHTML).toBe('<a href="https://a.com" target="_blank" rel="noreferrer">링크</a>\n<br>줄3');
    expect(container.querySelector('li')?.innerHTML).toBe('<strong>굵게</strong>\n<br>줄3');
  });
});
