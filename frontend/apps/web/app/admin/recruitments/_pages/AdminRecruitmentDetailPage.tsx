'use client';

import { useState } from 'react';

import Link from 'next/link';

import { ApiError } from '@duing/api';
import { useAdminRecruitmentDetailQuery, useForceCloseRecruitmentMutation } from '@duing/hooks';
import { formatDateTimeKst } from '@duing/hooks/datetime';
import type { AdminRecruitmentDetail, ForceCloseRecruitmentPayload } from '@duing/types';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { cn } from '@/app/_lib/cn';
import { recruitmentPeriodLabel, recruitmentStatusChip } from '@/app/_lib/recruitmentDisplay';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { ConsoleCard } from '../../_components/ConsoleCard';
import { ErrorState } from '../../_components/ErrorState';
import { AdminExternalRecruitmentPanel } from '../_components/AdminExternalRecruitmentPanel';
import { AdminForceCloseDialog } from '../_components/AdminForceCloseDialog';
import { AdminSelfRecruitmentPanel } from '../_components/AdminSelfRecruitmentPanel';
import { adminRecruitmentClosedViaLabel, applicationModeLabel } from '../_lib/recruitmentLabels';
import { ArrowLeft } from '@/components/duing/Icon';

type Props = {
  recruitmentId: number;
};

// 서버는 이미 마감된 모집을 409 로 막는다. 그 사이 다른 관리자가 먼저 마감했다는 뜻이라 재시도가 아니라
// 상태를 다시 읽어야 한다는 안내를 준다.
function forceCloseErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) return '이미 마감된 모집입니다.';
  // ApiError 만 서버가 준 한글 사유를 담는다 — 네트워크/런타임 Error 의 영문 메시지는 폴백으로 가린다.
  if (error instanceof ApiError) return error.message;
  return '모집 마감에 실패했어요. 잠시 후 다시 시도해주세요.';
}

