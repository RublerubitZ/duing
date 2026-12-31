'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { ApiError } from '@duing/api';
import { adminQueryKeys, formatDateTimeKst, useUpdateClubStatusMutation } from '@duing/hooks';
import { isReligionRegistration } from '@duing/schemas';
import type { AdminClubRegistration, ClubDetail } from '@duing/types';

import { CopyButton } from '@/app/_components/CopyButton';
import { cn } from '@/app/_lib/cn';
import { ClubCard } from '@/app/clubs/_components/ClubCard';
import { summaryToClub } from '@/app/clubs/_lib/clubAdapter';
import { AdminClubStatusChangeDialog } from '../../_components/AdminClubStatusChangeDialog';
import { STATUS_ACTIONS, type StatusAction } from '../../_lib/clubStatus';
import {
  BYLAWS_CHECK_LABELS,
  BYLAWS_FOLD_THRESHOLD,
  OFFICER_ROLE_LABEL,
  REQUIREMENT_RESULT_CLASS,
  REQUIREMENT_RESULT_LABEL,
  ROSTER_COLUMNS,
  advisorCell,
  bylawsMetaText,
  officerCells,
  registrationHeadlineText,
  registrationSummaryText,
  requirementLabel,
  rosterClipboardText,
} from '../_lib/clubRegistration';

type Props = {
  club: ClubDetail;
  // 오류 타입은 훅의 재시도 판정(retryUnlessStatuses)을 따라 unknown 이다 — 화면은 instanceof ApiError 로만 읽는다.
  registrationQuery: UseQueryResult<AdminClubRegistration | null, unknown>;
};

/** 구역 제목 — 운영 상태 카드가 재심사 뒤 여기로 초점을 보낸다. */
export const REGISTRATION_HEADING_ID = 'admin-club-registration-heading';

// 학생 신청용 창 설명 — STATUS_ACTIONS 의 기본 설명(거절: '동아리장은 정보를 보완해 재심사…')은 총동연이 만든 동아리 기준이라 덮는다.
// 버튼 순서는 시안대로 거절 → 승인이다 — 공용 STATUS_ACTIONS(승인 → 거절, 목록 화면이 쓴다)는 그대로 두고
// map 이 만든 사본만 뒤집는다.
const REGISTRATION_REVIEW_ACTIONS: ReadonlyArray<StatusAction> = STATUS_ACTIONS.PENDING_APPROVAL.map((statusAction) => ({
  ...statusAction,
  description:
    statusAction.nextStatus === 'REJECTED'
      ? '거절 사유는 신청자에게 그대로 보이고 계속 보관됩니다. 사람 이름은 적지 말고, 명단에 든 분은 명단 번호로 적어 주세요. 신청자는 내용을 고쳐 다시 신청할 수 있습니다.'
      : '승인하면 바로 탐색 화면에 공개되고 신청자가 운영진 콘솔을 씁니다.',
})).reverse();

