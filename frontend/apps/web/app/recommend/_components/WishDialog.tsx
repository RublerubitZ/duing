'use client';

import { useId, useRef, useState, type FormEvent } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { WISH_MAX_LENGTH, WISH_MIN_LENGTH } from '../_lib/wish';

type Props = {
  isOpen: boolean;
  /** 처음 열 때 채워 둘 글 — 탐색에서 넘어온 검색어나 앞서 적은 글. */
  initialWish: string;
  onWishChange: (wish: string) => void;
  onClose: () => void;
  onSubmit: (wish: string) => void;
};

/** 직접 적기 창. 닫았다 열어도 적은 글이 남는다. */
export function WishDialog({ isOpen, initialWish, onWishChange, onClose, onSubmit }: Props) {
  const fieldId = useId();
  // 입력칸의 값은 여기 둔다 — React Query 캐시는 한 박자 늦게 반영돼, 그 값으로 그리면 한글 조합과 커서가 깨진다.
  const [wish, setWish] = useState(initialWish);
  const [isTooShort, setIsTooShort] = useState(false);
  // 닫은 뒤 돌아갈 버튼이 없는가 — 보내서 화면이 바뀌었거나, 탐색에서 넘어와 저절로 열렸다.
  const hasNoOpenerRef = useRef(false);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedWish = wish.trim();
    if (trimmedWish.length < WISH_MIN_LENGTH) {
      setIsTooShort(true);
      return;
    }
    hasNoOpenerRef.current = true;
    onSubmit(trimmedWish);
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (open) return;
        setIsTooShort(false);
        onClose();
      }}
    >
      {/* ph-no-capture: "찾아보기"를 누른 기록 뒤에 이용 통계가 없으면 종교 문장이라 막힌 것이 드러난다. */}
      <DialogContent
        className="ph-no-capture w-[calc(100%-2rem)] max-w-[420px]"
        onOpenAutoFocus={() => {
          hasNoOpenerRef.current = document.activeElement === document.body;
        }}
        onCloseAutoFocus={(event) => {
          if (!hasNoOpenerRef.current) return;
          event.preventDefault();
          document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-[22px] font-bold tracking-tightest">하고 싶은 걸 적어 주세요</DialogTitle>
          <DialogDescription className="text-sm">
            이름·연락처·건강 상태·종교 같은 내 정보는 적지 마세요.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <textarea
            id={fieldId}
            aria-label="하고 싶은 것"
            aria-invalid={isTooShort}
            aria-describedby={`${fieldId}-hint`}
            rows={3}
            maxLength={WISH_MAX_LENGTH}
            value={wish}
            onChange={(event) => {
              setIsTooShort(false);
              setWish(event.target.value);
              onWishChange(event.target.value);
            }}
            placeholder="기타를 배워서 공연해 보고 싶어요"
            className="block w-full resize-none rounded-md border border-field bg-paper px-3.5 py-3 text-base focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
          <div id={`${fieldId}-hint`} className="mt-1.5 flex justify-between gap-3 text-[13px] text-charcoal-3">
            <span role="alert" className="text-danger">
              {isTooShort && `${WISH_MIN_LENGTH}자 이상 적어 주세요.`}
            </span>
            <span className="tabular-nums">
              {wish.length}/{WISH_MAX_LENGTH}자
            </span>
          </div>
          <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary min-h-[48px] text-base">
              닫기
            </button>
            <button type="submit" className="btn btn-primary min-h-[48px] text-base">
              찾아보기
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
