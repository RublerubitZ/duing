'use client';

import { useId } from 'react';
import { Info } from 'lucide-react';

import { RetryButton } from './RetryButton';

type Props = {
  /** 무엇을 못 불러왔는지 — 해요체("…을 불러오지 못했어요."). description 과 함께면 제목이라 마침표를 뺀다. */
  message: string;
  /** 문구 아래 한 줄 더 — 있으면 안내 아이콘을 얹고 문구를 제목처럼 굵게 그린다. */
  description?: string;
  /** 그 목록 쿼리의 refetch. */
  onRetry: () => void;
  /**
   * 실패 뒤 다시 받는 중 — 상자를 그대로 두고 같은 버튼의 문구만 바꿔 잠근다(누른 버튼의 포커스가 남게, #1756).
   */
  isRetrying?: boolean;
};

/**
 * 첫 조회가 실패해 받은 목록이 없는 자리 — 거짓 빈 안내("…없어요") 대신 그린다(#1579).
 * 라이브 영역 역할(alert·status)은 주지 않는다 — 사용자 행동에 대한 응답이 아니라 화면 상태다(#1549 의 /me/applications 오류 상자와 같음).
 */
export function ListLoadError({ message, description, onRetry, isRetrying = false }: Props) {
  const messageId = useId();

  return (
    <div className="bg-paper forced-colors:border rounded-lg px-8 py-12 text-center text-charcoal-3 text-sm">
      {description && <Info size={26} aria-hidden className="mx-auto mb-2 text-charcoal-2" />}
      <p id={messageId} className={description && 'text-[15.5px] font-bold text-ink-deep'}>{message}</p>
      {description && <p className="mt-1.5 leading-relaxed">{description}</p>}
      <RetryButton onRetry={onRetry} isRetrying={isRetrying} describedBy={messageId} className="mt-3" />
    </div>
  );
}
