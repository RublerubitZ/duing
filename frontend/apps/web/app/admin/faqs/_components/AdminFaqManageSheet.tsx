'use client';

import { formatDateKst } from '@duing/hooks';
import type { AdminFederationFaqSummary } from '@duing/types';
import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { toRoute } from '../../../_lib/route';
import { FILTER_DISABLED_TITLE } from '../_lib/faqListConstants';

type MoveDirection = 'up' | 'down';

type FaqOrder = {
  /** 전체 목록 — 서버가 고정한 FAQ 를 먼저, 그다음 순서대로 준다. */
  faqs: AdminFederationFaqSummary[];
  isFiltered: boolean;
  /** 순서를 보내는 중이거나 전체 목록을 다시 받는 중 — 옛 순서로 계산하면 방금 옮긴 것이 되돌아간다. */
  isRefreshing: boolean;
  isError: boolean;
  isIncomplete: boolean;
};

type Props = {
  faq: AdminFederationFaqSummary;
  order: FaqOrder;
  /** 요청이 나가 있는 동안 — 시트가 닫히지 않고 항목이 잠긴다. */
  busy: boolean;
  /** 목록을 다시 받는 중 — 고정·공개 값이 아직 옛 값일 수 있다. */
  isListRefreshing: boolean;
  errorMessage: string | null;
  /** 방금 옮긴 자리(1부터) — 화면낭독기에 알린다. */
  movedPosition: number | null;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onMove: (direction: MoveDirection) => void;
  onToggle: (field: 'pinned' | 'published') => void;
  onDelete: () => void;
};

/** 모바일 FAQ 목록의 ⋯ 가 여는 관리 시트 — 위로·아래로는 여러 칸을 이어서 옮기도록 시트를 닫지 않는다. */
export function AdminFaqManageSheet({
  faq,
  order,
  busy,
  isListRefreshing,
  errorMessage,
  movedPosition,
  onClose,
  onCloseAutoFocus,
  onMove,
  onToggle,
  onDelete,
}: Props) {
  const index = order.faqs.findIndex((each) => each.id === faq.id);
  const renderMoveItem = (direction: MoveDirection) => {
    const blockedReason = moveBlockedReason(faq, index, direction, order);
    return (
      <ActionItem
        label={direction === 'up' ? '위로 이동' : '아래로 이동'}
        result={blockedReason ?? `지금 ${index + 1}번째 · 한 칸 ${direction === 'up' ? '위로' : '아래로'} 옮깁니다`}
        locked={busy || blockedReason !== null}
        onClick={() => onMove(direction)}
      />
    );
  };
  const renderToggleItem = (field: 'pinned' | 'published', label: string, result: string) => (
    <ActionItem
      label={label}
      result={isListRefreshing ? '목록을 다시 불러오는 중이에요' : result}
      locked={busy || isListRefreshing}
      onClick={() => onToggle(field)}
    />
  );
  const editItem = { label: '수정', result: '질문, 답변, 카테고리를 바꿉니다' };

  return (
    <ActionSheet
      title={faq.question}
      description={`도움됐어요 ${faq.helpfulCount} · 아쉬워요 ${faq.notHelpfulCount} · ${formatDateKst(faq.updatedAt)} 수정`}
      busy={busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {errorMessage && (
        <p role="alert" className="break-keep rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep [overflow-wrap:anywhere]">
          {errorMessage}
        </p>
      )}
      <div className="flex flex-col">
        {/* 링크는 잠글 수 없다 — 바꾸는 중에 수정 화면으로 가면 옛 값으로 폼이 열려, 처리하는 동안만 잠긴 버튼으로 둔다. */}
        {busy ? (
          <ActionItem {...editItem} locked onClick={() => {}} />
        ) : (
          <ActionItem {...editItem} href={toRoute(`/admin/faqs/${faq.id}/edit`)} />
        )}
        {renderMoveItem('up')}
        {renderMoveItem('down')}
        {faq.pinned
          ? renderToggleItem('pinned', '고정 해제', '맨 위에서 내려 원래 순서에 둡니다')
          : renderToggleItem('pinned', '고정', '목록 맨 위에 둡니다')}
        {faq.published
          ? renderToggleItem('published', '비공개 전환', '사용자 화면에서 사라집니다')
          : renderToggleItem('published', '공개 전환', '사용자 화면에 보입니다')}
        <ActionItem danger label="삭제" result="한 번 더 확인합니다" locked={busy} onClick={onDelete} />
      </div>
      <span role="status" className="sr-only">
        {movedPosition !== null && `${movedPosition}번째로 옮겼어요`}
      </span>
    </ActionSheet>
  );
}

/** 순서를 옮길 수 없는 까닭 — 옮길 수 있으면 null. */
function moveBlockedReason(
  faq: AdminFederationFaqSummary,
  index: number,
  direction: MoveDirection,
  order: FaqOrder,
): string | null {
  if (order.isFiltered) return FILTER_DISABLED_TITLE;
  if (order.isRefreshing) return '순서를 불러오는 중이에요';
  if (order.isError) return '순서를 불러오지 못했어요';
  if (order.isIncomplete) return 'FAQ가 많아 여기서는 순서를 바꿀 수 없어요';
  if (index === -1) return '순서를 불러오지 못했어요';
  const neighbor = order.faqs[direction === 'up' ? index - 1 : index + 1];
  if (!neighbor) return direction === 'up' ? '맨 위예요' : '맨 아래예요';
  // 서버가 고정한 FAQ 를 늘 먼저 두므로, 고정 여부가 다른 이웃과는 맞바꿔도 자리가 그대로다.
  if (neighbor.pinned !== faq.pinned) {
    return direction === 'up' ? '고정한 FAQ 바로 아래예요' : '고정한 FAQ 중 맨 아래예요';
  }
  return null;
}
