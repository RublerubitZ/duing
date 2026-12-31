'use client';

import { useMemo, useRef, useState, type RefObject } from 'react';

import { ApiError } from '@duing/api';
import { useApproveMatchMutation, useClubFeeBillsQuery, useClubMembersQuery } from '@duing/hooks';
import type { ClubMember, FeeBill, FeeStatus } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { Dialog } from '@/components/ui/dialog';

import { feeStatusLabel, formatWon } from '@/app/_lib/feeLabels';
import { Spinner } from '@/components/loading/Spinner';

import { FeeDialogContent, FeeDialogFooter } from './FeeDialog';

type ManualMatchDialogProps = {
  clubId: number;
  txId: number;
  depositAmount: number;
  counterparty: string | null;
  onClose: () => void;
};

const inputCls =
  'w-full rounded-md border border-field px-3 py-2 text-sm outline-none transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:min-h-11';

// 부원 검색 드롭다운에 한 번에 보여줄 최대 결과 수(BillList 와 동일).
const MEMBER_SEARCH_LIMIT = 8;

// 미납으로 간주해 입금을 적용할 수 있는 청구 상태(완납·취소는 제외).
const UNPAID_STATUSES: FeeStatus[] = ['PENDING', 'PARTIAL_PAID', 'OVERDUE'];

function isUnpaid(status: FeeStatus): boolean {
  return UNPAID_STATUSES.includes(status);
}

