'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';

import { ApiError, httpFallbackMessage } from '@duing/api';
import {
  clubRegistrationQueryKeys,
  useCancelClubRegistrationMutation,
  useMyClubRegistrationDetailsQuery,
} from '@duing/hooks';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useOptionalToast } from '@/app/_components/toast/ToastProvider';
import { toRoute } from '@/app/_lib/route';
import { clubCategoryLabel } from '@/app/clubs/[clubId]/_lib/clubCategoryLabel';
import { RegistrationPreviewCard } from '../_components/RegistrationPreviewCard';
import { RegistrationStatusCard } from '../_components/RegistrationStatusCard';
import { reapplyNote } from '../_lib/registrationPrefill';
import { detailToPreviewClub } from '../_lib/registrationPreview';
import type { MyClubRegistrationDetail, MyClubRegistrationSummary } from '@duing/types';

type Props = {
  summary: MyClubRegistrationSummary;
  /** 취소가 끝나 화면이 신청서로 바뀔 때 — 페이지가 맨 위로 올리고 제목에 포커스를 둔다. */
  onCancelled: () => void;
  /** 반려 — 제출 내용으로 채운 신청서를 연다. */
  onReapply: (detail: MyClubRegistrationDetail) => void;
  /** 승인·운영 중단 — 다른 동아리를 빈 신청서로 연다. */
  onStartNew: () => void;
};

const CANCEL_FAILED_MESSAGE = '신청을 취소하지 못했어요. 잠시 후 다시 시도해 주세요.';

function rosterStateOf(detail: MyClubRegistrationDetail): string {
  if (detail.purged) return '보관 기간이 지나 파기됐어요';
  if (detail.detailsUnavailable) return '지금은 불러올 수 없어요';
  return `${detail.members?.length ?? 0}명 보관 중`;
}

function SubmittedOverview({ detail }: { detail: MyClubRegistrationDetail }) {
  return (
    <div className="grid gap-4 pt-2 md:grid-cols-[minmax(0,1fr)_280px]">
      <dl className="grid h-fit grid-cols-[5rem_minmax(0,1fr)] gap-y-1.5 text-sm">
        <dt className="text-charcoal-3">카테고리</dt>
        <dd className="text-charcoal">{clubCategoryLabel(detail.category)}</dd>
        <dt className="text-charcoal-3">회원</dt>
        <dd className="tabular-nums text-charcoal">{detail.memberCount}명</dd>
        {detail.centralClub && (
          <>
            <dt className="text-charcoal-3">명단</dt>
            <dd className="text-charcoal">{rosterStateOf(detail)}</dd>
          </>
        )}
      </dl>
      <RegistrationPreviewCard club={detailToPreviewClub(detail)} />
    </div>
  );
}

