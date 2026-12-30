'use client';

import { cn } from '@/app/_lib/cn';

type Props = {
  /** 실패한 조회의 refetch. */
  onRetry: () => void;
  /** 실패 뒤 다시 받는 중 — 같은 버튼의 문구만 바꿔 잠근다(누른 버튼의 포커스가 남게, #1756). */
  isRetrying: boolean;
  /** 실패 문구의 id — 실패한 곳이 여럿이면 '다시 시도'도 여럿이라, 버튼만 훑어도 어느 것인지 들리게 설명으로 잇는다. */
  describedBy: string;
  className?: string;
};

/** 불러오기 실패 문구 옆의 '다시 시도' 버튼 — 다시 받는 동안 잠그는 규칙은 ListLoadError 의 버튼과 같다. 모바일은 누르는 높이 44px 를 채운다. */
export function RetryButton({ onRetry, isRetrying, describedBy, className }: Props) {
  return (
    // 다시 받는 동안에도 같은 버튼 노드를 둔다 — disabled 는 포커스를 떨어뜨리므로 aria-disabled 로 잠근다. 누름을 무시하는 건
    // aria-disabled 의 뜻(누를 수 없음)과 맞추려는 것이다(데이터 없는 재요청은 TanStack 이 진행 중 요청으로 합쳐 요청은 늘지 않는다).
    <button
      type="button"
      onClick={() => {
        if (!isRetrying) onRetry();
      }}
      aria-disabled={isRetrying || undefined}
      aria-describedby={describedBy}
      className={cn('btn btn-secondary btn-sm max-md:min-h-11', className)}
    >
      {isRetrying ? '다시 불러오는 중' : '다시 시도'}
    </button>
  );
}
