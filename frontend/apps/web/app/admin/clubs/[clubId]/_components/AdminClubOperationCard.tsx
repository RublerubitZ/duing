'use client';

import { useRef, useState } from 'react';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { ApiError } from '@duing/api';
import { adminQueryKeys, useUpdateClubStatusMutation } from '@duing/hooks';
import type { AdminClubRegistration, ClubDetail } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

import { AdminClubStatusChangeDialog } from '../../_components/AdminClubStatusChangeDialog';
import { STATUS_ACTIONS, type StatusAction } from '../../_lib/clubStatus';
import { REGISTRATION_HEADING_ID } from './AdminClubRegistrationSection';

type Props = {
  club: ClubDetail;
  registrationQuery: UseQueryResult<AdminClubRegistration | null, unknown>;
  /** 상세를 다시 받는 중이거나 받지 못했다 — 보이는 상태가 낡았을 수 있어 버튼을 잠근다. */
  isClubStale: boolean;
};

const HEADING_ID = 'admin-club-operation-heading';
// 실패가 '그사이 상태가 바뀐 것'일 수 있는 응답 — 삭제됨·전이 거절·잠금 충돌. 신청 자료 구역과 같은 기준이다.
const STALE_CLUB_STATUSES = [400, 404, 409];

/** 동아리 상세의 '운영 상태'(모바일 전용) — 목록에만 있던 승인·중단·재활성·재심사를 여기서도 한다. */
export function AdminClubOperationCard({ club, registrationQuery, isClubStale }: Props) {
  const queryClient = useQueryClient();
  const statusMutation = useUpdateClubStatusMutation();
  const [pendingAction, setPendingAction] = useState<StatusAction | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 확정 연타 동기 가드 — isPending 은 렌더 값이라 같은 틱의 두 번째 클릭을 못 막는다(목록 화면과 같은 방식).
  const isConfirmSubmittingRef = useRef(false);
  // 방금 확정한 상태 — 창이 닫힐 때 초점 자리를 정한다. 닫힘 처리가 마지막 렌더의 함수로 불려 ref 로 둔다.
  const decidedStatusRef = useRef<StatusAction['nextStatus'] | null>(null);
  const isBelowMd = useIsBelowMd();

  // 승인 대기는 학생 신청이 아닌 것이 확인된 뒤에만 여기서 처리한다 — 학생 신청은 위 '신청 자료'가 맡고, 받는 중·오류면 아직 모른다.
  const isReviewedElsewhere =
    club.status === 'PENDING_APPROVAL' && !(registrationQuery.isSuccess && registrationQuery.data === null);
  // 학생 신청이 아니었는데 다시 받지 못했다 — '신청 자료' 구역은 그릴 것이 없어 조용하므로 여기서 알린다.
  const isRegistrationUnconfirmed =
    club.status === 'PENDING_APPROVAL' && registrationQuery.isError && registrationQuery.data === null;
  // 거절 → 승인 순서로 뒤집는다(목록의 승인 상자·신청 자료와 같다).
  const actions = isReviewedElsewhere ? [] : [...STATUS_ACTIONS[club.status]].reverse();
  // 연 창은 남긴다 — 휴대폰을 돌려 폭이 넓어지거나 다시 받은 상태가 바뀌어도 적던 사유와 실패 까닭이 말없이 사라지지 않게.
  if ((!isBelowMd || (actions.length === 0 && !isRegistrationUnconfirmed)) && pendingAction === null) return null;

  function handleConfirm(rejectionReason?: string) {
    if (!pendingAction || isConfirmSubmittingRef.current) return;
    const nextStatus = pendingAction.nextStatus;
    isConfirmSubmittingRef.current = true;
    setDialogError(null);
    statusMutation.mutate(
      {
        clubId: club.id,
        payload: { status: nextStatus, ...(rejectionReason !== undefined && { rejectionReason }) },
      },
      {
        onSuccess: () => {
          decidedStatusRef.current = nextStatus;
          setPendingAction(null);
        },
        onError: (mutationError) => {
          setDialogError(mutationError instanceof ApiError ? mutationError.message : '상태 변경에 실패했습니다.');
          if (mutationError instanceof ApiError && STALE_CLUB_STATUSES.includes(mutationError.status)) {
            void queryClient.invalidateQueries({ queryKey: adminQueryKeys.clubsAll });
            void queryClient.invalidateQueries({ queryKey: adminQueryKeys.pendingCounts() });
          }
        },
        onSettled: () => {
          isConfirmSubmittingRef.current = false;
        },
      },
    );
  }

  /** 누른 버튼은 상태가 바뀌며 사라져 제목으로 보낸다. 학생 신청을 재심사로 돌리면 이 카드도 사라지므로 '신청 자료' 제목으로 보낸다. */
  function handleCloseAutoFocus(event: Event) {
    if (decidedStatusRef.current === null) return;
    event.preventDefault();
    const losesCard = decidedStatusRef.current === 'PENDING_APPROVAL' && registrationQuery.data;
    const heading = losesCard ? document.getElementById(REGISTRATION_HEADING_ID) : headingRef.current;
    heading?.focus({ preventScroll: true });
  }

  return (
    <section aria-labelledby={HEADING_ID} className="rounded-lg bg-white p-5 forced-colors:border md:hidden">
      <h2 ref={headingRef} id={HEADING_ID} tabIndex={-1} className="text-[15px] font-semibold text-ink outline-none">
        운영 상태
      </h2>
      {isRegistrationUnconfirmed && (
        <div role="alert" className="mt-1.5 text-[13px] text-coral-deep">
          <p>신청 자료를 확인하지 못해 승인·거절을 할 수 없습니다.</p>
          <button
            type="button"
            disabled={registrationQuery.isFetching}
            onClick={() => void registrationQuery.refetch()}
            className="btn btn-ghost btn-sm mt-1.5 min-h-11"
          >
            다시 시도
          </button>
        </div>
      )}
      <ul className="mt-1.5 space-y-1 text-[13px] text-charcoal-2">
        {actions.map((action) => (
          <li key={action.nextStatus} className="break-keep">
            <span className="font-semibold text-charcoal">{action.label}</span> · {action.result}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        {actions.map((action) => (
          <button
            key={action.nextStatus}
            type="button"
            disabled={isClubStale}
            onClick={() => {
              decidedStatusRef.current = null;
              setDialogError(null);
              setPendingAction(action);
            }}
            className={cn(
              'btn min-h-12 py-0',
              action.tone === 'danger' ? 'btn-danger-quiet flex-1 border border-danger/30' : 'btn-primary flex-[1.4]',
            )}
          >
            {action.label}
          </button>
        ))}
      </div>
      {pendingAction && (
        <AdminClubStatusChangeDialog
          club={club}
          action={pendingAction}
          isPending={statusMutation.isPending}
          errorMessage={dialogError}
          onConfirm={handleConfirm}
          onCancel={() => {
            setPendingAction(null);
            setDialogError(null);
          }}
          onCloseAutoFocus={handleCloseAutoFocus}
        />
      )}
    </section>
  );
}
