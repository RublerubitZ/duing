'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { JoinRequestDecisionResult } from '@duing/types';
import {
  formatDateTimeKst,
  useDecideJoinRequestMutation,
  useJoinRequestDetailQuery,
  useJoinRequestPhoneMutation,
} from '@duing/hooks';

import { ButtonSpinner } from '@/components/loading/Spinner';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { X } from '@/components/duing/Icon';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { RetryButton } from '@/app/_components/RetryButton';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { cn } from '@/app/_lib/cn';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import { joinRequestStatusLabel } from '../_lib/joinRequestStatus';

type JoinRequestDetailPanelProps = {
  clubId: number;
  joinRequestId: number;
  // 목록이 아는 이름 — 모바일 시트가 상세를 불러오기 전에도 누구의 상세인지 보여준다.
  userName?: string;
  onClose: () => void;
  // 처리가 끝나 목록에서 사라질 요청이면 패널도 닫는다(선택 상태 정리는 페이지 몫).
  onDecided: (joinRequestId: number) => void;
  // 처리한 요청의 카드는 곧 사라진다 — 모바일 시트가 닫힌 뒤 초점을 둘 곳으로 옮긴다.
  onFocusList: () => void;
};

const EMPTY = '—';

// 자동 거절은 실패가 아니라 "이미 가입돼 있어 인원 차감 없이 정리된" 정상 경로다 — 승인·거절과 구분해 알린다.
const DECISION_MESSAGE: Record<JoinRequestDecisionResult, string> = {
  APPROVED: '가입 요청을 승인했습니다.',
  REJECTED: '가입 요청을 거절했습니다.',
  AUTO_REJECTED: '이미 가입된 부원이라 자동 거절 처리되었습니다.',
  AUTO_REJECTED_WITHDRAWN: '탈퇴한 부원이라 자동 거절 처리되었습니다.',
};