export function RegistrationStatusContainer({ summary, onCancelled, onReapply, onStartNew }: Props) {
  const isRejected = summary.status === 'REJECTED';
  const cancel = useCancelClubRegistrationMutation();
  // 명단을 복호화하는 상세 조회는 반려 현황('다시 신청')에서만 부른다 — 심사 중·승인·운영 중단은 요약만 쓴다(개인정보 최소화).
  // 취소를 누른 뒤로는 끈다 — 성공하면 훅이 상세 캐시를 지우는데, 현황이 사라지기 전 다시 그려질 때 켜진 조회가 그 캐시를 다시 받는다.
  // 실패해도 받아 둔 내용은 그대로 남아(꺼도 data 는 유지된다) 다시 복호화할 까닭이 없다.
  const detailsQuery = useMyClubRegistrationDetailsQuery(isRejected && cancel.isIdle);
  const queryClient = useQueryClient();
  const addToast = useOptionalToast();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  // 확인 버튼의 disabled 는 한 태스크 뒤에 걸린다 — 같은 틱의 두 번째 누름을 막는다(신청서 제출과 같다).
  const cancellingRef = useRef(false);
  // 취소가 끝났는가 — 확인 창 닫힘 포커스 복귀를 페이지 제목 이동으로 바꾼다.
  const cancelledRef = useRef(false);
  // 요약과 상세가 같은 신청을 가리킬 때만 쓴다 — 그 사이 새 신청·취소로 두 응답이 어긋나면 다른 신청의 명단을 보이지 않는다.
  const fetchedDetail = detailsQuery.data ?? null;
  const detail =
    isRejected && fetchedDetail !== null && fetchedDetail.registrationId === summary.registrationId ? fetchedDetail : null;
  // 한 번이라도 답(빈 값·다른 신청·오류)을 받은 뒤에만 알린다. 받아 둔 데이터 없이 다시 받으면 status 가 pending 으로 돌아가므로
  // isPending 으로 가르면 '다시 시도'를 누르는 순간 안내가 통째로 사라져 포커스가 body 로 빠진다 — isFetched 는 다시 받는 동안에도 남는다.
  const detailUnavailable = isRejected && detail === null && detailsQuery.isFetched;
  const canCancel = summary.status === 'PENDING_APPROVAL' || isRejected;

  // 상세가 없거나 다른 신청을 가리키면 요약이 낡았을 수 있다 — 상세만 다시 받으면 낡은 요약이 그대로 남아,
  // '신청 취소'가 화면에 보이는 것과 다른 신청을 취소할 수 있다. 요약도 함께 다시 받는다.
  function retryDetails() {
    void queryClient.invalidateQueries({ queryKey: clubRegistrationQueryKeys.mine });
    void detailsQuery.refetch();
  }

  function finishCancelled() {
    cancelledRef.current = true;
    setCancelOpen(false);
    addToast?.('등록 신청을 취소했어요');
  }

  async function cancelRegistration() {
    if (cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelError(null);
    try {
      // 훅이 요약 재조회까지 기다린다 — 끝나면 요약이 비어 페이지가 신청서로 바뀐다.
      await cancel.mutateAsync();
      finishCancelled();
    } catch (cancelFailure) {
      // 404 = 이미 취소됐거나 정리된 신청 — 결과(신청 없음)가 같아 취소된 것으로 본다. 오류로 두면 요약이 비며 현황이 사라져 문구도 포커스도 잃는다.
      if (cancelFailure instanceof ApiError && cancelFailure.status === 404) {
        finishCancelled();
        return;
      }
      // 서버 사유·연결 안내(ApiError)만 그대로 보인다 — 합성 문구('요청 실패 (500)')와 ApiError 가 아닌 예외의 원문은 사유가 아니다.
      setCancelError(
        cancelFailure instanceof ApiError &&
          cancelFailure.message &&
          cancelFailure.message !== httpFallbackMessage(cancelFailure.status)
          ? cancelFailure.message
          : CANCEL_FAILED_MESSAGE,
      );
    } finally {
      cancellingRef.current = false;
    }
  }

  return (
    <>
      <RegistrationStatusCard summary={summary}>
        {detail !== null && <SubmittedOverview detail={detail} />}
        {detailUnavailable && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-charcoal-2">
            제출한 내용을 불러오지 못했어요.
            {/* 연타가 진행 중 요청을 취소·재시작하지 않게 받는 동안 잠근다(다른 목록 화면과 같은 규칙). */}
            <button
              type="button"
              onClick={retryDetails}
              disabled={detailsQuery.isFetching}
              className="btn btn-ghost btn-sm min-h-11"
            >
              {detailsQuery.isFetching ? '다시 불러오는 중…' : '다시 시도'}
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {isRejected && (
            <button
              type="button"
              disabled={detail === null}
              onClick={() => {
                if (detail !== null) onReapply(detail);
              }}
              className="btn btn-primary min-h-11"
            >
              고쳐서 다시 신청
            </button>
          )}
          {(summary.status === 'ACTIVE' || summary.status === 'INACTIVE') && (
            <button type="button" onClick={onStartNew} className="btn btn-ghost min-h-11">
              다른 동아리 신청
            </button>
          )}
          {summary.status === 'ACTIVE' && (
            <>
              <Link href={toRoute(`/clubs/${summary.clubId}`)} className="btn btn-primary min-h-11">
                동아리 페이지
              </Link>
              <Link href={toRoute(`/manage/clubs/${summary.clubId}`)} className="btn btn-secondary min-h-11">
                운영진 콘솔
              </Link>
            </>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setCancelOpen(true);
              }}
              className="btn btn-danger-quiet min-h-11"
            >
              신청 취소
            </button>
          )}
        </div>
        {isRejected && detail !== null && (
          <p className="break-keep text-xs text-charcoal-3">{reapplyNote(detail)}</p>
        )}
      </RegistrationStatusCard>

      {/* 확인 창은 닫히며(또는 현황이 통째로 사라지며) setTimeout 뒤에 '신청 취소' 버튼으로 포커스를 돌린다 — 그 버튼은 곧 없어지므로
          취소가 끝났으면 기본 복귀를 막고 페이지 제목으로 보낸다(현황이 먼저 사라져도 이 콜백은 불린다).
          취소가 거절됐어도(409) 다시 받은 요약이 승인으로 바뀌어 더는 취소할 수 없으면 그 버튼이 이미 없다 — 같은 길로 보낸다
          (그때 요약 재조회는 성공했으므로 onCancelled 의 '실패한 요약 비우기'는 아무것도 하지 않는다). */}
      <ConfirmDialog
        open={cancelOpen}
        title="등록 신청을 취소할까요?"
        description="취소하면 되돌릴 수 없어요. 신청한 동아리 이름은 다시 쓸 수 있게 돼요."
        confirmLabel="신청 취소"
        isPending={cancel.isPending}
        busyLabel="등록 신청 취소 중"
        errorMessage={cancelError}
        onCloseAutoFocus={(event) => {
          if (!cancelledRef.current && canCancel) return;
          cancelledRef.current = false;
          event.preventDefault();
          onCancelled();
        }}
        onConfirm={cancelRegistration}
        onCancel={() => setCancelOpen(false)}
      />
    </>
  );
}
