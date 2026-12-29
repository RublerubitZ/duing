'use client';

import { formatDateTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { RoundActionItem, RoundActionSheet } from './RoundActionSheet';
import { pendingResponseCount } from './RoundCountCards';

type Props = {
  detail: InterviewRoundDetail;
  remindPending: boolean;
  onRemind: () => void;
  onExtendDeadline: () => void;
  onCancelRound: () => void;
  onClose: () => void;
};

/** 모바일 아래 고정 바의 ⋯ 시트 — 데스크탑 맨 아래 동작 막대와 같은 일(재알림·마감 연장은 수집 중에만). */
export function RoundManageSheet({
  detail,
  remindPending,
  onRemind,
  onExtendDeadline,
  onCancelRound,
  onClose,
}: Props) {
  const { title, status, availabilityDeadline } = detail;
  const pendingCount = pendingResponseCount(detail);

  return (
    <RoundActionSheet title={`${title} 관리`} description="할 일을 고르세요." descriptionClassName="sr-only" onClose={onClose}>
      <div className="flex flex-col">
        {status === 'COLLECTING' && (
          <>
            <RoundActionItem
              label="재알림"
              result={
                pendingCount > 0
                  ? `아직 응답하지 않은 ${pendingCount}명에게 다시 알립니다`
                  : '모두 응답해 알릴 사람이 없습니다'
              }
              disabled={pendingCount === 0 || remindPending}
              onClick={onRemind}
            />
            <RoundActionItem
              label="마감 연장"
              result={
                availabilityDeadline
                  ? `지금 마감은 ${formatDateTimeKst(availabilityDeadline)}입니다`
                  : '가능시간 제출 마감을 뒤로 미룹니다'
              }
              onClick={onExtendDeadline}
            />
          </>
        )}
        <RoundActionItem
          label="라운드 취소"
          result="지원자는 모두 대기열로 돌아갑니다"
          danger
          onClick={onCancelRound}
        />
      </div>
    </RoundActionSheet>
  );
}