export function JoinRequestDetailPanel({
  clubId,
  joinRequestId,
  userName,
  onClose,
  onDecided,
  onFocusList,
}: JoinRequestDetailPanelProps) {
  const detailQuery = useJoinRequestDetailQuery(clubId, joinRequestId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const loadFailure = useLoadFailure(withoutStaleData(detailQuery), headingRef);
  const decideJoinRequest = useDecideJoinRequestMutation(clubId);
  const { addToast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const isBelowMd = useIsBelowMd();
  // 닫힘 처리는 마지막 렌더의 함수로 불린다 — 상태로 두면 닫기 직전의 변경이 반영되지 않는다.
  const decidedRef = useRef(false);

  const joinRequest = detailQuery.data ?? null;
  const pending = decideJoinRequest.isPending;
  const displayName = joinRequest?.userName ?? (isBelowMd ? userName : undefined);
  // 거절 실패는 확인 창 안에 보인다 — 여기에도 그리면 창 뒤에 같은 문구가 겹친다.
  const panelError = confirmingReject ? null : error;
  const hasActions = joinRequest !== null && (panelError !== null || joinRequest.status === 'PENDING');
  const title = displayName ? `${displayName} 상세` : '가입 요청 상세';

  async function decide(status: 'APPROVED' | 'REJECTED') {
    setError(null);
    try {
      const decision = await decideJoinRequest.mutateAsync({ joinRequestId, payload: { status } });
      addToast(DECISION_MESSAGE[decision.result]);
      decidedRef.current = true;
      onDecided(joinRequestId);
    } catch (decideFailure) {
      // 잔여 인원 부족·이미 처리됨은 409 로 오며 문구가 상황마다 다르다 — 서버 메시지를 그대로 남긴다.
      setError(extractErrorMessage(decideFailure) ?? '가입 요청을 처리하지 못했어요.');
    }
  }

  const approveButton = (
    <button
      type="button"
      onClick={() => decide('APPROVED')}
      disabled={pending}
      className="btn btn-primary btn-sm flex-1 max-md:min-h-12 max-md:flex-[1.4] max-md:text-sm"
    >
      {pending && !confirmingReject && <ButtonSpinner />}승인
    </button>
  );
  const rejectButton = (
    <button
      type="button"
      onClick={() => {
        setError(null);
        setConfirmingReject(true);
      }}
      disabled={pending}
      className="btn btn-sm flex-1 btn-danger-quiet max-md:min-h-12 max-md:border max-md:border-danger/30 max-md:text-sm"
    >
      거절
    </button>
  );

  const body = (
    <>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4 max-md:sticky max-md:top-0 max-md:z-10 max-md:border-b-0 max-md:bg-card max-md:pb-2">
        <div className="min-w-0 flex-1">
          <h3 ref={headingRef} tabIndex={-1} className="truncate text-lg font-semibold text-ink-deep outline-none">
            {displayName ?? '가입 요청'}
          </h3>
          {joinRequest && (
            <p className="flex items-center gap-1.5 text-sm text-charcoal-3">
              {joinRequestStatusLabel(joinRequest.status)}
              {/* 운영진 손을 거치지 않고 승인된 요청이라, 표시가 없으면 승인 경위를 알 길이 없다. */}
              {joinRequest.autoApproved && (
                <span className="rounded-full bg-sage-mist px-2 py-0.5 text-xs font-medium text-ink">
                  자동 승인
                </span>
              )}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          // 데스크탑 패널은 전처럼 보내는 중에도 닫을 수 있다.
          disabled={isBelowMd && pending}
          aria-label="닫기"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-charcoal-3 transition-colors hover:bg-graysoft hover:text-ink max-md:-mr-3 max-md:-mt-2 max-md:h-11 max-md:w-11 max-md:disabled:opacity-50"
        >
          <X size={18} />
        </button>
      </div>

      {!loadFailure.isShown && detailQuery.isPending && <LoadingGate label="가입 요청 불러오는 중" className="min-h-0 py-10" />}
      {loadFailure.isShown && (
        <div className="px-5 py-6">
          <p id={loadFailureId} role="alert" className="text-sm text-coral-deep">
            {extractErrorMessage(loadFailure.error) ?? '가입 요청을 불러오지 못했어요.'}
          </p>
          <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
        </div>
      )}

      {joinRequest && (
        <div className="px-5 py-5 max-md:pb-4 max-md:pt-1">
          <dl className="divide-y divide-line/60 max-md:divide-y-0">
            <Field label="학번">{joinRequest.studentId || EMPTY}</Field>
            <Field label="학과">{joinRequest.major || EMPTY}</Field>
            {/* 상세 응답은 마스킹만 싣는다 — 원본은 열람 API 가 감사 행과 함께 내준다. */}
            <Field label="연락처">
              <JoinRequestPhoneValue
                clubId={clubId}
                joinRequestId={joinRequestId}
                phoneMasked={joinRequest.phoneMasked}
              />
            </Field>
            <Field label="사용 코드">
              <span className="tabular-nums">{joinRequest.code}</span>
            </Field>
            {joinRequest.generation !== null && (
              <Field label="기수">{joinRequest.generation}기</Field>
            )}
            <Field label="요청 일시">{formatDateTimeKst(joinRequest.requestedAt)}</Field>
            {joinRequest.reviewedAt !== null && (
              <Field label="처리 일시">{formatDateTimeKst(joinRequest.reviewedAt)}</Field>
            )}
            {joinRequest.rejectReason !== null && (
              <Field label="거절 사유">{joinRequest.rejectReason}</Field>
            )}
          </dl>
        </div>
      )}

      {hasActions && (
        <div className="space-y-5 px-5 pb-5 max-md:sticky max-md:bottom-0 max-md:space-y-3 max-md:border-t max-md:border-line max-md:bg-card max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:pt-3">
          {panelError && (
            <p role="alert" className="rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep">
              {panelError}
            </p>
          )}

          {joinRequest?.status === 'PENDING' && (
            <div className="flex gap-2">
              {/* 엄지가 닿는 오른쪽에 승인을 둔다. CSS 순서로 바꾸면 초점 순서와 어긋나 그리는 순서를 바꾼다. */}
              {isBelowMd ? (
                <>
                  {rejectButton}
                  {approveButton}
                </>
              ) : (
                <>
                  {approveButton}
                  {rejectButton}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {joinRequest && (
        <ConfirmDialog
          open={confirmingReject}
          title={`${joinRequest.userName} 님의 가입 요청을 거절할까요?`}
          description="되돌릴 수 없으며, 다시 가입하려면 가입 링크로 새로 요청해야 합니다."
          confirmLabel="거절"
          busyLabel="가입 요청 거절 중"
          isPending={pending}
          errorMessage={error}
          onConfirm={() => decide('REJECTED')}
          onCancel={() => {
            setConfirmingReject(false);
            setError(null);
          }}
        />
      )}
    </>
  );

  if (!isBelowMd) {
    return (
      <aside aria-label={title} className="card overflow-hidden">
        {body}
      </aside>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <SheetContent
        side="bottom"
        hideClose
        busy={pending}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          if (!decidedRef.current) return;
          event.preventDefault();
          onFocusList();
        }}
        // 바닥에 붙는 동작 줄이 있으면 safe-area 여백은 그 줄이 갖는다 — 시트에도 두면 줄이 그만큼 떠서 본문이 아래로 비친다.
        className={cn('duing bg-card', hasActions && 'pb-0')}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        {body}
      </SheetContent>
    </Sheet>
  );
}

/**
 * 기본은 마스킹. 운영진이 [번호 보기]를 누른 경우에만 원본을 조회해 표시하고, 그때만 복사를 연다.
 * ApplicantProfilePanel.ApplicantPhoneValue 와 같은 구조를 복제했다(스펙 원칙: 공용화 금지) — 대상이
 * 지원서가 아니라 가입 요청(clubId + joinRequestId)이라 훅·응답 타입이 다르다. 노출 상태는 이 컴포넌트
 * 로컬이라 패널을 닫거나 다른 요청으로 넘어가면 사라진다.
 * 클립보드에 들어가는 값은 조회한 원본뿐이다 — 마스킹 문자열을 복사하는 경로는 만들지 않는다.
 */
function JoinRequestPhoneValue({
  clubId,
  joinRequestId,
  phoneMasked,
}: {
  clubId: number;
  joinRequestId: number;
  phoneMasked: string | null;
}) {
  const revealPhone = useJoinRequestPhoneMutation(clubId);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyResetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    };
  }, []);

  async function reveal() {
    setRevealError(null);
    try {
      const result = await revealPhone.mutateAsync(joinRequestId);
      setRevealed(result.phone);
    } catch (revealFailure) {
      // 열람 한도(429)·권한(403) 문구가 상황마다 다르다 — 서버 메시지를 그대로 남긴다.
      setRevealError(extractErrorMessage(revealFailure) ?? '연락처를 불러오지 못했어요');
    }
  }

  async function copy() {
    if (revealed === null) return;
    setRevealError(null);
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(revealed);
      setCopied(true);
      if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
      copyResetTimer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setRevealError('복사에 실패했어요');
    }
  }

  // 번호가 없는 요청자는 서버가 phoneMasked 를 null 로 내린다 — 열람 버튼 없이 빈 값만.
  if (!phoneMasked) return <span className="text-charcoal-3">{EMPTY}</span>;

  return (
    <span className="inline-flex flex-col items-end gap-1 max-md:items-start">
      <span className="inline-flex flex-wrap items-center justify-end gap-2 max-md:justify-start">
        <span className="tabular-nums">{revealed ?? phoneMasked}</span>
        {revealed === null && (
          // 44px 히트는 -my-2 로 되돌려 dl 행 높이 증가를 최소화한다(ApplicantPhoneValue 전례).
          <button
            type="button"
            onClick={reveal}
            disabled={revealPhone.isPending}
            className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-charcoal-2 transition-colors hover:bg-sage-tint hover:text-ink disabled:opacity-60"
          >
            {revealPhone.isPending && <ButtonSpinner />}번호 보기
          </button>
        )}
        {revealed !== null && (
          <button
            type="button"
            onClick={copy}
            // 보이는 라벨이 복사 ↔ 복사됨 으로 바뀌므로 접근가능 이름도 같이 바꾼다.
            aria-label={copied ? '연락처 복사됨' : '연락처 복사'}
            className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-charcoal-2 transition-colors hover:bg-sage-tint hover:text-ink max-md:min-w-11 max-md:justify-center"
          >
            {copied ? '복사됨' : '복사'}
          </button>
        )}
      </span>
      {revealError && <span className="text-xs text-coral-deep">{revealError}</span>}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 max-md:items-baseline max-md:justify-start">
      <dt className="shrink-0 text-sm text-charcoal-3 max-md:w-16">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-ink-deep max-md:text-left">{children}</dd>
    </div>
  );
}
