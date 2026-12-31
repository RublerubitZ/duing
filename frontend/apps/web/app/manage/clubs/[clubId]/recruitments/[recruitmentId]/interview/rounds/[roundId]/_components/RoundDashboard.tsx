'use client';

import { useEffect, useId, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@duing/api';
import {
  useInterviewRoundDetailQuery,
  useRoundAutoAssignMutation,
  useConfirmRoundMutation,
  useRemindMutation,
  useUpdateInterviewRoundMutation,
  useCancelInterviewRoundMutation,
  useExcludeMemberMutation,
  useAssignMemberScheduleMutation,
  interviewRoundKeys,
} from '@duing/hooks';
import { isUnresolvedMembersPayload } from '@duing/types';
import type { InterviewRoundDetailMember, RoundConfirmResult, UnresolvedMembersPayload } from '@duing/types';
import { toRoute } from '@/app/_lib/route';
import { cn } from '@/app/_lib/cn';
import { ROUND_STATUS_LABEL } from '@/components/interview/interviewRoundStatusLabels';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { RetryButton } from '@/app/_components/RetryButton';
import { useOptionalToast } from '@/app/_components/toast/ToastProvider';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { isBelowMdNow, useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import {
  assignedMembers,
  cancelNoticeCount,
  deadlineText,
  matchesRemaining,
  remainingMembers,
  remindBlockedReason,
  scheduleDays,
} from '../_lib/roundProgress';
import { shownScheduleDay } from '../_lib/roundSchedule';
import { AutoAssignDialog } from './AutoAssignDialog';
import { ConfirmRoundDialog } from './ConfirmRoundDialog';
import { MemberAssignModal } from './MemberAssignModal';
import { ExtendDeadlineModal } from './ExtendDeadlineModal';
import { RoundStatusBanner, ROUND_CONFIRM_BUTTON_ID, ROUND_STATUS_BANNER_ID } from './RoundStatusBanner';
import { RoundAssigningMembers, type AssigningView } from './RoundAssigningMembers';
import { RoundBottomBar } from './RoundBottomBar';
import { RoundConfirmedResult, type ConfirmedRound } from './RoundConfirmedResult';
import { RoundConfirmSheet } from './RoundConfirmSheet';
import { RoundCountCards } from './RoundCountCards';
import { RoundManageSheet } from './RoundManageSheet';
import { RoundMemberFold } from './RoundMemberFold';
import { RoundMemberSheet } from './RoundMemberSheet';
import { RoundNextInterviewCard } from './RoundNextInterviewCard';
import { RoundCopySheet, RoundScheduleSheet, type RoundCopyKind } from './RoundScheduleSheet';
import { RoundSummaryCard } from './RoundSummaryCard';
import { RoundMemberTable, roundMemberRowId } from './RoundMemberTable';
import { NoSlotSection } from './NoSlotSection';
import { isDecidedApplicationResult, roundMemberActions } from './memberStatusLabels';
import { RoundSlotsSection } from './RoundSlotsSection';
import { RoundTimetable } from './RoundTimetable';
import { ArrowLeft } from '@/components/duing/Icon';

// 라운드 dashboard 컨테이너 — detail 단일 쿼리를 섹션 5종에 분배하고
// 액션 mutation·모달 상태·피드백을 관장한다. 섹션·모달은 같은 _components/ 개별 파일.

type Props = {
  clubId: number;
  recruitmentId: number;
  roundId: number;
};

/** 상단 인라인 피드백 — error 는 rose 스타일, 4초 후 자동 소멸 */
type FeedbackMessage = {
  kind: 'success' | 'error';
  text: string;
};

// ── 제외 확인 모달 (ConfirmDialog 래퍼) ──────────────────────────────────────

type ExcludeDialogProps = {
  memberName: string;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
  errorMessage: string | null;
};

function ExcludeDialog({
  memberName,
  onConfirm,
  onCancel,
  isPending,
  errorMessage,
}: ExcludeDialogProps) {
  const isBelowMd = useIsBelowMd();
  return (
    <ConfirmDialog
      open
      title={`${memberName} 제외`}
      description={`제외된 지원자는 대기열로 복귀합니다. ${isBelowMd ? '지원자에게 알림은 가지 않습니다. ' : ''}계속하시겠습니까?`}
      confirmLabel="제외하기"
      onConfirm={onConfirm}
      onCancel={onCancel}
      isPending={isPending}
      busyLabel="제외 처리 중"
      errorMessage={errorMessage}
    >
      <DoubleTapGuard />
    </ConfirmDialog>
  );
}

// 포커스가 body 로 빠졌을 때만 그 요소(멤버 행·상태 배너)로 보낸다 — 공용 복귀가 돌려놓은 버튼이나 사용자가 옮긴 자리는 건드리지 않는다.
// 멤버 행은 화면이 튀지 않게 그 자리에서 받고, 상태 배너는 [확정]을 누른 뒤 스크롤했거나 [라운드 취소](페이지 아래 동작 막대)를 눌러 화면 밖이면 보이게 한다.
// 모바일은 처리한 사람의 행이 접힌 목록으로 옮겨 가 없을 수 있다 — 상태 배너가 대신 받되, 다음 사람을 이어서 보게 화면은 옮기지 않는다.
function focusElementIfFocusLost(elementId: string) {
  const activeElement = document.activeElement;
  if (activeElement !== null && activeElement !== document.body) return;
  const focusTarget =
    document.getElementById(elementId) ?? (isBelowMdNow() ? document.getElementById(ROUND_STATUS_BANNER_ID) : null);
  focusTarget?.focus({ preventScroll: elementId !== ROUND_STATUS_BANNER_ID });
}

/** 누른 버튼이 사라지는 자리에서 부른다 — 창이 닫히며 포커스를 돌려놓는 일(setTimeout 0)이 먼저 돌게 한다. */
function focusBannerIfFocusLost() {
  setTimeout(() => focusElementIfFocusLost(ROUND_STATUS_BANNER_ID), 0);
}

// ── RoundDashboard ───────────────────────────────────────────────────────────

export function RoundDashboard({ clubId, recruitmentId, roundId }: Props) {
  const isBelowMd = useIsBelowMd();
  const addToast = useOptionalToast();
  const detailQuery = useInterviewRoundDetailQuery(roundId);
  const loadFailureId = useId();
  // 성공한 뒤의 포커스는 이 화면의 표지(focusGuardTargetIdRef)가 맡는다 — 제목 자리인 상태 배너는 폭과 단계에 따라 다른 컴포넌트가 그린다.
  const loadFailure = useLoadFailure(detailQuery);

  // 모달 상태
  const [showAutoAssignDialog, setShowAutoAssignDialog] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showExtendDeadlineModal, setShowExtendDeadlineModal] = useState(false);
  const [excludeTarget, setExcludeTarget] = useState<InterviewRoundDetailMember | null>(null);
  const [assignTarget, setAssignTarget] = useState<InterviewRoundDetailMember | null>(null);
  const [confirmDialogPayload, setConfirmDialogPayload] =
    useState<UnresolvedMembersPayload | null>(null);

  // 모바일 시트 — 아래 바의 ⋯(라운드 관리)·지원자 행의 ⋯·슬롯 추가. 고른 창은 시트를 둔 채 위에 뜬다.
  const [isManageSheetOpen, setIsManageSheetOpen] = useState(false);
  const [sheetMemberId, setSheetMemberId] = useState<number | null>(null);
  const [isAddSlotsSheetOpen, setIsAddSlotsSheetOpen] = useState(false);
  // 데스크탑의 확정 창과 따로 둔다 — 폭이 바뀌어도 열어 둔 창과 고치던 장소가 남는다.
  const [isConfirmSheetOpen, setIsConfirmSheetOpen] = useState(false);

  // 모바일 배정 검토에서 고른 보기 — 아직 고르지 않았으면(null) 남은 사람이 있는지에 따른다.
  const [chosenAssigningView, setChosenAssigningView] = useState<AssigningView | null>(null);
  const [timetableDateKey, setTimetableDateKey] = useState<string | null>(null);

  // 모바일 확정 단계 — 방금 여기서 확정한 결과(일정표를 열면 지운다), 일정표에서 고른 날, ⋯ 시트, 복사할 글.
  const [confirmedRound, setConfirmedRound] = useState<ConfirmedRound | null>(null);
  const [scheduleDateKey, setScheduleDateKey] = useState<string | null>(null);
  const [isScheduleSheetOpen, setIsScheduleSheetOpen] = useState(false);
  const [copyKind, setCopyKind] = useState<RoundCopyKind | null>(null);

  // 시트는 지금 상세로 그린다. 다른 운영진이 단계를 바꾸거나 먼저 제외해 할 일이 없어지면 상태까지 닫는다 —
  // 가리기만 하면 다음 단계에서 저절로 다시 뜨고, 포커스 표지는 창이 아직 열려 있다고 본다.
  const roundStatus = detailQuery.data?.status;
  const sheetMember = detailQuery.data?.members.find((member) => member.memberId === sheetMemberId);
  const sheetMemberActions = roundStatus && sheetMember && roundMemberActions(roundStatus, sheetMember);
  if (sheetMemberId !== null && roundStatus && !sheetMemberActions?.assignLabel && !sheetMemberActions?.canExclude) {
    setSheetMemberId(null);
  }
  if (isManageSheetOpen && (roundStatus === 'SCHEDULED' || roundStatus === 'CANCELLED')) setIsManageSheetOpen(false);
  if (isAddSlotsSheetOpen && (roundStatus === 'ASSIGNING' || roundStatus === 'CANCELLED')) setIsAddSlotsSheetOpen(false);

  // 요청의 isPending 은 한 박자 늦게 그려진다 — 그 사이의 두 번째 누름까지 막게 누른 순간 잠근다(재알림은 서버에 횟수 제한이 없다).
  const [isReminding, setIsReminding] = useState(false);
  const [isExtending, setIsExtending] = useState(false);
  // 확정은 거절되면 상세를 다시 받아 이어질 수 있다 — 그 사이 요청이 없는 틈까지 시트를 잠근다.
  const [isConfirmingFromSheet, setIsConfirmingFromSheet] = useState(false);

  // 모달 내부 에러 — 전역 피드백으로 빠지지 않게 모달별 로컬 상태로 유지
  const [confirmDialogError, setConfirmDialogError] = useState<string | null>(null);
  const [extendDeadlineError, setExtendDeadlineError] = useState<string | null>(null);
  // 라운드 확정·취소·멤버 제외 확인 모달의 실패 — 전역 피드백에 넣으면 모달 스크림·aria-hidden 뒤에 갇힌다.
  const [confirmActionError, setConfirmActionError] = useState<string | null>(null);
  // 수동 배정 창의 실패 — 창을 열어 둔 채 안에서 안내한다(409 면 다시 받은 슬롯·단계로 창이 다시 그려진다).
  const [assignDialogError, setAssignDialogError] = useState<string | null>(null);

  // 인라인 피드백
  const [feedbackMessage, setFeedbackMessage] = useState<FeedbackMessage | null>(null);
  // 모바일은 아래쪽 바·시트에서 누르므로 본문 맨 위의 띠가 화면 밖이다 — 토스트로 알린다.
  const showFeedback = (message: FeedbackMessage) => {
    if (isBelowMd && addToast) addToast(message.text, message.kind === 'error' ? { variant: 'error' } : undefined);
    else setFeedbackMessage(message);
  };

  // 피드백 4초 자동 소멸 — 로딩/에러 early return 이전에 선언해 훅 순서 고정
  useEffect(() => {
    if (feedbackMessage === null) return;
    const dismissTimer = setTimeout(() => setFeedbackMessage(null), 4_000);
    return () => clearTimeout(dismissTimer);
  }, [feedbackMessage]);

  // 멤버 동작 창이 닫힌 뒤 포커스가 body 면(돌아갈 버튼이 사라졌거나, 클릭이 버튼에 포커스를 주지 않는 Safari 처럼 기억한 자리가 없을 때) 그 멤버 행으로,
  // 확정·라운드 취소·불러오기 다시 시도가 성공해 누른 버튼이 사라지면 상태 배너로 — 표지(포커스를 보낼 요소 id)는 멤버 창이 닫힐 때·확정이나 라운드 취소가 성공할 때·다시 시도를 누를 때 세우고,
  // 기다릴 다시 받기가 없거나 세운 뒤 첫 상세 갱신(실패 포함)이 오거나 이 화면이 여는 다른 창이 열리면 지운다.
  const queryClient = useQueryClient();
  const focusGuardTargetIdRef = useRef<string | null>(null);
  // 모바일은 시트를 둔 채 창이 위에 뜬다 — 시트까지 닫혀야 끝난 것으로 본다.
  const memberDialogMemberId = sheetMemberId ?? excludeTarget?.memberId ?? assignTarget?.memberId ?? null;
  const isAnyDialogOpen =
    memberDialogMemberId !== null ||
    showAutoAssignDialog ||
    showConfirmDialog ||
    showCancelDialog ||
    showExtendDeadlineModal ||
    confirmDialogPayload !== null ||
    isManageSheetOpen ||
    isAddSlotsSheetOpen ||
    isConfirmSheetOpen ||
    isScheduleSheetOpen ||
    copyKind !== null;

  useEffect(() => {
    if (isAnyDialogOpen) focusGuardTargetIdRef.current = null;
  }, [isAnyDialogOpen]);

  useEffect(() => {
    if (memberDialogMemberId === null) return;
    return () => {
      const memberRowId = roundMemberRowId(memberDialogMemberId);
      focusGuardTargetIdRef.current = memberRowId;
      // 창 언마운트 때 Radix FocusScope 가 건 복귀(setTimeout 0)가 먼저 돌게 한다 — 이 정리는 창의 언마운트 정리 뒤에 실행된다.
      setTimeout(() => {
        focusElementIfFocusLost(memberRowId);
        // 다시 받는 중이 아니면 기다릴 상세 갱신도 없다 — 표지를 남기면 나중의 관계없는 갱신(자동배정 등)이 이 행으로 끌어온다.
        if (queryClient.isFetching({ queryKey: interviewRoundKeys.detail(roundId) }) === 0) focusGuardTargetIdRef.current = null;
      }, 0);
    };
  }, [memberDialogMemberId, queryClient, roundId]);

  useEffect(() => {
    const guardedElementId = focusGuardTargetIdRef.current;
    if (guardedElementId === null) return;
    focusGuardTargetIdRef.current = null;
    // 바로 옮기지 않는다 — 다시 받기가 창의 닫힘 복귀(setTimeout 0)보다 먼저 그려지면 남아 있는 버튼 대신 행으로 간다.
    setTimeout(() => focusElementIfFocusLost(guardedElementId), 0);
  }, [detailQuery.dataUpdatedAt, detailQuery.errorUpdatedAt]);

  // 마감 전에 받은 상세를 연 채 마감을 넘기면 deadlinePassed 가 아직 false 다 — 모바일은 한 번 다시 받는다.
  // 기기 시계만 빨라 서버가 아직 아니라고 하면 이 값이 참인 채라 되풀이하지 않는다.
  const { data: latestDetail, refetch: refetchDetail } = detailQuery;
  const isDeadlinePassedOnlyHere =
    isBelowMd &&
    latestDetail?.status === 'COLLECTING' &&
    !latestDetail.deadlinePassed &&
    latestDetail.availabilityDeadline !== null &&
    deadlineText(latestDetail.availabilityDeadline, new Date()).state === 'passed';
  useEffect(() => {
    if (isDeadlinePassedOnlyHere) void refetchDetail({ cancelRefetch: false });
  }, [isDeadlinePassedOnlyHere, refetchDetail]);

  // 확정한 화면은 면접 날 내내 켜 둔다 — 다음 면접이 지나가면 따라가게 1분마다, 탭으로 돌아올 때 지금 시각으로 다시 그린다.
  const isScheduledOnMobile = isBelowMd && roundStatus === 'SCHEDULED';
  const [, redrawWithCurrentTime] = useReducer((redrawCount: number) => redrawCount + 1, 0);
  useEffect(() => {
    if (!isScheduledOnMobile) return;
    const clockTimer = setInterval(redrawWithCurrentTime, 60_000);
    document.addEventListener('visibilitychange', redrawWithCurrentTime);
    return () => {
      clearInterval(clockTimer);
      document.removeEventListener('visibilitychange', redrawWithCurrentTime);
    };
  }, [isScheduledOnMobile]);

  // Mutations
  const autoAssignMutation = useRoundAutoAssignMutation(recruitmentId, roundId);
  const confirmMutation = useConfirmRoundMutation(recruitmentId, roundId);
  const remindMutation = useRemindMutation(roundId);
  const updateMutation = useUpdateInterviewRoundMutation(recruitmentId, roundId);
  const cancelMutation = useCancelInterviewRoundMutation(recruitmentId, roundId);
  const excludeMutation = useExcludeMemberMutation(recruitmentId, roundId);
  const assignMutation = useAssignMemberScheduleMutation(roundId);

  if (!loadFailure.isShown && detailQuery.isPending) {
    return <LoadingGate label="라운드 정보 불러오는 중" />;
  }

  // 받아 둔 상세가 있으면 다시 받기가 실패해도 그대로 보인다 — 확인 창을 열거나 다시 알리기 전에 확인하다 실패했다고 화면이 통째로 사라지면 안 된다.
  if (!detailQuery.data) {
    return (
      <div className="p-6">
        <p id={loadFailureId} className="text-sm text-coral-deep">
          {loadFailure.error instanceof ApiError ? loadFailure.error.message : '라운드 정보를 불러오지 못했습니다.'}
        </p>
        <RetryButton
          onRetry={() => {
            focusGuardTargetIdRef.current = ROUND_STATUS_BANNER_ID;
            loadFailure.retry();
          }}
          isRetrying={loadFailure.isRetrying}
          describedBy={loadFailureId}
          className="mt-3"
        />
      </div>
    );
  }

  const detail = detailQuery.data;
  const { status, counts } = detail;
  const confirmTargetCount = assignedMembers(detail).length;
  const noticeCount = cancelNoticeCount(detail);
  const cancelNotice = noticeCount > 0 ? `${noticeCount}명에게 취소되었다는 알림이 가고, ` : '';
  const isNonTerminal = status !== 'SCHEDULED' && status !== 'CANCELLED';
  const isCollectingOnMobile = isBelowMd && status === 'COLLECTING';
  const isAssigningOnMobile = isBelowMd && status === 'ASSIGNING';
  const shownResult = isScheduledOnMobile ? confirmedRound : null;
  const now = new Date();
  const days = scheduleDays(detail);
  const scheduleDay = shownScheduleDay(detail, days, scheduleDateKey, now);
  const assigningView = chosenAssigningView ?? (remainingMembers(detail).length > 0 ? 'remaining' : 'timetable');

  // ── 핸들러 ────────────────────────────────────────────────────────────────

  const handleAutoAssign = () => {
    setShowAutoAssignDialog(true);
  };

  const handleAutoAssignConfirm = () => {
    autoAssignMutation.mutate(undefined, {
      onSuccess: (autoAssignResult) => {
        setShowAutoAssignDialog(false);
        setIsManageSheetOpen(false);
        // unassignedMemberCount = 매칭 입력(RESPONDED) 중 고른 슬롯이 모두 차 못 받은 사람 수
        showFeedback({
          kind: 'success',
          text:
            autoAssignResult.unassignedMemberCount > 0
              ? `자동배정이 완료되었습니다 — 응답자 ${autoAssignResult.unassignedMemberCount}명은 고른 시간이 모두 차 배정받지 못했습니다.`
              : '자동배정이 완료되었습니다.',
        });
      },
      onError: (mutationError) => {
        setShowAutoAssignDialog(false);
        setIsManageSheetOpen(false);
        const message =
          mutationError instanceof ApiError
            ? mutationError.message
            : '자동배정 중 오류가 발생했습니다.';
        showFeedback({ kind: 'error', text: message });
      },
    });
  };

  const finishConfirm = async ({ assignedMemberCount }: RoundConfirmResult, leftOut: UnresolvedMembersPayload | null) => {
    // 확정 단계로 다시 받으면 [확정]이 사라져 포커스가 body 로 빠진다 — 그 갱신 한 번에 상태 배너로 보낸다.
    // (훅은 무효화를 기다리지 않아 다시 받은 상세보다 이 함수가 먼저 돈다)
    focusGuardTargetIdRef.current = ROUND_STATUS_BANNER_ID;
    setShowConfirmDialog(false);
    setIsConfirmSheetOpen(false);
    setConfirmDialogPayload(null);
    setConfirmDialogError(null);
    if (isBelowMdNow()) {
      setConfirmedRound({ assignedMemberCount, leftOut });
      // 결과 카드가 같은 말을 한다 — 상세를 다시 받지 못해 카드가 뜨지 않을 때만 알린다.
      if (!(await detailQuery.refetch({ cancelRefetch: false })).isError) return;
    }
    showFeedback({ kind: 'success', text: `확정 완료 — ${assignedMemberCount}명 알림` });
  };

  const handleConfirm = () => {
    setConfirmActionError(null);
    confirmMutation.mutate(false, {
      onSuccess: (result) => finishConfirm(result, null),
      onError: (confirmError) => {
        if (
          confirmError instanceof ApiError &&
          confirmError.status === 409 &&
          isUnresolvedMembersPayload(confirmError.payload)
        ) {
          setShowConfirmDialog(false);
          setConfirmDialogError(null);
          setConfirmDialogPayload(confirmError.payload);
        } else {
          const message =
            confirmError instanceof ApiError
              ? confirmError.message
              : '확정 중 오류가 발생했습니다.';
          setConfirmActionError(message);
        }
      },
    });
  };

  const handleForceConfirm = () => {
    confirmMutation.mutate(true, {
      onSuccess: (result) => finishConfirm(result, confirmDialogPayload),
      onError: (forceError) => {
        // 모달 내부 alert 로 노출 — 모달 뒤 전역 피드백으로 빠지지 않게
        const message =
          forceError instanceof ApiError
            ? forceError.message
            : '강제 확정 중 오류가 발생했습니다.';
        setConfirmDialogError(message);
      },
    });
  };

  const handleConfirmFromSheet = async () => {
    // 누른 순간 시트가 보여 준 사람들 — 기다리는 사이 상세가 바뀌어도 운영진이 본 것과 견준다.
    const shownRemainingIds = remainingMembers(detail).map((member) => member.applicationId);
    setIsConfirmingFromSheet(true);
    setConfirmActionError(null);
    try {
      let confirmResult: RoundConfirmResult;
      let leftOut: UnresolvedMembersPayload | null = null;
      try {
        confirmResult = await confirmMutation.mutateAsync(false);
      } catch (confirmError) {
        if (!(confirmError instanceof ApiError) || !isUnresolvedMembersPayload(confirmError.payload)) throw confirmError;
        // 빈자리는 다시 받은 상세로 본다 — 훅이 409 에 이미 다시 받기 시작했으니 그것을 기다린다.
        const refreshed = await detailQuery.refetch({ cancelRefetch: false });
        if (!refreshed.isSuccess || !matchesRemaining(confirmError.payload, shownRemainingIds, refreshed.data)) {
          setIsConfirmSheetOpen(false);
          setConfirmDialogError(null);
          setConfirmDialogPayload(confirmError.payload);
          return;
        }
        leftOut = confirmError.payload;
        confirmResult = await confirmMutation.mutateAsync(true);
      }
      void finishConfirm(confirmResult, leftOut);
    } catch (confirmError) {
      setConfirmActionError(confirmError instanceof ApiError ? confirmError.message : '확정 중 오류가 발생했습니다.');
    } finally {
      setIsConfirmingFromSheet(false);
    }
  };

  const handleSaveLocation = async (location: string) => {
    await updateMutation.mutateAsync({ location });
    // 시트가 새 장소를 보일 수 있을 때까지 기다린다.
    await detailQuery.refetch({ cancelRefetch: false });
  };

  const sendReminder = async (checksFirst: boolean): Promise<FeedbackMessage> => {
    setIsReminding(true);
    try {
      if (checksFirst) {
        // 서버는 마감이 지나도 알림을 보낸다 — 지원자가 답할 수 없는 알림이 나가지 않게 지금 상세로 확인한다.
        const { data: freshDetail } = await detailQuery.refetch({ throwOnError: true });
        const blockedReason = freshDetail && remindBlockedReason(freshDetail);
        if (blockedReason) return { kind: 'error', text: blockedReason };
      }
      const { notifiedMemberCount } = await remindMutation.mutateAsync();
      return { kind: 'success', text: `재알림 발송 완료 — ${notifiedMemberCount}명` };
    } catch (remindError) {
      return {
        kind: 'error',
        text: remindError instanceof ApiError ? remindError.message : '재알림 발송 중 오류가 발생했습니다.',
      };
    } finally {
      setIsReminding(false);
    }
  };

  const handleRemind = async () => showFeedback(await sendReminder(isBelowMd));

  const handleExtendDeadline = async (availabilityDeadline: string, shouldRemind: boolean) => {
    setIsExtending(true);
    setExtendDeadlineError(null);
    try {
      await updateMutation.mutateAsync({ availabilityDeadline });
    } catch (updateError) {
      // 단축 거부 등 서버 메시지를 모달 내부 alert 로 노출
      setExtendDeadlineError(
        updateError instanceof ApiError ? updateError.message : '마감 연장 중 오류가 발생했습니다.',
      );
      setIsExtending(false);
      return;
    }
    // 연장은 이미 됐다 — 이어 보낸 재알림이 실패해도 창은 닫고, 알림만 다시 보내면 된다고 알린다.
    let reminder = shouldRemind ? await sendReminder(false) : null;
    // 그사이 마지막 사람이 답해 거절된 것이면 알릴 사람도, 누를 [다시 알리기]도 없다.
    if (reminder?.kind === 'error' && (await detailQuery.refetch()).data?.counts.invitedCount === 0) reminder = null;
    setIsExtending(false);
    setShowExtendDeadlineModal(false);
    setIsManageSheetOpen(false);
    showFeedback(
      reminder?.kind === 'error'
        ? { kind: 'error', text: '마감은 늘렸지만 알림을 보내지 못했습니다. 다시 알리기를 눌러 주세요.' }
        : { kind: 'success', text: ['마감 일시가 연장되었습니다.', reminder?.text].filter(Boolean).join(' ') },
    );
  };

  const handleCancel = () => {
    setConfirmActionError(null);
    // 초안인 줄 알고 누른 사이 발송됐으면 전원에게 취소 알림이 간다 — 화면이 본 단계를 실어 서버가 거절하게 한다.
    cancelMutation.mutate(status, {
      onSuccess: () => {
        // 취소된 상세를 다시 받으면 동작 막대가 사라져 포커스가 body 로 빠진다 — 확정과 같이 그 갱신 한 번에 상태 배너로 보낸다.
        focusGuardTargetIdRef.current = ROUND_STATUS_BANNER_ID;
        setShowCancelDialog(false);
        setIsManageSheetOpen(false);
        showFeedback({ kind: 'success', text: '라운드가 취소되었습니다.' });
      },
      onError: (cancelError) => {
        const message =
          cancelError instanceof ApiError
            ? cancelError.message
            : '라운드 취소 중 오류가 발생했습니다.';
        // 실패해도 모달을 닫지 않고 모달 안에서 안내한다(공통 규칙).
        setConfirmActionError(message);
      },
    });
  };

  const handleExcludeConfirm = () => {
    if (!excludeTarget) return;
    setConfirmActionError(null);
    excludeMutation.mutate(excludeTarget.memberId, {
      onSuccess: () => {
        setExcludeTarget(null);
        setSheetMemberId(null);
        showFeedback({
          kind: 'success',
          // '님'은 늘 '이'를 받는다 — 받침 판별 없이 영문 이름에도 맞다(콘솔의 `OOO 님을 …` 관례).
          text: `${excludeTarget.userName} 님이 제외되었습니다.`,
        });
      },
      onError: (excludeError) => {
        const message =
          excludeError instanceof ApiError
            ? excludeError.message
            : '제외 처리 중 오류가 발생했습니다.';
        setConfirmActionError(message);
      },
    });
  };

  const handleAssignConfirm = (slotId: number) => {
    if (!assignTarget) return;
    setAssignDialogError(null);
    assignMutation.mutate(
      { memberId: assignTarget.memberId, slotId, expectedRoundStatus: status },
      {
        onSuccess: () => {
          setAssignTarget(null);
          setSheetMemberId(null);
          showFeedback({
            kind: 'success',
            // 실어 보낸 단계(status)를 서버가 검증한다 — 확정 단계의 성공은 지원자에게 일정 변경 알림이 가는 재배정이다.
            text:
              status === 'SCHEDULED'
                ? `${assignTarget.userName} 님의 면접 일정이 변경되었습니다. 지원자에게 일정 변경 알림이 발송됩니다.`
                : `${assignTarget.userName} 님에게 슬롯이 배정되었습니다.`,
          });
        },
        onError: (assignError) => {
          const message =
            assignError instanceof ApiError
              ? assignError.message
              : '수동 배정 중 오류가 발생했습니다.';
          setAssignDialogError(message);
        },
      },
    );
  };

  const openAssignDialog = (member: InterviewRoundDetailMember) => {
    setAssignTarget(member);
    // 확정 단계는 바꾸면 지원자에게 알림이 간다 — 창을 닫은 사이 다른 탭이 옮긴 일정이 '지금 일정'으로 보이게 열 때 다시 받는다(창은 다시 받은 상세의 멤버를 쓴다).
    if (status === 'SCHEDULED') void detailQuery.refetch();
  };

  const openMemberSheet = (member: InterviewRoundDetailMember) => setSheetMemberId(member.memberId);

  // 창에 적는 인원이 화면을 열어 둔 사이 바뀌었을 수 있어 열 때 다시 받는다.
  const openConfirmDialog = () => {
    setShowConfirmDialog(true);
    void detailQuery.refetch();
  };

  const openConfirmSheet = () => {
    setIsConfirmSheetOpen(true);
    void detailQuery.refetch();
  };

  const focusAfterConfirmDialogs = () =>
    setTimeout(
      // 창이 열린 사이 다른 운영진이 확정·취소했으면 돌아갈 [확정]이 없고(라운드 취소 창과 같다),
      // 정해진 사람이 없어졌으면 모바일은 [확정]이 잠겨 포커스를 받지 못한다.
      () =>
        focusElementIfFocusLost(
          status === 'ASSIGNING' && !(isBelowMd && confirmTargetCount === 0)
            ? ROUND_CONFIRM_BUTTON_ID
            : ROUND_STATUS_BANNER_ID,
        ),
      0,
    );

  const openExtendDeadlineModal = () => {
    setExtendDeadlineError(null);
    setShowExtendDeadlineModal(true);
  };

  const handleSlotsCreated = (reinvitedCount: number) => {
    if (reinvitedCount > 0) {
      showFeedback({
        kind: 'success',
        text: `슬롯이 생성되었습니다. ${reinvitedCount}명에게 재초대가 발송되었습니다.`,
      });
    } else if (isScheduleSheetOpen) {
      // 아래 바의 ⋯ 에서 만들면 늘어난 목록이 화면 밖이다.
      showFeedback({ kind: 'success', text: '면접 시간을 추가했습니다.' });
    }
    setIsScheduleSheetOpen(false);
  };

  const handleShowSchedule = () => {
    setConfirmedRound(null);
    focusBannerIfFocusLost();
  };

  // ── 렌더링 ────────────────────────────────────────────────────────────────

  const excludedFold = (
    <RoundMemberFold
      title="빠진 사람"
      members={detail.members.filter((member) => member.status === 'EXCLUDED')}
      detail={detail}
      onOpenActions={openMemberSheet}
    />
  );

  return (
    <div
      className={cn(
        'mx-auto max-w-3xl px-6 py-10 max-md:px-4 max-md:py-4',
        // 아래 고정 바에 본문 끝이 가리지 않게 한다.
        status !== 'CANCELLED' && 'max-md:pb-[calc(6rem+env(safe-area-inset-bottom))]',
        // 바에 확정할 수 없는 까닭이 한두 줄 더 있다.
        status === 'ASSIGNING' && confirmTargetCount === 0 && 'max-md:pb-[calc(9rem+env(safe-area-inset-bottom))]',
      )}
    >
      {/* 헤더 — 모바일은 콘솔 헤더의 뒤로가 맡는다 */}
      <div className="mb-6 max-md:hidden">
        <Link
          href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview`)}
          className="inline-flex items-center gap-1 text-sm text-charcoal-3 hover:text-charcoal"
        >
          <ArrowLeft size={14} aria-hidden />
          면접 관리로 돌아가기
        </Link>
      </div>

      {/* 피드백 — success/error 구분 */}
      {feedbackMessage && (
        <div
          role={feedbackMessage.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'mb-4 rounded-md px-4 py-2 text-sm',
            feedbackMessage.kind === 'error'
              ? 'bg-coral/10 text-coral-deep'
              : 'bg-sage-mist text-ink',
          )}
        >
          {feedbackMessage.text}
        </div>
      )}

      <div className="space-y-4">
        {shownResult ? (
          <RoundConfirmedResult
            detail={detail}
            days={days}
            clubId={clubId}
            recruitmentId={recruitmentId}
            confirmed={shownResult}
            onCopyNotice={() => setCopyKind('notice')}
          />
        ) : isScheduledOnMobile ? (
          <RoundNextInterviewCard detail={detail} now={now} />
        ) : isBelowMd ? (
          <RoundSummaryCard detail={detail} />
        ) : (
          <>
            {/* 상태 배너 */}
            <RoundStatusBanner
              detail={detail}
              clubId={clubId}
              recruitmentId={recruitmentId}
              onAutoAssign={handleAutoAssign}
              onConfirm={openConfirmDialog}
              autoAssignPending={autoAssignMutation.isPending}
              confirmPending={confirmMutation.isPending}
            />

            {/* 카운트 카드 */}
            <RoundCountCards detail={detail} />
          </>
        )}

        {/* 가능없음 섹션 — 모바일 배정 검토에서는 남은 사람 목록이 적어 낸 말까지 보인다 */}
        {counts.noAvailableSlotCount > 0 && !isAssigningOnMobile && (
          <NoSlotSection
            detail={detail}
            onExclude={setExcludeTarget}
            onManualAssign={openAssignDialog}
            onOpenActions={openMemberSheet}
            onAddSlots={() => setIsAddSlotsSheetOpen(true)}
          />
        )}

        {/* 멤버 테이블 — 모바일에서 응답을 모으는 동안은 슬롯 아래의 접이 목록이, 배정 검토는 알약으로 고르는 보기가, 확정 뒤에는 일정표가 대신한다 */}
        {isAssigningOnMobile && (
          <RoundAssigningMembers
            detail={detail}
            days={days}
            clubId={clubId}
            recruitmentId={recruitmentId}
            view={assigningView}
            onViewChange={setChosenAssigningView}
            dateKey={timetableDateKey}
            onDateKeyChange={setTimetableDateKey}
            onManualAssign={openAssignDialog}
            onOpenActions={openMemberSheet}
          />
        )}
        {isScheduledOnMobile && !shownResult && (
          <>
            <RoundTimetable
              detail={detail}
              days={days}
              clubId={clubId}
              recruitmentId={recruitmentId}
              dateKey={scheduleDay?.dateKey ?? null}
              onDateKeyChange={setScheduleDateKey}
              onOpenActions={openMemberSheet}
            />
            {excludedFold}
          </>
        )}
        {!isCollectingOnMobile && !isAssigningOnMobile && !isScheduledOnMobile && (
          <RoundMemberTable
            detail={detail}
            onExclude={setExcludeTarget}
            onManualAssign={openAssignDialog}
            onOpenActions={openMemberSheet}
          />
        )}

        {/* 슬롯 섹션 — 폭·단계가 바뀌어도 이 자리에 둔다. 옮기면 다시 마운트돼 열어 둔 시트와 적던 값이 사라진다. */}
        {!shownResult && (
          <RoundSlotsSection
            detail={detail}
            onSlotsCreated={handleSlotsCreated}
            isAddSheetOpen={isAddSlotsSheetOpen}
            onAddSheetOpenChange={setIsAddSlotsSheetOpen}
          />
        )}

        {isCollectingOnMobile && (
          <>
            <RoundMemberFold
              title="아직 답하지 않은 사람"
              members={detail.members.filter((member) => member.status === 'INVITED')}
              defaultOpen
              detail={detail}
              onOpenActions={openMemberSheet}
            />
            <RoundMemberFold
              title="답한 사람"
              members={detail.members.filter((member) => member.status === 'RESPONDED')}
              detail={detail}
              onOpenActions={openMemberSheet}
            />
            {excludedFold}
          </>
        )}

        {/* 액션 바 — 비터미널 상태(모바일은 아래 고정 바의 ⋯) */}
        {isNonTerminal && !isBelowMd && (
          <div className="flex flex-wrap gap-2 rounded-xl bg-white px-5 py-4 forced-colors:border">
            {/* 재알림 — COLLECTING */}
            {status === 'COLLECTING' && (
              <button
                type="button"
                onClick={handleRemind}
                disabled={remindMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm text-charcoal hover:bg-cream disabled:opacity-50"
              >
                {remindMutation.isPending && <ButtonSpinner />}재알림
              </button>
            )}

            {/* 마감 연장 — COLLECTING */}
            {status === 'COLLECTING' && (
              <button
                type="button"
                onClick={openExtendDeadlineModal}
                className="rounded-md border border-line px-3 py-1.5 text-sm text-charcoal hover:bg-cream"
              >
                마감 연장
              </button>
            )}

            {/* 라운드 취소 */}
            <button
              type="button"
              onClick={() => setShowCancelDialog(true)}
              className="rounded-md border border-line px-3 py-1.5 text-sm text-danger hover:bg-danger/5"
            >
              라운드 취소
            </button>
          </div>
        )}
      </div>

      {isBelowMd && status !== 'CANCELLED' && (
        <RoundBottomBar
          detail={detail}
          clubId={clubId}
          recruitmentId={recruitmentId}
          onRemind={handleRemind}
          onAutoAssign={handleAutoAssign}
          onConfirm={openConfirmSheet}
          onOpenManage={() => (status === 'SCHEDULED' ? setIsScheduleSheetOpen(true) : setIsManageSheetOpen(true))}
          onCopyRoster={() => setCopyKind('roster')}
          onShowSchedule={shownResult ? handleShowSchedule : undefined}
          isReminding={isReminding}
        />
      )}

      {/* 모달들 — 시트를 먼저 둔다(시트에서 고른 창이 그 위에 뜬다) */}

      {isManageSheetOpen && (
        <RoundManageSheet
          detail={detail}
          onExtendDeadline={openExtendDeadlineModal}
          onAutoAssign={handleAutoAssign}
          onCancelRound={() => setShowCancelDialog(true)}
          onClose={() => setIsManageSheetOpen(false)}
        />
      )}

      {isScheduleSheetOpen && (
        <RoundScheduleSheet
          detail={detail}
          onCopyNotice={() => setCopyKind('notice')}
          onAddSlots={() => setIsAddSlotsSheetOpen(true)}
          onClose={() => setIsScheduleSheetOpen(false)}
        />
      )}

      {copyKind && scheduleDay && (
        <RoundCopySheet
          kind={copyKind}
          detail={detail}
          clubId={clubId}
          days={days}
          day={scheduleDay}
          onClose={() => {
            setCopyKind(null);
            setIsScheduleSheetOpen(false);
          }}
        />
      )}

      {sheetMember && (
        <RoundMemberSheet
          member={sheetMember}
          roundStatus={status}
          onManualAssign={
            isAssigningOnMobile && assigningView === 'remaining' ? undefined : () => openAssignDialog(sheetMember)
          }
          onExclude={() => setExcludeTarget(sheetMember)}
          onClose={() => setSheetMemberId(null)}
        />
      )}

      {showAutoAssignDialog && (
        <AutoAssignDialog
          detail={detail}
          onConfirm={handleAutoAssignConfirm}
          onCancel={() => setShowAutoAssignDialog(false)}
          isPending={autoAssignMutation.isPending}
        />
      )}

      {showConfirmDialog && (
        <ConfirmDialog
          open
          title="라운드 확정"
          description={
            confirmTargetCount === 0
              ? '아직 배정된 사람이 없어 확정할 수 없습니다.'
              : `배정된 ${confirmTargetCount}명에게 면접 일정 알림이 갑니다. 확정하면 되돌릴 수 없습니다.`
          }
          confirmDisabled={confirmTargetCount === 0}
          confirmLabel="확정하기"
          confirmVariant="primary"
          onConfirm={handleConfirm}
          onCancel={() => {
            setShowConfirmDialog(false);
            setConfirmActionError(null);
            focusAfterConfirmDialogs();
          }}
          isPending={confirmMutation.isPending}
          busyLabel="라운드 확정 중"
          errorMessage={confirmActionError}
        >
          <DoubleTapGuard />
        </ConfirmDialog>
      )}

      {isConfirmSheetOpen && (
        <RoundConfirmSheet
          detail={detail}
          days={days}
          onSaveLocation={handleSaveLocation}
          onConfirm={handleConfirmFromSheet}
          onCancel={() => {
            setIsConfirmSheetOpen(false);
            setConfirmActionError(null);
            focusAfterConfirmDialogs();
          }}
          isPending={isConfirmingFromSheet}
          errorMessage={confirmActionError}
        />
      )}

      {confirmDialogPayload && (
        <ConfirmRoundDialog
          unresolvedPayload={confirmDialogPayload}
          // 409 뒤 상세를 다시 받는 동안엔 낡은 정원·배정으로 빈 자리를 판정하지 않는다(null = 보류) — 다 받은 뒤 표시
          slots={detailQuery.isFetching || detailQuery.isError ? null : detail.slots}
          decidedApplicationIds={
            new Set(
              detail.members
                .filter((member) => isDecidedApplicationResult(member.applicationResult))
                .map((member) => member.applicationId),
            )
          }
          onForceConfirm={handleForceConfirm}
          onCancel={() => {
            setConfirmDialogPayload(null);
            setConfirmDialogError(null);
            // 앞의 확인 창이 닫히며 열려 돌아갈 자리를 기억하지 못한다.
            focusAfterConfirmDialogs();
          }}
          isPending={confirmMutation.isPending}
          errorMessage={confirmDialogError}
        />
      )}

      {showCancelDialog && (
        <ConfirmDialog
          open
          title="라운드 취소"
          description={
            !isNonTerminal
              ? `이미 ${ROUND_STATUS_LABEL[status]}된 라운드라 취소할 수 없습니다.`
              : status === 'DRAFT'
                ? '라운드를 취소하면 지원자는 대기열로 복귀합니다. 계속하시겠습니까?'
                : `${cancelNotice}모두 대기열로 돌아갑니다. 되돌릴 수 없습니다.`
          }
          confirmLabel="라운드 취소하기"
          confirmDisabled={!isNonTerminal}
          onConfirm={handleCancel}
          onCancel={() => {
            setShowCancelDialog(false);
            setConfirmActionError(null);
            // 409 로 다시 받은 상세가 종결 단계면 창이 열린 채 동작 막대가 사라져 돌아갈 [라운드 취소]가 없다 — 닫힌 뒤 body 면 상태 배너로.
            if (!isNonTerminal) focusBannerIfFocusLost();
          }}
          isPending={cancelMutation.isPending}
          busyLabel="라운드 취소 중"
          errorMessage={confirmActionError}
        >
          <DoubleTapGuard />
        </ConfirmDialog>
      )}

      {showExtendDeadlineModal && (
        <ExtendDeadlineModal
          currentDeadline={detail.availabilityDeadline}
          pendingCount={counts.invitedCount}
          onSave={handleExtendDeadline}
          onCancel={() => {
            setShowExtendDeadlineModal(false);
            setExtendDeadlineError(null);
          }}
          isPending={isExtending}
          errorMessage={extendDeadlineError}
        />
      )}

      {excludeTarget && (
        <ExcludeDialog
          memberName={excludeTarget.userName}
          onConfirm={handleExcludeConfirm}
          onCancel={() => {
            setExcludeTarget(null);
            setConfirmActionError(null);
          }}
          isPending={excludeMutation.isPending}
          errorMessage={confirmActionError}
        />
      )}

      {assignTarget && (
        <MemberAssignModal
          // 연 때의 사본이 아니라 지금 상세의 그 멤버 — 409 뒤 다시 받은 상세에서 지금 일정이 바뀌었을 수 있다.
          // 지금 일정 판정과 함께, 아직 고르지 않은 동안의 선택 출처이기도 하다.
          member={detail.members.find((detailMember) => detailMember.memberId === assignTarget.memberId) ?? assignTarget}
          slots={detail.slots}
          roundStatus={status}
          onAssign={handleAssignConfirm}
          onCancel={() => {
            setAssignTarget(null);
            setAssignDialogError(null);
          }}
          isPending={assignMutation.isPending}
          errorMessage={assignDialogError}
        />
      )}
    </div>
  );
}
