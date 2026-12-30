'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { useRef, useState } from 'react';
import { ApiError } from '@duing/api';
import {
  formatDateTimeKst,
  useInterviewRoundDetailQuery,
  useManagedClubsQuery,
  useRequestAvailabilityMutation,
} from '@duing/hooks';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { toRoute } from '@/app/_lib/route';
import { useCopyText } from '@/app/_lib/useCopyText';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { CopyTextPreview } from '@/components/interview/CopyTextSheet';
import { SeatCheck } from '@/components/interview/SeatCheck';
import { seatCount } from '@/components/interview/_utils/slotPlan';
import { availabilityNoticeText } from '@/components/interview/shareText';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Check, X } from 'lucide-react';
import { WizardFooter } from './WizardFooter';

// Step4: 검토·발송
// 발송 조건 3종 (§10.3):  슬롯≥1 && 멤버≥1 && deadline≠null
// 미충족 항목은 rose 텍스트로 사유 표시. 조건 충족 시에만 [발송] 활성 — 누르면 확인 창에서 한 번 더 묻는다.
// 발송 성공 → 완료 화면 ({notifiedMemberCount}명에게 알림 + 면접 관리로 링크). 모바일은 단체방 안내문 복사 + 현황 링크.

type Props = {
  recruitmentId: number;
  roundId: number;
  clubId: number;
};

export function Step4Review({ recruitmentId, roundId, clubId }: Props) {
  const isBelowMd = useIsBelowMd();
  const detailQuery = useInterviewRoundDetailQuery(roundId, { enabled: true });
  const requestAvailabilityMutation = useRequestAvailabilityMutation(recruitmentId, roundId);

  const [notifiedCount, setNotifiedCount] = useState<number | null>(null);
  const [isSendConfirmOpen, setIsSendConfirmOpen] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const conditionsRef = useRef<HTMLDivElement>(null);

  const detail = detailQuery.data;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailure = useLoadFailure(detailQuery, headingRef);

  const hasSlots = (detail?.slots.length ?? 0) >= 1;
  const hasMembers = (detail?.counts.totalMemberCount ?? 0) >= 1;
  const hasDeadline = detail?.availabilityDeadline !== null && detail?.availabilityDeadline !== undefined;

  const canSend = hasSlots && hasMembers && hasDeadline;

  const handleSend = async () => {
    setApiError(null);
    try {
      const result = await requestAvailabilityMutation.mutateAsync();
      setNotifiedCount(result.notifiedMemberCount);
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError(error.message);
      } else {
        setApiError('발송 중 오류가 발생했습니다.');
      }
    }
  };

  if (loadFailure.isShown) {
    return (
      <div className="space-y-6 max-md:space-y-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">검토·발송</h2>
        <ListLoadError message="라운드 정보를 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />
      </div>
    );
  }

  if (detail === undefined) {
    return <LoadingGate label="라운드 정보 불러오는 중" className="min-h-0 py-8" />;
  }

  // 완료 화면
  if (notifiedCount !== null && isBelowMd && detail?.availabilityDeadline) {
    return (
      <SentNotice
        notifiedCount={notifiedCount}
        clubId={clubId}
        roundTitle={detail.title}
        deadline={detail.availabilityDeadline}
        roundHref={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview/rounds/${roundId}`)}
      />
    );
  }
  if (notifiedCount !== null) {
    return (
      <div className="space-y-4 text-center">
        <div className="rounded-lg border border-sage-soft bg-sage-mist px-6 py-8">
          <p className="text-lg font-semibold text-ink">발송 완료</p>
          <p className="mt-2 text-sm text-ink">
            {notifiedCount}명에게 알림이 전송되었습니다. 면접 가능시간 요청을 보냈습니다.
          </p>
        </div>
        <Link
          href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}/interview`)}
          className="inline-block rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep"
        >
          면접 관리로
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-md:space-y-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">검토·발송</h2>

      {detail && (
        <div className="rounded-lg border border-line bg-cream p-4 text-sm space-y-2 max-md:border-0 max-md:bg-white max-md:forced-colors:border max-md:[&>div]:gap-4 max-md:[&_span:first-child]:shrink-0 max-md:[&_span:last-child]:min-w-0 max-md:[&_span:last-child]:break-keep max-md:[&_span:last-child]:text-right max-md:[&_span:last-child]:[overflow-wrap:anywhere]">
          <div className="flex justify-between">
            <span className="text-charcoal-3">제목</span>
            <span className="font-medium text-ink-deep">{detail.title}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-charcoal-3">마감</span>
            <span className="text-ink-deep">
              {detail.availabilityDeadline
                ? formatDateTimeKst(detail.availabilityDeadline)
                : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-charcoal-3">장소</span>
            <span className="text-ink-deep">{detail.location ?? '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-charcoal-3">면접 대상</span>
            <span className="text-ink-deep">{detail.counts.totalMemberCount}명</span>
          </div>
          <div className="flex justify-between">
            <span className="text-charcoal-3">등록된 슬롯</span>
            <span className="text-ink-deep">{detail.slots.length}개</span>
          </div>
        </div>
      )}

      {/* 발송 조건 체크리스트 */}
      <div ref={conditionsRef} role="group" aria-label="발송 조건" tabIndex={-1} className="space-y-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink max-md:card max-md:p-4">
        <h3 className="text-xs font-semibold text-charcoal-3 max-md:text-[13px]">발송 조건</h3>
        <ul className="space-y-1 text-sm max-md:break-keep">
          <li className={hasSlots ? 'text-ink' : 'text-coral-deep'}>
            {hasSlots ? <Check size={14} aria-hidden className="mr-1 inline-block align-[-2px]" /> : <X size={14} aria-hidden className="mr-1 inline-block align-[-2px]" />}
            {hasSlots ? `슬롯 ${detail?.slots.length ?? 0}개 등록됨` : '슬롯을 1개 이상 등록해야 합니다'}
          </li>
          <li className={hasMembers ? 'text-ink' : 'text-coral-deep'}>
            {hasMembers ? <Check size={14} aria-hidden className="mr-1 inline-block align-[-2px]" /> : <X size={14} aria-hidden className="mr-1 inline-block align-[-2px]" />}
            {hasMembers
              ? `면접 대상 ${detail?.counts.totalMemberCount ?? 0}명`
              : '면접 대상 지원자가 1명 이상이어야 합니다'}
          </li>
          <li className={hasDeadline ? 'text-ink' : 'text-coral-deep'}>
            {hasDeadline ? <Check size={14} aria-hidden className="mr-1 inline-block align-[-2px]" /> : <X size={14} aria-hidden className="mr-1 inline-block align-[-2px]" />}
            {hasDeadline ? '가능시간 제출 마감 설정됨' : '가능시간 제출 마감을 설정해야 합니다'}
          </li>
        </ul>
      </div>

      {detail && hasSlots && (
        <SeatCheck seats={seatCount(detail.slots)} memberCount={detail.counts.totalMemberCount} onlyWhenShort />
      )}

      <WizardFooter className="flex justify-end pt-4">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setIsSendConfirmOpen(true);
            // 창에 적는 인원이 화면을 열어 둔 사이 바뀌었을 수 있어 열 때 다시 받는다.
            void detailQuery.refetch();
          }}
          disabled={!canSend}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          발송
        </button>
      </WizardFooter>

      <ConfirmDialog
        open={isSendConfirmOpen}
        title="가능시간 요청 발송"
        description={
          canSend
            ? `면접 대상 ${detail?.counts.totalMemberCount ?? 0}명에게 가능시간을 묻는 알림이 갑니다. 보낸 알림은 되돌릴 수 없습니다.`
            : '발송 조건이 바뀌어 보낼 수 없습니다. 창을 닫고 발송 조건을 확인해 주세요.'
        }
        confirmDisabled={!canSend}
        onCloseAutoFocus={(event) => {
          // 조건이 깨지면 [발송]이 꺼져 초점을 받지 못한다 — 까닭이 적힌 조건 목록으로 보낸다.
          if (canSend) return;
          event.preventDefault();
          conditionsRef.current?.focus();
        }}
        confirmLabel="발송하기"
        confirmVariant="primary"
        onConfirm={handleSend}
        onCancel={() => {
          setIsSendConfirmOpen(false);
          setApiError(null);
        }}
        isPending={requestAvailabilityMutation.isPending}
        busyLabel="발송 중"
        errorMessage={apiError}
      >
        <DoubleTapGuard />
      </ConfirmDialog>
    </div>
  );
}

