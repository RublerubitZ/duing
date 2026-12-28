'use client';

import { useState } from 'react';
import {
  formatDateTimeKst,
  useAdminAssemblyTaxiPotsQuery,
  useCloseAdminAssemblyTaxiPotMutation,
} from '@duing/hooks';
import type { AdminAssemblyTaxiPot, AdminAssemblyTaxiPotStatus } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { Field } from '@/app/_components/Field';
import { formatPhone } from '@/app/_components/PhoneInput';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ErrorState } from '@/app/admin/_components/ErrorState';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Pagination } from '@/components/Pagination';
import { RIDE_DIRECTION_LABELS, TRANSPORT_LABELS } from '@/app/assembly/_lib/assemblyView';
import { Badge, INPUT_CLASS, PanelCard, StatusFilter, type BadgeTone } from './assemblyUi';

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: 'ALL', label: '전체' },
  { value: 'OPEN', label: '후원 기다리는 중' },
  { value: 'MATCHED', label: '매칭 완료' },
  { value: 'CANCELLED', label: '취소' },
  { value: 'CLOSED', label: '강제 종료' },
] as const satisfies readonly { value: AdminAssemblyTaxiPotStatus | 'ALL'; label: string }[];

const STATUS_BADGE: Record<AdminAssemblyTaxiPotStatus, { label: string; tone: BadgeTone }> = {
  OPEN: { label: '후원 기다리는 중', tone: 'waiting' },
  MATCHED: { label: '매칭 완료', tone: 'positive' },
  CANCELLED: { label: '취소', tone: 'neutral' },
  CLOSED: { label: '강제 종료', tone: 'warning' },
};

