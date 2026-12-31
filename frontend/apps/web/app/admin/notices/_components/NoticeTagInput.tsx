'use client';

import { useState } from 'react';
import { appendTag, normalizeTag, tagLabel } from '../../../_lib/tags';

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
  // 바깥 <label htmlFor> 가 입력란에 이름을 붙일 때 쓴다.
  inputId?: string;
};

// 서버 CreateNoticeRequest·UpdateNoticeRequest 의 태그 길이 상한(@Size(max = 20))과 같다. 입력란 maxLength 로는
// 걸지 않는다 — 쉼표로 여러 태그를 한 번에 붙여넣으면 잘려 뒤 태그가 사라진다. 태그를 넣을 때 검사한다.
const MAX_TAG_LENGTH = 20;

export function NoticeTagInput({ value, onChange, max = 8, inputId }: Props) {
  const [draft, setDraft] = useState('');
  const [isComposing, setIsComposing] = useState(false);

  // 쉼표는 태그 필터의 구분자라 태그에 넣지 않는다(#1338) — Enter·추가 때 쉼표로 나눠 여러 태그를 한 번에 넣는다.
  // 넣지 못한 조각(20자 초과·한도)은 입력란에 남기고, 넣었거나 비었거나 이미 있는 조각만 지운다.
  const addTag = () => {
    const fragments = draft.split(',').map(normalizeTag);
    const next = fragments.reduce(
      (tags, tag) => appendTag(tags, tag, { maxTags: max, maxTagLength: MAX_TAG_LENGTH }),
      value,
    );
    if (next !== value) onChange(next);
    // 예전에 '#' 를 붙여 저장한 태그와 같은 조각도 이미 있는 조각으로 보고 지운다.
    const presentTags = new Set(next.map(normalizeTag));
    setDraft(fragments.filter((tag) => tag && !presentTags.has(tag)).join(', '));
  };

  const removeTag = (target: string) => {
    onChange(value.filter((tag) => tag !== target));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-graysoft text-charcoal-2 text-[12px] max-md:min-w-0 max-md:gap-0 max-md:py-0 max-md:pl-3.5 max-md:pr-0 max-md:text-[13px] max-md:[overflow-wrap:anywhere]">
            {tagLabel(tag)}
            <button
              type="button"
              onClick={() => removeTag(tag)}
              className="text-charcoal-3 hover:text-ink max-md:h-11 max-md:w-11 max-md:shrink-0 max-md:text-base"
              aria-label={`${normalizeTag(tag)} 태그 제거`}
            >×</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          onKeyDown={(event) => {
            // 한글 등 IME 조합 중/확정 keydown 은 무시한다 (동아리 TagsInput #269 와 동일 가드).
            // isComposing 단독으로는 일부 브라우저의 확정 keydown(keyCode 229, isComposing=false)을
            // 놓쳐 "안녕" → "안녕"+"녕" 이중 등록이 발생하므로 keyCode 229·조합 상태도 함께 확인한다.
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (isComposing) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              addTag();
            }
          }}
          id={inputId}
          // 바깥 라벨이 없으면 입력란에 직접 이름을 붙인다.
          aria-label={inputId ? undefined : '태그 입력'}
          placeholder={`태그 입력 후 Enter (최대 ${max}개, ${MAX_TAG_LENGTH}자 이하)`}
          className="flex-1 px-3 py-2 rounded-md border border-field bg-paper text-[13px] max-md:min-h-11 max-md:min-w-0"
        />
        <button
          type="button"
          onClick={addTag}
          disabled={value.length >= max}
          className="px-3 py-2 rounded-md bg-paper border border-line text-[13px] font-semibold disabled:opacity-50 max-md:min-h-11"
        >추가</button>
      </div>
    </div>
  );
}