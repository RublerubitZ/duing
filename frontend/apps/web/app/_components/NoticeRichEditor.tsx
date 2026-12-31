'use client';

import { useRef, useState } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { marked } from 'marked';
import {
  Bold, Italic, Strikethrough, Heading2, Heading3, List, ListOrdered,
  Quote, Link2, Image as ImageIcon, Undo2, Redo2,
} from 'lucide-react';
import { useFileUploadMutation } from '@duing/hooks';
import type { NoticeContentFormat } from '@duing/types';
import { IMAGE_UPLOAD_POLICY, validateImageFile } from '@/app/_components/imageUploadPolicy';
import { NoticeEditorPlaceholder } from '@/app/_components/NoticeEditorPlaceholder';
import { sanitizeNoticeHtml } from '@/app/notices/_lib/sanitizeHtml';

const MAX_INLINE_IMAGES = 20;
const MARKDOWN_BLOCK = /(^|\n)\s*(#{1,6}\s|[-*]\s|\d+\.\s|>\s|```)/;

function markdownToHtml(text: string): string {
  const parsed = marked.parse(text, { async: false });
  return typeof parsed === 'string' ? sanitizeNoticeHtml(parsed) : '';
}

function looksLikeMarkdown(text: string): boolean {
  // 실제 마크다운 블록 문법(제목·목록·인용·코드펜스)이 있을 때만 변환한다.
  // 일반 멀티라인 텍스트까지 marked 로 보내면 단일 줄바꿈이 합쳐져 줄이 사라지므로 includes('\n') 는 쓰지 않는다.
  return MARKDOWN_BLOCK.test(text);
}

function toInitialHtml(value: string, format: NoticeContentFormat): string {
  if (!value) return '';
  if (format === 'MARKDOWN') return markdownToHtml(value);
  return sanitizeNoticeHtml(value);
}

// 기능 구성 — 기본은 모두 활성(공지 소비처 무변경). false 시 해당 서식·툴바 버튼·확장을 뺀다.
// code 는 인라인 코드+코드블록을 함께 끈다(백틱 입력룰·마크다운 유입 차단).
type EditorFeatures = { headings?: boolean; image?: boolean; code?: boolean };

type Props = {
  value: string;
  format: NoticeContentFormat;
  // textLength 는 getText().length — 소비처의 글자 수 카운터/제한 검증용. 공지 소비처는 무시하면 된다.
  onChange: (html: string, textLength: number) => void;
  features?: EditorFeatures;
};

function ToolbarButton({ active, disabled, onClick, title, children }: {
  active?: boolean; disabled?: boolean; onClick: () => void; title: string; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-8 w-8 place-items-center rounded-md transition disabled:opacity-40 ${active ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-sage-tint hover:text-ink'}`}
    >{children}</button>
  );
}

function ToolbarDivider() {
  return <span className="mx-0.5 h-5 w-px self-center bg-line" />;
}

export function NoticeRichEditor({ value, format, onChange, features }: Props) {
  const headingsEnabled = features?.headings ?? true;
  const imageEnabled = features?.image ?? true;
  const codeEnabled = features?.code ?? true;
  const uploadMutation = useFileUploadMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkEditorOpen, setLinkEditorOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: headingsEnabled ? { levels: [2, 3] } : false,
        ...(codeEnabled ? {} : { code: false, codeBlock: false }),
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
        },
      }),
      ...(imageEnabled ? [Image.configure({ allowBase64: false })] : []),
    ],
    content: toInitialHtml(value, format),
    onUpdate: ({ editor: instance }) => onChange(instance.getHTML(), instance.getText().length),
    onCreate: ({ editor: instance }) => {
      // 목록·제목·이미지로 끝나는 글은 첫 트랜잭션에서 끝에 빈 문단이 붙는다(Tiptap TrailingNode). 미리 붙여 두지 않으면
      // 소비처가 첫 onChange 를 기준으로 삼는 변경 판정이 본문에 커서만 놓아도 바뀐 것으로 본다.
      instance.view.dispatch(instance.state.tr.setMeta('addToHistory', false));
      onChange(instance.getHTML(), instance.getText().length);
    },
    editorProps: {
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;
        // 리치 HTML 붙여넣기는 Tiptap 기본 처리에 맡긴다.
        if (clipboard.getData('text/html')) return false;
        const text = clipboard.getData('text/plain');
        if (!text || !looksLikeMarkdown(text)) return false;
        const current = editorRef.current;
        if (!current) return false;
        const html = markdownToHtml(text);
        if (!html) return false;
        current.chain().focus().insertContent(html).run();
        return true;
      },
    },
  });

  editorRef.current = editor;

  if (!editor) {
    return <NoticeEditorPlaceholder />;
  }

  const imageCount = (instance: Editor): number => {
    let count = 0;
    instance.state.doc.descendants((node) => { if (node.type.name === 'image') count += 1; });
    return count;
  };

  const handleImageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    for (const file of Array.from(fileList)) {
      if (imageCount(editor) >= MAX_INLINE_IMAGES) {
        setError(`본문 이미지는 최대 ${MAX_INLINE_IMAGES}장까지 넣을 수 있습니다.`);
        break;
      }
      const validationError = validateImageFile(file);
      if (validationError) { setError(validationError); continue; }
      try {
        // TODO(orphan-image-gc): 본문에서 제거되거나 공지 삭제 시 미참조 업로드를 정리하는 후속 작업 필요
        const result = await uploadMutation.mutateAsync({ file, purpose: 'NOTICE_BODY' });
        editor.chain().focus().setImage({ src: result.url }).run();
      } catch (uploadError) {
        setError(uploadError instanceof Error ? uploadError.message : '이미지 업로드에 실패했습니다.');
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // window.prompt 는 임베디드 브라우저(Electron/webview 등)에서 미지원으로 throw 하므로 인라인 입력으로 받는다.
  const toggleLinkEditor = () => {
    if (linkEditorOpen) {
      setLinkEditorOpen(false);
      return;
    }
    const linkAttrs = editor.getAttributes('link');
    const previous = typeof linkAttrs.href === 'string' ? linkAttrs.href : '';
    setLinkUrl(previous || 'https://');
    setLinkEditorOpen(true);
  };

  const applyLink = () => {
    setLinkEditorOpen(false);
    const url = linkUrl.trim();
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  const removeLink = () => {
    setLinkEditorOpen(false);
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
  };

  return (
    <div className="rounded-xl border border-field bg-paper overflow-hidden focus-within:border-ink focus-within:ring-[3px] focus-within:ring-ink/15">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-cream/40 px-2 py-1.5">
        <ToolbarButton title="굵게" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={16} /></ToolbarButton>
        <ToolbarButton title="기울임" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={16} /></ToolbarButton>
        <ToolbarButton title="취소선" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={16} /></ToolbarButton>
        <ToolbarDivider />
        {headingsEnabled && (
          <>
            <ToolbarButton title="제목 2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={16} /></ToolbarButton>
            <ToolbarButton title="제목 3" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={16} /></ToolbarButton>
          </>
        )}
        <ToolbarButton title="글머리 목록" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={16} /></ToolbarButton>
        <ToolbarButton title="번호 목록" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={16} /></ToolbarButton>
        <ToolbarButton title="인용" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={16} /></ToolbarButton>
        <ToolbarDivider />
        <ToolbarButton title="링크" active={editor.isActive('link') || linkEditorOpen} onClick={toggleLinkEditor}><Link2 size={16} /></ToolbarButton>
        {imageEnabled && (
          <ToolbarButton title="이미지" disabled={uploadMutation.isPending} onClick={() => fileInputRef.current?.click()}><ImageIcon size={16} /></ToolbarButton>
        )}
        <ToolbarDivider />
        <ToolbarButton title="실행 취소" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={16} /></ToolbarButton>
        <ToolbarButton title="다시 실행" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={16} /></ToolbarButton>
      </div>
      {linkEditorOpen && (
        <div className="flex items-center gap-1.5 border-b border-line bg-cream/40 px-2 py-1.5">
          <input
            value={linkUrl}
            onChange={(changeEvent) => setLinkUrl(changeEvent.target.value)}
            onKeyDown={(keyEvent) => {
              // 한글 IME 조합 확정 Enter(keyCode 229)에 커밋하면 미완성 URL 이 적용된다.
              if (keyEvent.nativeEvent.isComposing || keyEvent.keyCode === 229) return;
              if (keyEvent.key === 'Enter') { keyEvent.preventDefault(); applyLink(); }
              if (keyEvent.key === 'Escape') {
                keyEvent.preventDefault();
                // 모달 소비처의 document Escape 리스너까지 전파되면 작성 중인 초안째 닫힌다.
                keyEvent.stopPropagation();
                setLinkEditorOpen(false);
              }
            }}
            autoFocus
            type="text"
            inputMode="url"
            aria-label="링크 URL"
            placeholder="https://"
            className="h-8 min-w-0 flex-1 rounded-md border border-field bg-paper px-2.5 text-[13px] text-charcoal placeholder:text-charcoal-3 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
          <button type="button" onClick={applyLink} className="h-8 shrink-0 rounded-md bg-ink px-3 text-[12.5px] font-medium text-paper transition hover:opacity-90">적용</button>
          {editor.isActive('link') && (
            <button type="button" onClick={removeLink} className="h-8 shrink-0 rounded-md px-2.5 text-[12.5px] text-charcoal-2 transition hover:bg-sage-tint hover:text-ink">제거</button>
          )}
        </div>
      )}
      <EditorContent
        editor={editor}
        className="notice-editor px-5 py-4 min-h-[320px] [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[280px] [&_.ProseMirror]:text-[15.5px] [&_.ProseMirror]:leading-[1.8] [&_.ProseMirror]:text-charcoal [&_.ProseMirror_p]:my-2.5 [&_.ProseMirror_h2]:text-[21px] [&_.ProseMirror_h2]:font-bold [&_.ProseMirror_h2]:text-ink-deep [&_.ProseMirror_h2]:mt-6 [&_.ProseMirror_h2]:mb-2 [&_.ProseMirror_h2]:pl-3 [&_.ProseMirror_h2]:border-l-[3px] [&_.ProseMirror_h2]:border-sage [&_.ProseMirror_h3]:text-[17px] [&_.ProseMirror_h3]:font-bold [&_.ProseMirror_h3]:text-ink-deep [&_.ProseMirror_h3]:mt-4 [&_.ProseMirror_h3]:mb-1.5 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_li]:my-1 [&_.ProseMirror_blockquote]:border-l-2 [&_.ProseMirror_blockquote]:border-line [&_.ProseMirror_blockquote]:pl-4 [&_.ProseMirror_blockquote]:text-charcoal-2 [&_.ProseMirror_a]:text-ink [&_.ProseMirror_a]:underline [&_.ProseMirror_img]:max-w-full [&_.ProseMirror_img]:h-auto [&_.ProseMirror_img]:rounded-lg [&_.ProseMirror_img]:my-3"
      />
      {imageEnabled && (
        <input
          ref={fileInputRef}
          data-testid="rich-editor-image-input"
          type="file"
          multiple
          accept={IMAGE_UPLOAD_POLICY.acceptAttribute}
          className="hidden"
          onChange={(changeEvent) => { void handleImageFiles(changeEvent.target.files); }}
        />
      )}
      <p className="px-5 pb-2.5 text-[11.5px] text-charcoal-3">
        서식 버튼으로 꾸미거나 마크다운을 붙여넣으면 자동 변환됩니다{imageEnabled && ` · 이미지는 본문에 인라인 삽입(최대 ${MAX_INLINE_IMAGES}장·5MB)`}
      </p>
      {error && <p className="px-5 pb-2.5 text-[12px] text-red-500">{error}</p>}
    </div>
  );
}