export function AdminRecruitmentDetailPage({ recruitmentId }: Props) {
  const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false);
  const [closeErrorMessage, setCloseErrorMessage] = useState<string | null>(null);
  const { addToast } = useToast();
  const isBelowMd = useIsBelowMd();

  const detailQuery = useAdminRecruitmentDetailQuery(recruitmentId);
  const forceClose = useForceCloseRecruitmentMutation();

  const recruitment = detailQuery.data;

  const handleForceClose = (payload: ForceCloseRecruitmentPayload) => {
    setCloseErrorMessage(null);
    forceClose.mutate(
      { recruitmentId, payload },
      {
        onSuccess: () => {
          addToast('모집을 마감했습니다.');
          setIsCloseDialogOpen(false);
        },
        // 실패해도 닫지 않는다 — 사유를 다시 치게 만들지 않고 그 자리에서 재시도할 수 있다.
        onError: (error) => setCloseErrorMessage(forceCloseErrorMessage(error)),
      },
    );
  };

  return (
    <main className="max-w-layout mx-auto px-4 py-10 sm:px-6 md:px-10">
      <header className="mb-6 flex items-center gap-3 max-md:sr-only">
        <Link href={toRoute('/admin/recruitments')} className="inline-flex items-center gap-1 text-[13px] text-charcoal-2 hover:text-ink max-md:hidden">
          <ArrowLeft size={14} aria-hidden />
          목록으로
        </Link>
        <h1 className="text-[22px] font-bold text-ink">모집 상세</h1>
      </header>

      {detailQuery.isLoading && (
        <ListRowsSkeleton rows={4} rowClassName="h-12 rounded-md" label="모집 조회 중" />
      )}

      {(detailQuery.isError || (detailQuery.isSuccess && !recruitment)) && (
        <ConsoleCard>
          <ErrorState
            message="모집을 불러오지 못했어요."
            onRetry={() => void detailQuery.refetch()}
          />
        </ConsoleCard>
      )}

      {recruitment && (
        <>
          <ConsoleCard className="p-6 max-md:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-charcoal-2">{recruitment.clubName}</p>
                <h2 className="mt-1 break-keep text-[18px] font-bold text-ink-deep max-md:[overflow-wrap:anywhere]">
                  {recruitment.title}
                </h2>
              </div>
              <StatusChip recruitment={recruitment} />
            </div>

            <dl className="mt-5 grid grid-cols-1 gap-4 text-[13.5px] max-md:mt-4 max-md:gap-2 md:grid-cols-2">
              <MetaRow label="지원 방식">
                {applicationModeLabel(recruitment.applicationMode, recruitment.externalFormUrl)}
              </MetaRow>
              {/* 외부 폼 모집은 두잉에 지원 데이터가 없다 — 0 으로 적으면 "아무도 안 냈다"로 읽힌다. */}
              <MetaRow label="지원자 수">
                {recruitment.applicantCount === null ? '—' : `${recruitment.applicantCount}명`}
              </MetaRow>
              <MetaRow label="모집 기간">
                {recruitmentPeriodLabel(recruitment.startDate, recruitment.endDate)}
              </MetaRow>
              {/* 강제 마감의 주체인 화면이라 언제 마감됐는지는 판단 근거다. 마감 전이거나 종료 시각이
                  없는 레거시 건은 줄 자체를 띄우지 않는다 — 없는 시각을 지어내지 않는다. */}
              {recruitment.closedAt && (
                <MetaRow label="마감 시각">{formatDateTimeKst(recruitment.closedAt)}</MetaRow>
              )}
              <ClosedViaRow recruitment={recruitment} />
              <MetaRow label="마지막 수정">{formatDateTimeKst(recruitment.updatedAt)}</MetaRow>
            </dl>

            {/* 강제 마감 가능 여부는 서버 상태만 본다 — 기간 경과 여부는 화면 파생값이라 판단 근거가 못 된다. */}
            {recruitment.status === 'OPEN' && (
              <div className="mt-6 max-md:mt-4">
                <button
                  type="button"
                  onClick={() => {
                    setCloseErrorMessage(null);
                    setIsCloseDialogOpen(true);
                  }}
                  className={cn(
                    'btn btn-sm',
                    // 모바일에서 확인 창을 여는 버튼은 약한 빨강, 확정만 진한 빨강이다(콘솔 공통).
                    isBelowMd
                      ? 'btn-danger-quiet min-h-11 w-full border border-danger/30 bg-paper'
                      : 'btn-danger',
                  )}
                >
                  강제 마감
                </button>
              </div>
            )}
          </ConsoleCard>

          {recruitment.applicationMode === 'EXTERNAL' ? (
            <AdminExternalRecruitmentPanel recruitment={recruitment} />
          ) : (
            <AdminSelfRecruitmentPanel recruitmentId={recruitment.recruitmentId} />
          )}

          {isCloseDialogOpen && (
            <AdminForceCloseDialog
              recruitment={recruitment}
              isPending={forceClose.isPending}
              errorMessage={closeErrorMessage}
              onConfirm={handleForceClose}
              onCancel={() => {
                setIsCloseDialogOpen(false);
                setCloseErrorMessage(null);
              }}
            />
          )}
        </>
      )}
    </main>
  );
}

/** 라벨과 색은 항상 같이 갈리므로 한 번만 계산한다 — 목록의 StatusChip 과 같은 이유다. */
function StatusChip({ recruitment }: { recruitment: AdminRecruitmentDetail }) {
  const { label, badgeClass } = recruitmentStatusChip(recruitment);
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ${badgeClass}`}
    >
      {label}
    </span>
  );
}

/** 마감 경로(#1583) — 경로가 없으면(레거시·옛 서버·모르는 값) 줄 자체를 띄우지 않는다('마감 시각' 줄과 같은 규칙). */
function ClosedViaRow({ recruitment }: { recruitment: AdminRecruitmentDetail }) {
  const closedViaLabel = adminRecruitmentClosedViaLabel(recruitment.closedVia, recruitment.closedByName);
  if (closedViaLabel === null) return null;
  return <MetaRow label="마감 경로">{closedViaLabel}</MetaRow>;
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="max-md:flex max-md:gap-3">
      <dt className="text-[12px] font-semibold text-charcoal-2 max-md:w-[72px] max-md:shrink-0 max-md:text-[13px] max-md:font-normal">
        {label}
      </dt>
      <dd className="mt-0.5 min-w-0 text-ink max-md:mt-0">{children}</dd>
    </div>
  );
}