/** 총동연 동아리 상세 맨 위 '신청 자료'(스펙 §8-3). 학생 신청이 아니면(null·404) 아무것도 그리지 않는다. */
export function AdminClubRegistrationSection({ club, registrationQuery }: Props) {
  const queryClient = useQueryClient();
  const statusMutation = useUpdateClubStatusMutation();
  const [pendingAction, setPendingAction] = useState<StatusAction | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  // 방금 끝낸 처리(승인 ACTIVE·거절 REJECTED) — 제목 포커스와 상태 알림에 쓴다.
  const [reviewedStatus, setReviewedStatus] = useState<StatusAction['nextStatus'] | null>(null);
  // 승인·거절이 404 로 끝났을 때(학생이 먼저 취소)의 서버 문구 — 창을 닫고, 섹션이 사라진 자리(섹션 밖)에 남긴다. 404 전용이다.
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  // 창을 연 채로 동아리가 승인 대기를 떠났다 = 다른 관리자가 먼저 처리했다. 상태 코드가 아니라 다시 받은 club.status 로 안다
  // (그때 서버 응답은 400 '허용되지 않는 상태 전이'이고, 409 는 잠금·제약 실패라 처리된 것이 없다).
  const [handledElsewhere, setHandledElsewhere] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 확정 연타 동기 가드 — isPending 은 렌더 값이라 같은 틱의 두 번째 클릭을 못 막는다(목록 화면과 같은 방식).
  const isConfirmSubmittingRef = useRef(false);
  const registration = registrationQuery.data;

  useEffect(() => {
    // 창이 빠지는 커밋 뒤에 옮긴다 — 누른 승인·거절 버튼은 섹션이 접히며 사라진다. 창 래퍼의 포커스 되돌림은 닫는 순간
    // 포커스가 이미 다른 요소에 있으면 그대로 둔다(app/_lib/overlayFocusReturn.ts).
    // 다른 관리자가 먼저 처리해 섹션이 접힐 때도 같은 이유로 제목에 둔다. 404 는 섹션이 곧 사라져 제목에 두지 않는다.
    if (reviewedStatus !== null || handledElsewhere) headingRef.current?.focus();
  }, [reviewedStatus, handledElsewhere]);

  // 실패한 승인·거절 뒤 — 그사이 다른 관리자가 처리했거나 학생이 취소했으면 동아리·신청 자료와 함께 사이드바 승인 대기 수도 낡았다.
  function refreshAfterFailedReview() {
    void queryClient.invalidateQueries({ queryKey: adminQueryKeys.clubsAll });
    void queryClient.invalidateQueries({ queryKey: adminQueryKeys.pendingCounts() });
  }

  function handleConfirm(rejectionReason?: string) {
    if (!pendingAction || isConfirmSubmittingRef.current) return;
    const nextStatus = pendingAction.nextStatus;
    setDialogError(null);
    isConfirmSubmittingRef.current = true;
    statusMutation.mutate(
      {
        clubId: club.id,
        payload: {
          status: nextStatus,
          ...(rejectionReason !== undefined && { rejectionReason }),
        },
      },
      {
        // 훅이 clubsAll 을 무효화한다 — 상세(상태)와 신청 자료가 함께 다시 와서 섹션이 접힌다.
        onSuccess: () => {
          setPendingAction(null);
          setStaleNotice(null);
          setHandledElsewhere(false);
          setReviewedStatus(nextStatus);
        },
        onError: (mutationError) => {
          // 상태 변경 훅은 성공에만 무효화한다 — 화면이 낡았을 수 있는 실패는 여기서 clubsAll 을 다시 받는다.
          // 404 = 학생이 먼저 취소해 동아리가 사라졌다. 다시 받으면 섹션이 사라져 창도 함께 빠지므로,
          // 창을 먼저 닫고 서버 문구를 섹션 밖에 남긴다.
          if (mutationError instanceof ApiError && mutationError.status === 404) {
            setPendingAction(null);
            setStaleNotice(mutationError.message);
            refreshAfterFailedReview();
            return;
          }
          setDialogError(mutationError instanceof ApiError ? mutationError.message : '상태 변경에 실패했습니다.');
          // 400 = 전이 거절(다른 관리자가 먼저 처리 — InvalidClubStatusTransitionException), 409 = 잠금·제약 실패.
          // 창과 서버 문구(거절이면 적던 사유도)는 그대로 두고 다시 받는다. 정말 이미 처리됐으면 다시 받은 상태가
          // 승인 대기가 아니라 섹션이 접히고, 아래 effect 가 '이미 처리된 신청입니다'로 바꿔 알린다.
          if (mutationError instanceof ApiError && (mutationError.status === 400 || mutationError.status === 409)) {
            refreshAfterFailedReview();
          }
        },
        onSettled: () => {
          isConfirmSubmittingRef.current = false;
        },
      },
    );
  }

  function handleCancel() {
    setPendingAction(null);
    setDialogError(null);
  }

  // 404 = 이 API 를 모르는 옛 백엔드이거나 그 사이 삭제된 동아리 — 섹션 없이 둔다(상세 조회가 따로 알린다).
  // data 보다 먼저 본다: 다시 받기가 404 로 실패해도 TanStack Query 는 직전 성공 data 를 남겨 둬서, data 만 보면
  // 학생이 취소한 신청의 낡은 명단이 화면에 남는다.
  const isGone = registrationQuery.error instanceof ApiError && registrationQuery.error.status === 404;
  const clubStatus = club.status;
  const isMutationPending = statusMutation.isPending;

  useEffect(() => {
    // 창은 심사 중 분기 안에 있어, 창을 연 채 그 분기가 사라지면(신청 자료 404·동아리가 승인 대기를 떠남) 닫힘 없이 함께 빠진다.
    // pendingAction 을 남겨 두면 나중에 섹션이 돌아오거나 다시 승인 대기가 됐을 때 창이 저절로 다시 뜨므로 비운다.
    // 내 승인·거절이 진행 중이면 판정을 미룬다 — 늦게 닿은 재조회가 내 요청의 결과(ACTIVE·REJECTED)를 먼저 보여 주면
    // '이미 처리된 신청입니다'가 잠깐 켜졌다 '승인했습니다'로 바뀐다. 요청이 끝나면(isPending 이 풀리면) 이 effect 가 다시 돈다.
    if (pendingAction === null || isMutationPending) return;
    if (isGone) {
      // 창을 연 채 신청 자료 재조회가 404 가 된 경우(409·400 뒤 다시 받기 포함) — 서버 문구 없이 섹션이 사라진다(알려진 한계 4).
      setPendingAction(null);
      setDialogError(null);
      return;
    }
    if (clubStatus !== 'PENDING_APPROVAL') {
      // 내 승인·거절이 성공했으면 onSuccess 가 pendingAction 을 먼저 비웠다 — 여기 닿는 것은 다른 관리자가 먼저 처리한 경우뿐이다.
      setHandledElsewhere(true);
      setPendingAction(null);
      setDialogError(null);
    }
  }, [clubStatus, isGone, isMutationPending, pendingAction]);

  useEffect(() => {
    // 다시 승인 대기가 되면(반려 뒤 재심사) 지난 처리 안내를 지운다 — 가리기만 하면 다음에 승인 대기를 떠날 때
    // (창을 열지 않았어도) '이미 처리된 신청입니다'가 되살아나고, 낡은 '거절했습니다'가 상태 알림에 남는다.
    if (clubStatus === 'PENDING_APPROVAL') {
      setHandledElsewhere(false);
      setReviewedStatus(null);
    }
  }, [clubStatus]);

  // null = 학생 신청이 아닌 동아리(총동연이 직접 만든 동아리) — 지금 상세 그대로 둔다.
  if (registration === null || isGone) {
    // 학생이 먼저 취소해 404 로 사라진 경우 — 섹션(명단·승인 버튼)은 접고, 서버 문구만 섹션 밖에 남긴다.
    // staleNotice 는 여기서만 그린다(섹션 안 상태 알림에는 싣지 않는다 — 같은 문구가 두 자리를 거치며 두 번 읽힐 수 있다).
    return staleNotice !== null ? (
      <p role="status" className="rounded-lg bg-white p-5 text-[13px] text-charcoal-2 forced-colors:border">
        {staleNotice}
      </p>
    ) : null;
  }
  if (registration === undefined) {
    // 조회 중에도 자리를 잡지 않는다(대부분의 동아리는 학생 신청이 아니라 빈 자리가 깜빡인다).
    if (!registrationQuery.isError) return null;
    return (
      <section aria-labelledby={REGISTRATION_HEADING_ID} className="rounded-lg bg-white p-5 forced-colors:border">
        <h2 id={REGISTRATION_HEADING_ID} className="text-[15px] font-semibold text-ink">신청 자료</h2>
        <div role="alert" className="mt-2 text-[13px] text-coral-deep">
          <p>신청 자료를 불러오지 못했습니다.</p>
          <button type="button" onClick={() => void registrationQuery.refetch()} className="btn btn-ghost btn-sm mt-1.5 max-md:min-h-11">
            다시 시도
          </button>
        </div>
      </section>
    );
  }

  const isUnderReview = club.status === 'PENDING_APPROVAL';
  return (
    <section aria-labelledby={REGISTRATION_HEADING_ID} className="space-y-4 rounded-lg bg-white p-5 forced-colors:border">
      <div className="flex flex-wrap items-center gap-2">
        {/* 승인·거절 뒤 포커스가 오는 자리 — 선례 WeeklyReviewSection 제목(tabIndex -1 + outline-none). */}
        <h2 ref={headingRef} id={REGISTRATION_HEADING_ID} tabIndex={-1} className="text-[15px] font-semibold text-ink outline-none">
          신청 자료
        </h2>
        {/* 구분 · 신청 일시 · 신청자 한 줄(시안). PC 에서는 제목 줄 오른쪽 끝, 좁은 화면에서는 제목 아래로 내려간다. */}
        {/* '학생 신청' 배지는 페이지 제목 옆에 있다(AdminClubDetailPage). */}
        <p className="break-keep text-[12px] text-charcoal-2 [overflow-wrap:anywhere] sm:ml-auto">
          {registrationHeadlineText(registration)}
        </p>
        {/* 승인·거절 결과는 접힌 요약이 눈에 보여 주므로 스크린리더에만 알린다. '이미 처리된 신청입니다'는 창이 말없이 빠진 이유라 눈에도 보인다. */}
        {/* 다시 승인 대기가 되면(반려 뒤 재심사) 숨긴다 — 위 effect 가 지우기 전 한 렌더에도 승인·거절 버튼 옆에 지난 안내가 보이지 않게. */}
        <p role="status" className={handledElsewhere && !isUnderReview ? 'w-full text-[13px] text-charcoal-2' : 'sr-only'}>
          {handledElsewhere && !isUnderReview
            ? '이미 처리된 신청입니다'
            : reviewedStatus === 'ACTIVE'
              ? '승인했습니다'
              : reviewedStatus === 'REJECTED'
                ? '거절했습니다'
                : ''}
        </p>
      </div>
      {isUnderReview ? (
        <>
          <RegistrationBody club={club} registration={registration} />
          {/* 승인·거절 — 기존 상태 변경 창을 그대로 쓴다(거절 사유 필수, 설명만 학생 신청용). 복호화 실패·파기 뒤에도 보인다(스펙 §6-2). */}
          {/* 구분선 아래 왼쪽에 안내, 오른쪽에 거절 → 승인(시안). 좁은 화면에서는 버튼이 안내 아래 오른쪽으로 내려간다. */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="break-keep text-[13px] text-charcoal-2">
              {`승인하면 바로 탐색 화면에 공개되고, ${
                registration.requester ? `${registration.requester.name} 님이` : '신청자가'
              } 운영진 콘솔을 쓸 수 있어요.`}
            </p>
            <div className="ml-auto flex gap-2 max-md:w-full max-md:[&>button]:min-h-12 max-md:[&>button]:flex-1">
              {REGISTRATION_REVIEW_ACTIONS.map((statusAction) => (
                <button
                  key={statusAction.nextStatus}
                  type="button"
                  onClick={() => {
                    setDialogError(null);
                    // 새 심사를 시작한다 — 지난 안내(404 문구·'이미 처리된 신청입니다')가 뒤에 다시 나오지 않게 지운다.
                    setStaleNotice(null);
                    setHandledElsewhere(false);
                    setPendingAction(statusAction);
                  }}
                  // 내 승인·거절이 끝나 다시 받기를 기다리는 동안은 누를 수 없다 — 다시 열린 창이 '이미 처리된 신청입니다'로
                  // 바뀌거나 두 번째 요청(400)이 나가지 않게. 재심사로 다시 승인 대기가 되면 effect 가 reviewedStatus 를 비워 풀린다.
                  disabled={reviewedStatus !== null}
                  className={statusAction.tone === 'danger' ? 'btn btn-sm btn-danger' : 'btn btn-primary btn-sm'}
                >
                  {statusAction.label}
                </button>
              ))}
            </div>
          </div>
          {pendingAction && (
            <AdminClubStatusChangeDialog
              club={club}
              action={pendingAction}
              isPending={statusMutation.isPending}
              errorMessage={dialogError}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
            />
          )}
        </>
      ) : (
        // 승인·반려 뒤에는 접어 둔다 — 요약 줄에 처리일·결과와 파기 예정일(파기 뒤에는 파기 사실)을 보인다.
        <details>
          <summary className="cursor-pointer text-[13px] text-charcoal-2 hover:text-ink max-md:py-3.5">
            {registrationSummaryText(registration, club.status)}
          </summary>
          <div className="mt-4">
            <RegistrationBody club={club} registration={registration} />
          </div>
        </details>
      )}
    </section>
  );
}

// 요건 점검 목록의 이름(aria-labelledby)이 가리키는 제목.
const REQUIREMENT_CHECKS_TITLE_ID = 'admin-club-registration-requirement-checks-title';

// 미리보기 라벨 — 탐색 화면에 실제로 보이는 것은 운영 중(ACTIVE)뿐이다. 거절은 재심사 뒤 승인되면, 운영 중단은 재활성하면 보인다.
const PREVIEW_LABEL: Record<ClubDetail['status'], string> = {
  PENDING_APPROVAL: '승인되면 탐색 화면에 이렇게 보여요',
  REJECTED: '승인되면 탐색 화면에 이렇게 보여요',
  ACTIVE: '탐색 화면에 이렇게 보여요',
  INACTIVE: '재활성하면 탐색 화면에 이렇게 보여요',
};

const REGISTRATION_ALERT_CLASS = 'rounded-md bg-coral/10 px-3 py-2 text-[13px] text-coral-deep';

function RegistrationBody({ club, registration }: { club: ClubDetail; registration: AdminClubRegistration }) {
  const advisor = advisorCell(registration);
  const isUnderReview = club.status === 'PENDING_APPROVAL';
  // 총동연이 접수 뒤 분과·카테고리를 바꿀 수 있어 지금 동아리 값으로 본다. 중앙 여부만 신청 값이다 — 명단을 받았는지를 가른다.
  const isReligionNow = isReligionRegistration({
    centralClub: registration.centralClub,
    category: club.category,
    division: club.division ?? '',
  });
  return (
    <div className="space-y-5">
      {/* grid-cols-1 = minmax(0,1fr) — 없으면 줄바꿈하지 않는 미리보기 카드의 이름이 모바일에서 칸을 상자 밖까지 넓힌다. */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 id={REQUIREMENT_CHECKS_TITLE_ID} className="text-[13px] font-semibold text-ink">요건 점검</h3>
            {/* 가득 찬 행 — 왼쪽에 요건과 신청 값, 오른쪽에 결과(시안). */}
            <ul aria-labelledby={REQUIREMENT_CHECKS_TITLE_ID} className="space-y-1.5">
              {registration.requirementChecks.map((check) => (
                <li
                  key={check.key}
                  className="flex items-center justify-between gap-3 rounded-md bg-graysoft px-3 py-2 text-[13px] text-charcoal"
                >
                  <span className="min-w-0 break-keep">{requirementLabel(check.key, registration) ?? check.key}</span>
                  <span
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                      REQUIREMENT_RESULT_CLASS[check.result],
                    )}
                  >
                    {/* 체크 표시는 장식이다 — 결과는 글자('충족')가 말한다. */}
                    {check.result === 'MET' ? <span aria-hidden="true">✓ </span> : null}
                    {REQUIREMENT_RESULT_LABEL[check.result] ?? check.result}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* 임원·지도교수 — 시안의 4칸 상자. 단과대는 회장(신청자)·지도교수 2칸이다. */}
          <div role="group" aria-label="임원·지도교수" className="rounded-lg border border-line p-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
              {officerCells(registration).map((cell) => (
                <InfoItem key={cell.label} label={cell.label} value={cell.value} />
              ))}
              <div>
                <dt className="text-[11px] font-semibold text-charcoal-3">지도교수</dt>
                <dd className="break-keep text-charcoal [overflow-wrap:anywhere]">{advisor.name}</dd>
                {advisor.note !== null ? (
                  <dd className="break-keep text-[12px] text-charcoal-2 [overflow-wrap:anywhere]">{advisor.note}</dd>
                ) : null}
              </div>
            </dl>
          </div>

          {/* 시안에는 없지만 스펙 §8-3 이 요구한다 — 동의 시각과 처리 시각. */}
          {/* 처리 시각 = 승인 대기를 떠난 시각(승인·반려). 재심사로 다시 승인 대기면 서버가 지워 '심사 전'이다. */}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <InfoItem label="동의 시각" value={formatDateTimeKst(registration.consentedAt)} />
            <InfoItem
              label="처리 시각"
              value={registration.reviewedAt ? formatDateTimeKst(registration.reviewedAt) : '심사 전'}
            />
            {registration.centralClub && registration.sensitiveConsent === true ? (
              <InfoItem label="종교 명단 별도 동의" value="받음" />
            ) : null}
          </dl>
          {/* 파기 뒤에는 확인할 명단이 없다. 심사가 끝난 뒤에는 사실만 남기고, 끼어들어 읽히는 alert 도 아니다. */}
          {isReligionNow && registration.sensitiveConsent === false && !registration.purged ? (
            <p role={isUnderReview ? 'alert' : undefined} className={REGISTRATION_ALERT_CLASS}>
              지금 분과·카테고리는 종교인데, 신청할 때 명단의 종교 정보 별도 동의를 받지 않았습니다.
              {isUnderReview ? ' 승인하기 전에 신청자가 명단의 모든 분에게 따로 동의를 받았는지 확인해 주세요.' : null}
            </p>
          ) : null}
        </div>
        {/* 장식 미리보기 — 같은 내용을 위 항목과 기본 정보가 글로 준다. 승인 시점의 현재 동아리 정보로 그린다(가정 A6). */}
        {/* 라벨도 함께 숨긴다 — 라벨만 읽히면 스크린리더에는 뒤따르는 내용이 없는 제목이 된다. */}
        <div aria-hidden="true">
          <p className="mb-2 text-[11px] font-semibold text-charcoal-3">{PREVIEW_LABEL[club.status]}</p>
          <ClubCard club={summaryToClub({ ...club, activeRecruitment: null })} preview />
        </div>
      </div>

      <RegistrationBylaws registration={registration} />
      {/* 명단 오류 안내는 심사 중일 때만 승인·거절 버튼을 말한다 — 심사가 끝난 뒤(접힌 본문)에는 버튼이 없다. */}
      <RegistrationRoster registration={registration} isUnderReview={isUnderReview} />
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold text-charcoal-3">{label}</dt>
      {/* 띄어쓰기 없는 긴 값(지도교수 소속 100자)이 옆 칸으로 넘치지 않게 한다. */}
      <dd className="break-keep text-charcoal [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

// '전체 보기' 버튼(aria-controls)이 가리키는 회칙 본문.
const BYLAWS_BODY_ID = 'admin-club-registration-bylaws-body';

function RegistrationBylaws({ registration }: { registration: AdminClubRegistration }) {
  const bylawsText = registration.bylawsText;
  // 긴 회칙은 앞부분만 보이고 '전체 보기'로 편다 — 명단이 화면 아래로 멀리 밀리지 않게.
  const isFoldable = bylawsText !== null && bylawsText.length > BYLAWS_FOLD_THRESHOLD;
  const [isExpanded, setIsExpanded] = useState(false);
  const coversAllItems = BYLAWS_CHECK_LABELS.every(({ field }) => registration[field]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <h3 className="text-[13px] font-semibold text-ink">회칙</h3>
        <p className="text-[12px] text-charcoal-2">{`· ${bylawsMetaText(registration)}`}</p>
        {isFoldable ? (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={BYLAWS_BODY_ID}
            // 보이는 글자는 시안대로 '전체 보기' — 접근 이름에는 무엇을 펴는지 붙인다(보이는 글자를 포함한다).
            aria-label={isExpanded ? '회칙 접기' : '회칙 전체 보기'}
            onClick={() => setIsExpanded((wasExpanded) => !wasExpanded)}
            className="btn btn-ghost btn-sm ml-auto max-md:min-h-11"
          >
            {isExpanded ? '접기' : '전체 보기'}
          </button>
        ) : null}
      </div>
      {/* 3항목을 다 체크하지 않았으면 어느 항목이 빠졌는지 그대로 보인다(시안은 다 체크한 경우만 그렸다). */}
      {coversAllItems ? null : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-charcoal-2">
          {BYLAWS_CHECK_LABELS.map(({ field, label }) => (
            <li key={field}>{`${label}: ${registration[field] ? '포함 확인' : '확인 안 함'}`}</li>
          ))}
        </ul>
      )}
      {bylawsText === null ? (
        <p className="text-[13px] text-charcoal-3">회칙을 내지 않았습니다.</p>
      ) : (
        // 회칙은 학생이 붙여 넣은 일반 텍스트다 — HTML 로 해석하지 않고 줄바꿈만 살린다(스펙 §8-3).
        // 접힌 동안은 보이는 줄 수만 자른다 — 같은 글을 미리보기용으로 한 번 더 그리지 않는다
        // (요약에 본문을 한 번 더 넣으면 스크린리더가 회칙 전체를 버튼 이름으로 읽는다).
        // 바탕·padding 은 바깥 상자에 둔다 — 줄 자르기(line-clamp)와 같은 요소에 padding 이 있으면 아래 padding 안에
        // 잘린 다음 줄이 비칠 수 있다.
        <div className="rounded-md bg-graysoft px-3 py-2">
          <p
            id={BYLAWS_BODY_ID}
            className={cn(
              'whitespace-pre-wrap break-words text-[13px] text-charcoal',
              isFoldable && !isExpanded && 'line-clamp-5',
            )}
          >
            {bylawsText}
          </p>
        </div>
      )}
    </div>
  );
}

// 명단 스크롤 상자의 이름(aria-labelledby)이 가리키는 제목.
const ROSTER_HEADING_ID = 'admin-club-registration-roster-heading';

function RegistrationRoster({
  registration,
  isUnderReview,
}: {
  registration: AdminClubRegistration;
  isUnderReview: boolean;
}) {
  if (!registration.centralClub) {
    // 단과대는 명단을 받지 않는다(결정 D2) — 암호문에 든 것은 선택 항목인 지도교수뿐이라 안내도 지도교수만 말한다.
    return (
      <div className="space-y-2">
        {registration.detailsUnavailable ? (
          <p role="alert" className={REGISTRATION_ALERT_CLASS}>
            지도교수 정보를 불러오지 못했습니다. 운영팀에 알려 주세요.
          </p>
        ) : null}
        {registration.purged ? (
          <p className="text-[13px] text-charcoal-2">보관 기간이 지나 지도교수 정보를 파기했습니다.</p>
        ) : null}
        <p className="text-[13px] text-charcoal-2">단과대 동아리는 명단 없이 회원 수만 받습니다.</p>
      </div>
    );
  }
  if (registration.detailsUnavailable) {
    // 키 불일치·변조로 복호화하지 못했다(서버가 ERROR 로그를 남긴다). 승인·거절은 그대로 할 수 있다(스펙 §6-2).
    return (
      <p role="alert" className={REGISTRATION_ALERT_CLASS}>
        {isUnderReview
          ? '명단을 불러오지 못했습니다. 요건 점검·회칙과 승인·거절 버튼은 그대로 씁니다. 운영팀에 알려 주세요.'
          : '명단을 불러오지 못했습니다. 요건 점검·회칙은 그대로 볼 수 있습니다. 운영팀에 알려 주세요.'}
      </p>
    );
  }
  if (registration.purged) {
    // 접힌 요약(registrationSummaryText)과 같은 말을 쓴다 — 임원은 명단에 든 표시다.
    return <p className="text-[13px] text-charcoal-2">보관 기간이 지나 명단·지도교수 정보를 파기했습니다.</p>;
  }
  const members = registration.members ?? [];
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 max-md:[&>button]:min-h-11 max-md:[&>button]:shrink-0">
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          {/* 제목은 시안대로 '회원 명단'이다 — 아래 실제 가입 회원 섹션의 제목은 '회원 n명'이다. */}
          <h3 id={ROSTER_HEADING_ID} className="text-[13px] font-semibold text-ink">{`회원 명단 ${members.length}명`}</h3>
          <span className="text-[12px] text-charcoal-3">{`· 최소 ${registration.minMembersRequired}명`}</span>
        </div>
        <CopyButton label="명단 복사" value={rosterClipboardText(members)} />
      </div>
      {/* 관리자 콘솔 표는 가로 스크롤(DESIGN.md Table vs Card). 300명이면 표가 승인·거절 버튼과 아래 섹션을 */}
      {/* 화면 밖으로 밀어내므로 높이를 묶어 세로로도 스크롤하고 머리글을 붙여 둔다. 낮은 화면(가로로 든 휴대폰)에서는 */}
      {/* 상자가 화면보다 커지지 않게 70dvh 로 줄인다. */}
      {/* 상자 안에 포커스 받을 요소가 없다 — 키보드로 스크롤할 수 있게 상자가 포커스를 받고(tabIndex 0), 이름은 명단 제목에서 가져온다. */}
      <div
        role="region"
        aria-labelledby={ROSTER_HEADING_ID}
        tabIndex={0}
        className="max-h-[min(480px,70dvh)] overflow-auto rounded-md border border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        <table className="w-full text-[13px]">
          <caption className="sr-only">회원 명단</caption>
          <thead className="text-[12px] text-charcoal-3">
            <tr>
              {ROSTER_COLUMNS.map((column) => (
                // 머리글 고정은 칸(th)에 건다 — thead 에 건 sticky 는 브라우저에 따라 붙지 않을 수 있다.
                // 불투명 배경(bg-graysoft) — 붙은 머리글 아래로 행이 비치지 않는다.
                <th
                  key={column}
                  scope="col"
                  className="sticky top-0 whitespace-nowrap bg-graysoft px-3 py-2 text-left font-semibold"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((member, index) => (
              <tr key={`${index}-${member.studentId}`} className="border-t border-line">
                <td className="px-3 py-2 text-charcoal-3">{index + 1}</td>
                {/* 이름이 행 머리글이다 — 300행 표에서도 스크린리더가 칸마다 누구의 값인지 읽는다(보이는 모양은 다른 칸과 같다). */}
                <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-normal text-ink-deep">
                  {member.name}
                </th>
                <td className="whitespace-nowrap px-3 py-2 text-charcoal">{member.studentId}</td>
                <td className="whitespace-nowrap px-3 py-2 text-charcoal">{member.department}</td>
                <td className="whitespace-nowrap px-3 py-2 text-charcoal">{member.phone}</td>
                <td className="whitespace-nowrap px-3 py-2 text-charcoal">
                  {member.officerRole ? OFFICER_ROLE_LABEL[member.officerRole] : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* 복사는 실제로 탭 구분이다(rosterClipboardText). */}
      <p className="text-[12px] text-charcoal-3">명단 복사는 탭으로 나눠 복사해요. 복사한 명단은 심사와 학교 제출에만 쓰고, 끝나면 저장한 파일까지 바로 지워 주세요.</p>
    </div>
  );
}
