'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { withoutBlockLineBreaks } from '@/components/markdown/withoutBlockLineBreaks';

type Props = {
  content: string;
};

export function NoticeMarkdown({ content }: Props) {
  return (
    <div className="text-[16px] leading-[1.85] text-charcoal [&_p]:whitespace-pre-wrap [&_p]:mb-4 [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-2 [&_h2]:text-[21px] [&_h2]:font-bold [&_h2]:text-ink-deep [&_h2]:mt-9 [&_h2]:mb-3 [&_h2]:pl-3 [&_h2]:border-l-[3px] [&_h2]:border-sage [&_h3]:text-[17px] [&_h3]:font-bold [&_h3]:text-ink-deep [&_h3]:mt-6 [&_h3]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-4 [&_ul]:whitespace-normal [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-4 [&_ol]:whitespace-normal [&_li]:mb-1.5 [&_li]:whitespace-pre-wrap [&_img]:w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-5 [&_blockquote]:border-l-2 [&_blockquote]:whitespace-normal [&_blockquote]:border-line [&_blockquote]:pl-4 [&_blockquote]:text-charcoal-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          a: ({ node: _node, ...rest }) => (
            <a {...rest} target="_blank" rel="noreferrer" />
          ),
          // 목록 바로 뒤에 이어 쓴 줄은 항목 글에 '\n' 으로 붙는다 — li 를 pre-wrap 으로 살리되, 블록 옆 '\n' 노드는 빈 줄이 되니 뺀다.
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          li: ({ node: _node, children, ...rest }) => (
            <li {...rest}>{withoutBlockLineBreaks(children)}</li>
          ),
          // 강제 줄바꿈은 <br> 뒤에 '\n' 노드가 붙는다 — pre-wrap 문단에서 둘이 각각 줄을 바꿔 빈 줄이 하나 더 생기니 뺀다.
          // eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 의 node prop 은 DOM 으로 전파 금지
          p: ({ node: _node, children, ...rest }) => (
            <p {...rest}>{withoutBlockLineBreaks(children)}</p>
          ),
        }}
      >{content}</ReactMarkdown>
    </div>
  );
}
