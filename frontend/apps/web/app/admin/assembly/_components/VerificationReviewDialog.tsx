'use client';

import { useEffect, useState } from 'react';
import {
  formatDateTimeKst,
  useAdminAssemblyVerificationPhotoQuery,
  useApproveAdminAssemblyVerificationMutation,
  useRejectAdminAssemblyVerificationMutation,
} from '@duing/hooks';
import type { AdminAssemblyPhotoKind, AdminAssemblyVerification } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { cn } from '@/app/_lib/cn';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ErrorState } from '@/app/admin/_components/ErrorState';
import { RIDE_DIRECTION_LABELS, TRANSPORT_LABELS } from '@/app/assembly/_lib/assemblyView';
import { ButtonSpinner, Spinner } from '@/components/loading/Spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormMessage, INPUT_CLASS } from './assemblyUi';

const REJECT_PRESETS = [
  '사진이 흐려서 확인할 수 없습니다.',
  '이름이나 학번이 학생증과 다릅니다.',
  '학생증에 이름·학교·학과·학번·재학 상태가 모두 보이지 않습니다.',
  '영수증에서 이용한 교통수단·날짜·금액을 확인할 수 없습니다.',
  '총회 현장 사진이 아닙니다.',
] as const;

/** 사진마다 관리자가 확인할 것 — 모두 체크해야 승인할 수 있다. */
function photoChecks({ direction, transport }: AdminAssemblyVerification) {
  const checks: { kind: AdminAssemblyPhotoKind; label: string; check: string }[] = [
    {
      kind: 'STUDENT_CARD',
      label: '학생증',
      check: '학교·학과·학번·재학 상태가 보이고, 이름과 학번이 신청과 같아요',
    },
    { kind: 'RECEIPT', label: '영수증', check: `${TRANSPORT_LABELS[transport]} 이용 영수증이고, 날짜와 금액이 보여요` },
  ];
  if (direction === 'TO_SCHOOL') {
    checks.push({ kind: 'VENUE', label: '총회 현장', check: '총회 현장 사진이에요' });
  }
  return checks;
}

type Props = {
  target: AdminAssemblyVerification;
  open: boolean;
  onClose: () => void;
  /** 처리하지 않고 다음 신청으로. */
  onNext: () => void;
  onProcessed: (verificationId: number) => void;
};

export function VerificationReviewDialog({ target, open, onClose, onNext, onProcessed }: Props) {
  const approveMutation = useApproveAdminAssemblyVerificationMutation();
  const rejectMutation = useRejectAdminAssemblyVerificationMutation();
  const isPending = approveMutation.isPending || rejectMutation.isPending;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // null 이면 승인·거절 버튼, 문자열이면 거절 사유 입력 단계다.
  const [rejectReason, setRejectReason] = useState<string | null>(null);
  // 사진마다 확인을 눌러야 승인할 수 있다 — 연달아 누르다 다음 사람을 보지도 않고 승인하는 일을 막는다.
  const [checkedKinds, setCheckedKinds] = useState<ReadonlySet<AdminAssemblyPhotoKind>>(new Set());
  const checks = photoChecks(target);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const resetStep = () => {
    setErrorMessage(null);
    setRejectReason(null);
    setCheckedKinds(new Set());
  };

  const callbacksFor = (resultLabel: string) => ({
    onSuccess: () => {
      resetStep();
      setLastResult(`${target.name} 님을 ${resultLabel}했어요.`);
      onProcessed(target.id);
    },
    onError: (error: unknown) =>
      setErrorMessage(extractErrorMessage(error) ?? '처리하지 못했어요. 다시 시도해주세요.'),
  });

  const approve = () => {
    setErrorMessage(null);
    approveMutation.mutate(target.id, callbacksFor('승인'));
  };

  const reject = () => {
    const reason = rejectReason?.trim();
    if (!reason) {
      setErrorMessage('거절 사유를 입력해주세요.');
      return;
    }
    setErrorMessage(null);
    rejectMutation.mutate({ verificationId: target.id, reason }, callbacksFor('거절'));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || isPending) return;
        resetStep();
        setLastResult(null);
        onClose();
      }}
    >
      <DialogContent
        busy={isPending}
        className="max-h-[94dvh] max-w-lg grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto p-4 sm:p-6"
      >
        <DialogHeader>
          <DialogTitle className="text-[18px] [overflow-wrap:anywhere]">
            {target.name} · <span className="tabular-nums">{target.studentId}</span>
          </DialogTitle>
          <DialogDescription>
            {RIDE_DIRECTION_LABELS[target.direction]} · {TRANSPORT_LABELS[target.transport]} ·{' '}
            {formatDateTimeKst(target.createdAt)} 신청 · 승인하거나 거절하면 사진이 바로 삭제됩니다.
          </DialogDescription>
        </DialogHeader>
        <p role="status" className="text-[13px] font-semibold text-sage-deep empty:hidden">
          {lastResult}
        </p>

        <div className={cn('grid gap-3', rejectReason !== null && 'grid-cols-3')}>
          {checks.map(({ kind, label, check }) => (
            <VerificationPhoto
              key={`${target.id}-${kind}`}
              verificationId={target.id}
              kind={kind}
              label={label}
              check={check}
              checked={checkedKinds.has(kind)}
              onCheck={(checked) =>
                setCheckedKinds((previous) => {
                  const next = new Set(previous);
                  if (checked) next.add(kind);
                  else next.delete(kind);
                  return next;
                })
              }
              compact={rejectReason !== null}
              disabled={isPending}
            />
          ))}
        </div>

        {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}

        {rejectReason === null ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRejectReason('')}
              disabled={isPending}
              className="btn btn-secondary min-h-12 text-base"
            >
              거절
            </button>
            <button
              type="button"
              onClick={approve}
              disabled={isPending || checks.some(({ kind }) => !checkedKinds.has(kind))}
              className="btn btn-primary min-h-12 text-base"
            >
              {approveMutation.isPending && <ButtonSpinner />}승인
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div role="group" aria-label="자주 쓰는 거절 사유" className="flex flex-wrap gap-2">
              {REJECT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={rejectReason === preset}
                  disabled={isPending}
                  onClick={() => setRejectReason(preset)}
                  className="btn btn-secondary min-h-11 rounded-full px-4 py-2 text-[13px] aria-pressed:border-ink"
                >
                  {preset}
                </button>
              ))}
            </div>
            <Field id="verification-reject-reason" label="거절 사유" required>
              <textarea
                id="verification-reject-reason"
                rows={2}
                maxLength={100}
                value={rejectReason}
                disabled={isPending}
                onChange={(event) => setRejectReason(event.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectReason(null);
                  setErrorMessage(null);
                }}
                disabled={isPending}
                className="btn btn-ghost min-h-12"
              >
                뒤로
              </button>
              <button
                type="button"
                onClick={reject}
                disabled={isPending}
                className="btn btn-danger min-h-12"
              >
                {rejectMutation.isPending && <ButtonSpinner />}거절하기
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-between">
          <button
            type="button"
            onClick={() => {
              resetStep();
              setLastResult(null);
              onClose();
            }}
            disabled={isPending}
            className="btn btn-ghost"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => {
              resetStep();
              setLastResult(null);
              onNext();
            }}
            disabled={isPending}
            className="btn btn-ghost"
          >
            다음 신청
          </button>
        </div>
        <span role="status" className="sr-only">
          {isPending ? '인증 처리 중' : null}
        </span>
      </DialogContent>
    </Dialog>
  );
}

