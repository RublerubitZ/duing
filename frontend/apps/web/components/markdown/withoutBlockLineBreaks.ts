import { Children, isValidElement, type ReactNode } from 'react';

// react-markdown 이 블록(문단·목록·인용 등) 옆과 <br> 뒤에 넣는 '\n' 노드 — pre-wrap 인 목록 항목·문단 안에서는 빈 줄로 그려진다.
const BLOCK_TAGS = new Set(['p', 'ul', 'ol', 'blockquote', 'pre', 'table', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
// 렌더러가 덮어쓴 태그(문단 p 등)는 type 이 컴포넌트라 react-markdown 이 넘기는 hast node 의 tagName 으로 본다.
const tagNameOf = (node: ReactNode) =>
  isValidElement<{ node?: { tagName?: string } }>(node) ? (typeof node.type === 'string' ? node.type : node.props.node?.tagName) : undefined;
const isBlock = (node: ReactNode) => BLOCK_TAGS.has(tagNameOf(node) ?? '');

/** 목록 항목·문단 자식에서 블록 옆·<br> 뒤 '\n' 노드만 뺀다 — <br> 앞 '\n'(인라인 요소로 끝난 줄 뒤 소프트 줄바꿈)과 인라인 요소 사이 '\n' 은 실제 줄바꿈이라 남긴다. */
export function withoutBlockLineBreaks(children: ReactNode): ReactNode[] {
  const nodes = Children.toArray(children);
  return nodes.filter((node, index) => node !== '\n' || !(isBlock(nodes[index - 1]) || tagNameOf(nodes[index - 1]) === 'br' || isBlock(nodes[index + 1])));
}
