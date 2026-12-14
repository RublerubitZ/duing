import { Children, isValidElement, type ReactNode } from 'react';

// react-markdown 이 블록(문단·목록·인용 등)과 <br> 옆에 넣는 '\n' 노드 — pre-wrap 인 목록 항목·문단 안에서는 빈 줄로 그려진다.
const BLOCK_OR_BREAK_TAGS = new Set(['p', 'ul', 'ol', 'blockquote', 'pre', 'table', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br']);
// 렌더러가 덮어쓴 태그(문단 p 등)는 type 이 컴포넌트라 react-markdown 이 넘기는 hast node 의 tagName 으로 본다.
const isBlockOrBreak = (node: ReactNode) =>
  isValidElement<{ node?: { tagName?: string } }>(node) && BLOCK_OR_BREAK_TAGS.has(typeof node.type === 'string' ? node.type : (node.props.node?.tagName ?? ''));

/** 목록 항목·문단 자식에서 블록·<br> 옆 '\n' 노드만 뺀다 — 인라인 요소 사이 '\n'(줄 끝·다음 줄 첫머리가 링크·굵은 글씨)은 실제 줄바꿈이라 남긴다. */
export function withoutBlockLineBreaks(children: ReactNode): ReactNode[] {
  const nodes = Children.toArray(children);
  return nodes.filter((node, index) => node !== '\n' || !(isBlockOrBreak(nodes[index - 1]) || isBlockOrBreak(nodes[index + 1])));
}