/** 인증이 필요한 사진이라 blob 으로 받아 object URL 로만 그린다. 닫거나 다음 신청으로 넘어가면 바로 폐기한다. */
function VerificationPhoto({
  verificationId,
  kind,
  label,
  check,
  checked,
  onCheck,
  compact,
  disabled,
}: {
  verificationId: number;
  kind: AdminAssemblyPhotoKind;
  label: string;
  check: string;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  /** 거절 사유를 쓰는 동안에는 사진을 줄여 '거절하기'까지 한 화면에 둔다. */
  compact: boolean;
  disabled: boolean;
}) {
  const photoQuery = useAdminAssemblyVerificationPhotoQuery(verificationId, kind);
  const [isShown, setIsShown] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isBroken, setIsBroken] = useState(false);

  useEffect(() => {
    const photo = photoQuery.data;
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoQuery.data]);

  if (photoQuery.isError || isBroken) {
    return (
      <ErrorState
        variant="inline"
        message={`${label} 사진을 불러오지 못했어요.`}
        onRetry={() => {
          setIsBroken(false);
          setObjectUrl(null);
          setIsShown(false);
          void photoQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="min-w-0">
      <p className="mb-1 text-[13px] font-semibold text-ink-deep">{label}</p>
      <div
        className={cn(
          'grid place-items-center overflow-hidden rounded-md bg-graysoft',
          compact ? 'min-h-[12dvh]' : 'min-h-[30dvh]',
        )}
      >
        {objectUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- 인증으로 받은 blob object URL 이라 next/image 를 쓸 수 없다.
          <img
            src={objectUrl}
            alt={`신청한 ${label} 사진`}
            draggable={false}
            onLoad={() => setIsShown(true)}
            onError={() => setIsBroken(true)}
            className={cn(
              'ph-no-capture w-full object-contain',
              compact ? 'max-h-[12dvh]' : 'max-h-[60dvh]',
            )}
          />
        ) : (
          <span role="status" aria-label={`${label} 사진 불러오는 중`} className="text-charcoal-3">
            <Spinner size={24} />
          </span>
        )}
      </div>
      {!compact && (
        <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold text-ink">
          <input
            type="checkbox"
            checked={checked}
            disabled={!isShown || disabled}
            onChange={(event) => onCheck(event.target.checked)}
            className="h-5 w-5 shrink-0 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
          {check}
        </label>
      )}
    </div>
  );
}
