import { render, screen } from '@testing-library/react';
import ReactMarkdown from 'react-markdown';
import { describe, it, expect, vi } from 'vitest';
import { MarkdownProse } from '@/components/markdown/MarkdownProse';

// 실제 렌더러를 그대로 쓰되, 몇 번 다시 그렸는지만 센다.
vi.mock('react-markdown', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-markdown')>();
  return { ...original, default: vi.fn(original.default) };
});

describe('MarkdownProse', () => {
  it('제목·리스트·강조·링크 Markdown 을 렌더한다', () => {
    render(
      <MarkdownProse content={'## 모집 안내\n\n- 4주 세미나\n- **팀 프로젝트**\n\n[동아리 소개](https://example.com)'} />,
    );
    expect(screen.getByRole('heading', { level: 2, name: '모집 안내' })).toBeInTheDocument();
    expect(screen.getByText('4주 세미나')).toBeInTheDocument();
    expect(screen.getByText('팀 프로젝트').tagName).toBe('STRONG');
    const link = screen.getByRole('link', { name: '동아리 소개' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
  });

  it('raw HTML 은 이스케이프된다(react-markdown 기본 동작 가드)', () => {
    render(<MarkdownProse content={'<img src=x onerror=alert(1)>안전'} />);
    expect(document.querySelector('img')).toBeNull();
  });

  // react-markdown 은 블록 사이에 '\n' 텍스트 노드를 넣는다 — 루트가 pre-wrap 이면 그것이 블록마다 빈 줄로 그려진다.
  // pre-wrap 은 문단에만 걸어 문단 안 소프트 줄바꿈(textarea Enter 한 번)만 살린다.
  it('pre-wrap 은 문단에만 걸고, 문단 안 줄바꿈 문자는 그대로 둔다', () => {
    const { container } = render(<MarkdownProse content={'줄1\n줄2\n\n- 항목'} />);

    const root = container.firstElementChild;
    expect(root).not.toHaveClass('whitespace-pre-wrap');
    expect(root).toHaveClass('[&_p]:whitespace-pre-wrap');
    expect(container.querySelector('p')?.textContent).toBe('줄1\n줄2');
  });

  // 강제 줄바꿈은 <br> 뒤에 '\n' 노드가 따라온다 — 문단이 pre-wrap 이라 둘이 각각 줄을 바꿔 빈 줄이 하나 더 생긴다(#1858).
  it('문단 안 강제 줄바꿈은 한 번만 줄바꿈하고, 소프트 줄바꿈은 그대로 둔다', () => {
    const paragraphHtml = (content: string) => render(<MarkdownProse content={content} />).container.querySelector('p')?.innerHTML;

    expect(paragraphHtml('줄1  \n줄2')).toBe('줄1<br>줄2');
    expect(paragraphHtml('줄1\\\n줄2')).toBe('줄1<br>줄2');
    expect(paragraphHtml('줄1\\\n\\\n줄3')).toBe('줄1<br><br>줄3');
    expect(render(<MarkdownProse content={'줄1\n줄2'} />).container.querySelector('p')?.textContent).toBe('줄1\n줄2');
  });

  // react-markdown 은 '\n' 노드를 <br> 뒤에만 붙인다 — <br> 앞에 따로 선 '\n' 은 인라인 요소로 끝난 줄 뒤 소프트 줄바꿈이라 남겨야 줄 수가 입력과 같다.
  it('굵게·링크로 끝난 줄 뒤 소프트 줄바꿈은 강제 줄바꿈 앞에서도 남긴다(문단·목록 항목)', () => {
    const { container } = render(<MarkdownProse content={'**굵게**\n\\\n줄3\n\n[링크](https://a.com)\n\\\n줄3\n\n- **굵게**\n  \\\n  줄3'} />);

    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs[0]?.innerHTML).toBe('<strong>굵게</strong>\n<br>줄3');
    expect(paragraphs[1]?.innerHTML).toBe('<a href="https://a.com" target="_blank" rel="noreferrer">링크</a>\n<br>줄3');
    expect(container.querySelector('li')?.innerHTML).toBe('<strong>굵게</strong>\n<br>줄3');
  });

  // 목록 바로 뒤에 빈 줄 없이 쓴 줄은 마지막 항목 글에 '\n' 으로 붙는다 — li 도 pre-wrap 이라야 두 줄로 보인다.
  // 그러면 li 안 블록 사이 '\n' 노드(중첩·느슨한 목록)가 빈 줄이 되므로 렌더러가 뺀다.
  it('목록 항목 안 줄바꿈은 살리고, 항목 안 블록 사이 줄바꿈 노드는 남기지 않는다', () => {
    const { container } = render(
      <MarkdownProse content={'- 1학년\n- 2학년\n[활동 내용]\n\n---\n\n- 상위\n  - 하위\n\n- 느슨한 항목'} />,
    );

    const root = container.firstElementChild;
    expect(root).toHaveClass('[&_li]:whitespace-pre-wrap', '[&_ul]:whitespace-normal', '[&_ol]:whitespace-normal', '[&_blockquote]:whitespace-normal');
    expect(container.querySelectorAll('li')[1]?.textContent).toBe('2학년\n[활동 내용]');
    const lineBreakNodes = [...container.querySelectorAll('li')].flatMap((item) =>
      [...item.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE && child.nodeValue === '\n'),
    );
    expect(lineBreakNodes).toHaveLength(0);
  });

  // 줄 끝과 다음 줄 첫머리가 둘 다 인라인 요소면 줄바꿈이 따로 떨어진 '\n' 노드로 온다 — 이것은 블록 사이 노드가 아니라 실제 줄바꿈이다.
  it('목록 항목 안에서 인라인 요소 사이 줄바꿈은 남기고, 하드 브레이크는 한 번만 줄바꿈한다', () => {
    const { container } = render(
      <MarkdownProse content={'- [신청서](https://a.com)\n[안내문](https://b.com)\n- **필수**\n**선택**\n- 줄1\\\n줄2'} />,
    );

    const items = container.querySelectorAll('li');
    expect(items[0]?.textContent).toBe('신청서\n안내문');
    expect(items[1]?.textContent).toBe('필수\n선택');
    expect(items[2]?.querySelector('br')).not.toBeNull();
    expect(items[2]?.textContent).toBe('줄1줄2');
  });

  // 지원서·모집 작성 화면은 글자를 칠 때마다 통째로 다시 그려진다 — 안내문까지 따라 그리면 입력이 늦어진다.
  it('부모가 다시 그려져도 내용이 같으면 마크다운을 다시 그리지 않고, 내용이 바뀌면 갱신한다', () => {
    const guide = '첫 문단\n\n- 항목\n\n[링크](https://a.com)';
    const { container, rerender } = render(<MarkdownProse content={guide} />);
    const drawnNodes = [...container.querySelectorAll('p, li, a')];
    const drawCount = vi.mocked(ReactMarkdown).mock.calls.length;

    rerender(<MarkdownProse content={guide} />);
    const nodesAfterRerender = [...container.querySelectorAll('p, li, a')];
    expect(nodesAfterRerender).toHaveLength(4);
    nodesAfterRerender.forEach((node, index) => expect(node).toBe(drawnNodes[index]));
    expect(ReactMarkdown).toHaveBeenCalledTimes(drawCount);

    rerender(<MarkdownProse content={'바뀐 문단\n\n- 바뀐 항목'} />);
    expect(container.querySelector('p')).toHaveTextContent('바뀐 문단');
    expect(container.querySelector('li')).toHaveTextContent('바뀐 항목');
    expect(container.querySelector('a')).toBeNull();
    // 내용이 바뀌어도 같은 자리의 문단은 떼었다 붙이지 않고 글자만 고친다.
    expect(container.querySelector('p')).toBe(drawnNodes[0]);
  });
});