export function TaxiPotPanel() {
  const { addToast } = useToast();
  const [status, setStatus] = useState<AdminAssemblyTaxiPotStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(0);
  const [closeTarget, setCloseTarget] = useState<AdminAssemblyTaxiPot | null>(null);
  const [closeReason, setCloseReason] = useState('');
  const [closeError, setCloseError] = useState<string | null>(null);
  const closeMutation = useCloseAdminAssemblyTaxiPotMutation();

  const listQuery = useAdminAssemblyTaxiPotsQuery({
    status: status === 'ALL' ? undefined : status,
    page,
    size: PAGE_SIZE,
  });
  const taxiPotPage = listQuery.data;
  const totalPages = taxiPotPage?.totalPages ?? 0;
  if (taxiPotPage && page > 0 && page >= totalPages) setPage(Math.max(0, totalPages - 1));

  const dismissClose = () => {
    setCloseTarget(null);
    setCloseReason('');
    setCloseError(null);
  };

  return (
    <PanelCard title="택시팟">
      <StatusFilter
        label="택시팟 상태"
        options={STATUS_OPTIONS}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(0);
        }}
      />

      <div data-pagination-anchor="" className="mt-5 scroll-mt-16 md:scroll-mt-6">
        {taxiPotPage && listQuery.isError && (
          <ErrorState
            variant="inline"
            message="최신 목록을 확인하지 못했어요."
            onRetry={() => void listQuery.refetch()}
          />
        )}
        {taxiPotPage ? (
          <>
            {taxiPotPage.content.length === 0 && (
              <p className="py-10 text-center text-[13px] text-charcoal-3">택시팟 없음</p>
            )}
            <ul className="divide-y divide-line">
              {taxiPotPage.content.map((taxiPot) => {
                const isActive = taxiPot.status === 'OPEN' || taxiPot.status === 'MATCHED';
                return (
                  <li
                    key={taxiPot.id}
                    className="py-4 text-[13px] text-charcoal-2 [overflow-wrap:anywhere]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 text-[15px] font-semibold text-ink-deep">
                        {taxiPot.origin} → {taxiPot.destination}
                      </p>
                      <Badge tone={STATUS_BADGE[taxiPot.status].tone}>
                        {STATUS_BADGE[taxiPot.status].label}
                      </Badge>
                    </div>
                    <p className="mt-1 tabular-nums">
                      {RIDE_DIRECTION_LABELS[taxiPot.direction]} ·{' '}
                      {TRANSPORT_LABELS[taxiPot.transport]} · {formatDateTimeKst(taxiPot.departAt)}{' '}
                      탑승
                      {taxiPot.fare ? ` · 교통비 ${taxiPot.fare.toLocaleString('ko-KR')}원` : ''}
                    </p>
                    {taxiPot.note && <p className="mt-1 whitespace-pre-line">{taxiPot.note}</p>}
                    {taxiPot.closeReason && (
                      <p className="mt-1">종료 사유: {taxiPot.closeReason}</p>
                    )}
                    {/* active 는 글이 취소·종료될 때도 false 가 돼 후원 취소의 근거가 못 된다.
                        참여 순서라, 후원을 기다리는 글이거나 매칭 전에만 되는 재학생 취소를 거쳤거나 뒤에 다른 후원자가 있으면 취소한 후원이다. */}
                    <ul className="mt-2 space-y-1">
                      {taxiPot.members.map((member, index) => (
                        <li key={index} className="tabular-nums">
                          {member.role === 'CREATOR'
                            ? `재학생 ${member.name}${member.studentId ? `(${member.studentId})` : ''}`
                            : `후원 졸업생 ${member.name}${member.contact ? `(${formatPhone(member.contact)})` : ''}`}
                          {member.role === 'SPONSOR' &&
                            (taxiPot.status === 'OPEN' ||
                              taxiPot.status === 'CANCELLED' ||
                              index < taxiPot.members.length - 1) &&
                            ' · 후원 취소'}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      {/* 서버가 이 주소만 받지만, 링크로 여는 자리라 한 번 더 확인한다. */}
                      {taxiPot.openChatUrl?.startsWith('https://open.kakao.com/') ? (
                        // ph-no-capture — 채팅방 주소가 클릭 자동 수집(href)에 실리지 않게 한다.
                        <a
                          href={taxiPot.openChatUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ph-no-capture inline-flex min-h-11 items-center font-semibold text-ink underline"
                        >
                          오픈채팅 열기
                        </a>
                      ) : (
                        <span />
                      )}
                      {isActive && (
                        <button
                          type="button"
                          aria-label={`${taxiPot.origin} → ${taxiPot.destination} 강제 종료`}
                          onClick={() => setCloseTarget(taxiPot)}
                          className="btn btn-danger-quiet -mr-2 min-h-11"
                        >
                          강제 종료
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </>
        ) : listQuery.isError ? (
          <ErrorState
            message="택시팟 목록을 불러오지 못했어요."
            onRetry={() => void listQuery.refetch()}
          />
        ) : (
          <LoadingGate className="min-h-0 py-16" label="택시팟 불러오는 중" />
        )}
      </div>

      <ConfirmDialog
        open={closeTarget !== null}
        title="택시팟 강제 종료"
        description={
          closeTarget
            ? `${closeTarget.origin} → ${closeTarget.destination} 택시팟을 종료할까요? 되돌릴 수 없습니다.`
            : undefined
        }
        confirmLabel="강제 종료"
        isPending={closeMutation.isPending}
        busyLabel="택시팟 종료 중"
        errorMessage={closeError}
        onCancel={dismissClose}
        onConfirm={() => {
          if (!closeTarget) return;
          setCloseError(null);
          closeMutation.mutate(
            { taxiPotId: closeTarget.id, reason: closeReason.trim() || null },
            {
              onSuccess: () => {
                dismissClose();
                addToast('택시팟을 종료했어요.');
              },
              onError: (error) => setCloseError(extractErrorMessage(error) ?? '종료하지 못했어요.'),
            },
          );
        }}
      >
        <Field id="taxi-close-reason" label="사유 (선택)">
          <textarea
            id="taxi-close-reason"
            rows={2}
            maxLength={100}
            value={closeReason}
            disabled={closeMutation.isPending}
            onChange={(event) => setCloseReason(event.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </ConfirmDialog>
    </PanelCard>
  );
}
