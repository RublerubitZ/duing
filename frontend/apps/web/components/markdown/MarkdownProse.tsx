'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { withoutBlockLineBreaks } from '@/components/markdown/withoutBlockLineBreaks';
import { cn } from '@/app/_lib/cn';

type Props = {
  content: string;
  className?: string;
};

/**
 * 모집 안내문 등 사용자 작성 Markdown 의 공용 렌더러(제목·리스트·강조·링크 수준).
 * react-markdown 은 raw HTML 을 이스케이프하므로 dangerouslySetInnerHTML 없이 안전하다.
 * 공지(NoticeMarkdown)는 자체 스케일을 유지한다 — 이 컴포넌트는 본문 14px 스케일.
 */
export function MarkdownProse({ content, className }: Props) {
  return (
    <div
      className={cn(
        '[&_p]:whitespace-pre-wrap text-sm leading-[1.75] text-charcoal-2 [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:whitespace-normal [&_blockquote]:border-line [&_blockquote]:pl-3 [&_blockquote]:text-charcoal-3 [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-[16px] [&_h2]:font-bold [&_h2]:text-ink-deep [&_h3]:mb-1.5 [&_h3]:mt-4 [&_h3]:text-[14.5px] [&_h3]:font-bold [&_h3]:text-ink-deep [&_li]:mb-1 [&_li]:whitespace-pre-wrap [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:whitespace-normal [&_p]:mb-3 [&_strong]:font-bold [&_strong]:text-ink-deep [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:whitespace-normal',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          a: ({ node: _node, ...rest }) => <a {...rest} target="_blank" rel="noreferrer" />,
          // 목록 바로 뒤에 이어 쓴 줄은 항목 글에 '\n' 으로 붙는다 — li 를 pre-wrap 으로 살리되, 블록 옆 '\n' 노드는 빈 줄이 되니 뺀다.
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          li: ({ node: _node, children, ...rest }) => <li {...rest}>{withoutBlockLineBreaks(children)}</li>,
          // 강제 줄바꿈은 <br> 뒤에 '\n' 노드가 붙는다 — pre-wrap 문단에서 둘이 각각 줄을 바꿔 빈 줄이 하나 더 생기니 뺀다.
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          p: ({ node: _node, children, ...rest }) => <p {...rest}>{withoutBlockLineBreaks(children)}</p>,
        }}
      >{content}</ReactMarkdown>
    </div>
  );
}