type SentNoticeProps = {
  notifiedCount: number;
  clubId: number;
  roundTitle: string;
  deadline: string;
  roundHref: Route;
};

/** 모바일의 발송 뒤 화면 — 두잉 알림은 앱을 열어야 보여서 단체방에 붙일 글을 함께 준다. */
function SentNotice({ notifiedCount, clubId, roundTitle, deadline, roundHref }: SentNoticeProps) {
  const { data: managedClubs } = useManagedClubsQuery();
  const clubName = managedClubs?.find((managedClub) => managedClub.clubId === clubId)?.clubName ?? null;
  const noticeText = availabilityNoticeText({ clubName, roundTitle, deadline });
  const { copied, failed, copy } = useCopyText(noticeText);

  return (
    <div className="card space-y-3 p-4">
      <h2 className="text-lg font-bold text-ink-deep">{notifiedCount}명에게 보냈습니다</h2>
      <CopyTextPreview text={noticeText} failed={failed} />
      <p className="text-[13px] text-charcoal-3">이름은 넣지 않습니다.</p>
      <WizardFooter className="flex">
        <Link href={roundHref} className="btn btn-secondary min-h-12 flex-1">
          현황 보기
        </Link>
        <button type="button" onClick={copy} className="btn btn-primary">
          {copied ? '복사됨' : '안내문 복사'}
        </button>
        <span role="status" className="sr-only">{copied ? '복사됨' : null}</span>
      </WizardFooter>
    </div>
  );
}
