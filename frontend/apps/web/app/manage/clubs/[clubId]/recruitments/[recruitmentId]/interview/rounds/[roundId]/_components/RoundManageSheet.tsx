'use client';

import { formatDateTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { ActionItem, ActionSheet } from '@/app/_components/ActionSheet';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';

import { cancelNoticeCount } from '../_lib/roundProgress';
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
  const noticeCount = cancelNoticeCount(detail);

  return (
    <ActionSheet title={`${title} 관리`} description="할 일을 고르세요." descriptionClassName="sr-only" onClose={onClose}>
      {/* 시트를 연 사이 수집이 시작되면 [라운드 취소] 자리에 바로 알림이 나가는 [재알림]이 온다 — 직후의 누름을 삼킨다. */}
      <DoubleTapGuard key={status} />
      <div className="flex flex-col">
        {status === 'COLLECTING' && (
          <>
            <ActionItem
              label="재알림"
              result={
                pendingCount > 0
                  ? `아직 응답하지 않은 ${pendingCount}명에게 다시 알립니다`
                  : '모두 응답해 알릴 사람이 없습니다'
              }
              disabled={pendingCount === 0 || remindPending}
              onClick={onRemind}
            />
            <ActionItem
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