function mutationErrorMessage(error: unknown, fallback: string): string {
  // 409(AlreadyMatched): 동기화 타임아웃 등으로 서버 상태가 이미 바뀐 거래에 적용을 시도한 경우다.
  if (error instanceof ApiError && error.status === 409) {
    return '이미 처리된 거래예요. 목록을 새로고침했어요.';
  }
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export function ManualMatchDialog({
  clubId,
  txId,
  depositAmount,
  counterparty,
  onClose,
}: ManualMatchDialogProps) {
  const { addToast } = useToast();
  const approveMatch = useApproveMatchMutation(clubId);

  const membersQuery = useClubMembersQuery(clubId);
  const members = membersQuery.data;
  const titleRef = useRef<HTMLSpanElement>(null);
  const membersFailure = useLoadFailure(membersQuery, titleRef);

  // 입금자명이 있으면 검색어를 미리 채워 총무가 바로 후보를 확인하도록 돕는다(선택 사항).
  const [memberQuery, setMemberQuery] = useState(counterparty ?? '');
  const [selectedMember, setSelectedMember] = useState<ClubMember | null>(null);

  // 이름·학번 부분 일치(대소문자 무시) 검색 결과. 비어 있는 질의는 빈 배열.
  const memberSearchResults = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    if (!query) {
      return [];
    }
    return (members ?? [])
      .filter(
        (member) =>
          member.name.toLowerCase().includes(query) ||
          member.studentId.toLowerCase().includes(query),
      )
      .slice(0, MEMBER_SEARCH_LIMIT);
  }, [members, memberQuery]);

  const selectMember = (member: ClubMember) => {
    setSelectedMember(member);
    setMemberQuery('');
  };

  const clearMember = () => {
    setSelectedMember(null);
    setMemberQuery('');
  };

  const applyToBill = (bill: FeeBill) => {
    approveMatch.mutate(
      { txId, feeBillId: bill.id },
      {
        onSuccess: () => {
          addToast('입금을 적용했습니다.');
          onClose();
        },
        onError: (error) =>
          addToast(mutationErrorMessage(error, '입금 적용에 실패했습니다.'), { variant: 'error' }),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !approveMatch.isPending && onClose()}>
      <FeeDialogContent
        title={<span ref={titleRef} tabIndex={-1} className="outline-none">부원 선택 후 매칭</span>}
        description={
          <>
            입금 {formatWon(depositAmount)}을 어느 부원·청구에 적용할지 선택하세요.
            {counterparty && ` (입금자 ${counterparty})`}
          </>
        }
        busy={approveMatch.isPending}
      >

        <div className="space-y-4">
          <div className="relative flex flex-col gap-1">
            <span className="text-xs font-semibold text-charcoal-2">부원</span>
            {selectedMember ? (
              <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-line bg-graysoft px-3 py-2 text-sm text-ink">
                {selectedMember.name} · {selectedMember.studentId}
                <button
                  type="button"
                  aria-label="부원 선택 해제"
                  onClick={clearMember}
                  className="text-charcoal-3 transition-colors hover:text-danger max-md:relative max-md:before:absolute max-md:before:-inset-4 max-md:before:content-['']"
                >
                  ×
                </button>
              </span>
            ) : (
              <>
                <input
                  type="text"
                  aria-label="부원 검색"
                  placeholder="부원 이름·학번 검색"
                  value={memberQuery}
                  onChange={(event) => setMemberQuery(event.target.value)}
                  className={inputCls}
                />
                {membersFailure.isShown ? (
                  <ListLoadError
                    message="부원 명단을 불러오지 못했어요."
                    onRetry={membersFailure.retry}
                    isRetrying={membersFailure.isRetrying}
                  />
                ) : memberQuery.trim() && (
                  // 시트는 안에서 스크롤된다 — 띄워 두면 목록이 잘리고 버튼 줄에 덮여 모바일에서는 흐름 안에 펼친다.
                  <ul className="absolute left-0 top-full z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line bg-paper py-1 shadow-2 max-md:static max-md:max-h-none max-md:shadow-none">
                    {memberSearchResults.length === 0 ? (
                      <li className="px-3 py-2 text-sm text-charcoal-3">검색 결과 없음</li>
                    ) : (
                      memberSearchResults.map((member) => (
                        <li key={member.userId}>
                          <button
                            type="button"
                            onClick={() => selectMember(member)}
                            className="flex w-full items-center px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-graysoft max-md:min-h-11"
                          >
                            {member.name} · {member.studentId}
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </>
            )}
          </div>

          {selectedMember && (
            <ApplicableBills
              clubId={clubId}
              member={selectedMember}
              depositAmount={depositAmount}
              titleRef={titleRef}
              isApplying={approveMatch.isPending}
              onApply={applyToBill}
            />
          )}
        </div>

        <FeeDialogFooter status={approveMatch.isPending ? '입금 적용 중' : null}>
          <button
            type="button"
            onClick={onClose}
            disabled={approveMatch.isPending}
            className="flex-1 rounded-md border border-line py-2.5 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50"
          >
            닫기
          </button>
        </FeeDialogFooter>
      </FeeDialogContent>
    </Dialog>
  );
}

type ApplicableBillsProps = {
  clubId: number;
  member: ClubMember;
  depositAmount: number;
  /** 다시 시도가 성공하면 포커스를 받을 창 제목. */
  titleRef: RefObject<HTMLElement | null>;
  isApplying: boolean;
  onApply: (bill: FeeBill) => void;
};

function ApplicableBills({
  clubId,
  member,
  depositAmount,
  titleRef,
  isApplying,
  onApply,
}: ApplicableBillsProps) {
  const billsQuery = useClubFeeBillsQuery(clubId, { userId: member.userId, size: 50 });
  const billsPage = billsQuery.data;
  const loadFailure = useLoadFailure(billsQuery, titleRef);

  // 미납 상태이면서 잔액이 입금액 이상인 청구만 적용 가능(백엔드: 입금 ≤ 잔액).
  // 후보 판정은 저장 status — 백엔드 승인 가드(FeeStatus.unpaidRemainderSet)와 같은 축이라야
  // "후보로 떴는데 승인에서 거부"가 나지 않는다. 표기(라벨)만 displayStatus 를 쓴다.
  const applicableBills = (billsPage?.content ?? []).filter(
    (bill) => isUnpaid(bill.status) && bill.remainingAmount >= depositAmount,
  );

  if (loadFailure.isShown) {
    return <ListLoadError message="청구 목록을 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />;
  }

  if (!billsPage) {
    return (
      <div role="status" aria-label="청구 목록 불러오는 중" className="delayed-show">
        <Spinner size={16} className="text-charcoal-3" />
      </div>
    );
  }

  if (applicableBills.length === 0) {
    return (
      <p className="rounded-md bg-graysoft px-3 py-3 text-sm text-charcoal-2">
        이 부원에게 적용 가능한 미납 청구가 없어요. (잔액이 입금액 {formatWon(depositAmount)} 이상인
        청구만 적용 가능)
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {applicableBills.map((bill) => {
        const isFullPayment = bill.remainingAmount === depositAmount;
        return (
          <li
            key={bill.id}
            className="flex items-center justify-between gap-4 rounded-md bg-graysoft px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink max-md:whitespace-normal max-md:break-keep max-md:break-words">
                {bill.billingPeriod} · 잔액 {formatWon(bill.remainingAmount)}
              </p>
              <p className="mt-0.5 text-xs text-charcoal-3">
                {feeStatusLabel(bill.displayStatus)} · {isFullPayment ? '완납' : '부분납부'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApply(bill)}
              disabled={isApplying}
              className={cn(
                'shrink-0 rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-paper transition-colors hover:bg-ink-deep disabled:opacity-50 max-md:min-h-11',
              )}
            >
              이 청구에 적용
            </button>
          </li>
        );
      })}
    </ul>
  );
}
