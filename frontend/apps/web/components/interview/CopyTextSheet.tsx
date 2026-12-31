'use client';

import { ActionSheet } from '@/app/_components/ActionSheet';
import { SheetDialogFooter } from '@/app/_components/SheetDialog';
import { useCopyText } from '@/app/_lib/useCopyText';

type Props = {
  title: string;
  text: string;
  /** 글에 무엇을 넣고 뺐는지 */
  note: string;
  onClose: () => void;
};

/** 단체방에 붙일 글을 미리 보고 복사하는 시트 — 열릴 때만 마운트한다. */
export function CopyTextSheet({ title, text, note, onClose }: Props) {
  const { copied, failed, copy } = useCopyText(text);
  return (
    <ActionSheet title={title} description={note} onClose={onClose}>
      <CopyTextPreview text={text} failed={failed} />
      <SheetDialogFooter status={copied ? '복사됨' : null}>
        <button type="button" onClick={copy} className="btn btn-primary">
          {copied ? '복사됨' : '복사하기'}
        </button>
      </SheetDialogFooter>
    </ActionSheet>
  );
}

/** 복사할 글과, 복사하지 못했을 때의 안내. */
export function CopyTextPreview({ text, failed }: { text: string; failed: boolean }) {
  return (
    <div className="space-y-2">
      <p className="select-text whitespace-pre-wrap break-keep rounded-md bg-graysoft px-4 py-3.5 text-[15px] leading-[1.7] text-ink-deep [overflow-wrap:anywhere]">
        {text}
      </p>
      {failed && (
        <p role="alert" className="break-keep text-sm text-coral-deep">
          복사하지 못했습니다. 글을 길게 눌러 직접 복사해 주세요.
        </p>
      )}
    </div>
  );
}
