'use client';

import { formatDateTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';

import { cancelNoticeCount, remindableCount } from '../_lib/roundProgress';

type Props = {
  detail: InterviewRoundDetail;
  onExtendDeadline: () => void;
  onAutoAssign: () => void;
  onCancelRound: () => void;
  onClose: () => void;
};

/** 모바일 아래 고정 바의 ⋯ 시트 — 아래 바의 주 버튼이 맡지 않은 일. 다시 알리기는 할 수 있으면 주 버튼이라, 여기서는 할 수 없는 까닭만 적는다. */
export function RoundManageSheet({
  detail,
  onExtendDeadline,
  onAutoAssign,
  onCancelRound,
  onClose,
}: Props) {
  const { title, status, availabilityDeadline } = detail;
  const canRemind = remindableCount(detail) > 0;
  const noticeCount = cancelNoticeCount(detail);

  return (
    <ActionSheet title={`${title} 관리`} description="할 일을 고르세요." descriptionClassName="sr-only" onClose={onClose}>
      <div className="flex flex-col">
        {status === 'COLLECTING' && (
          <>
            {!canRemind && (
              <ActionItem
                label="다시 알리기"
                result={
                  detail.counts.invitedCount > 0
                    ? '마감이 지나 답할 수 없습니다. 마감을 늘리면서 알려 주세요'
                    : '모두 응답해 알릴 사람이 없습니다'
                }
                disabled
                onClick={() => {}}
              />
            )}
            <ActionItem
              label="마감 연장"
              result={
                availabilityDeadline
                  ? `지금 마감은 ${formatDateTimeKst(availabilityDeadline)}입니다`
                  : '가능시간 제출 마감을 뒤로 미룹니다'
              }
              onClick={onExtendDeadline}
            />
            {canRemind && (
              <ActionItem
                label="응답 그만 받고 시간 정하기"
                result="지금까지 온 답으로 면접 시간을 정합니다"
                onClick={onAutoAssign}
              />
            )}
          </>
        )}
        <ActionItem
          label="라운드 취소"
          result={
            noticeCount > 0
              ? `${noticeCount}명에게 취소되었다는 알림이 가고, 모두 대기열로 돌아갑니다`
              : '지원자는 모두 대기열로 돌아갑니다'
          }
          danger
          onClick={onCancelRound}
        />
      </div>
    </ActionSheet>
  );
}
