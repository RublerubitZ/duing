'use client';

import { ChevronRight } from 'lucide-react';

import { formatDateKst } from '@duing/hooks';

import { cn } from '@/app/_lib/cn';

import type { JoinRequestTableProps } from './JoinRequestTable';

type Props = Omit<JoinRequestTableProps, 'emptyMessage'>;

const CHECKBOX_CLASS =
  'h-5 w-5 cursor-pointer accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

/** 모바일(768px 미만) 가입 요청 목록. 사용 코드와 기수는 상세 시트에서 본다. */
export function JoinRequestCardList({
  requests,
  selectable,
  selectedIds,
  onToggleSelect,
  onToggleAll,
  onOpenDetail,
}: Props) {
  const allSelected = requests.every((each) => selectedIds.has(each.joinRequestId));
  const someSelected = requests.some((each) => selectedIds.has(each.joinRequestId));

  return (
    <>
      {selectable && (
        // 왼쪽 여백 14px + 체크박스 20px — 아래 카드의 체크박스(48px 칸 가운데)와 세로로 맞는다.
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3.5 pl-3.5 pr-3 text-[13px] text-charcoal-2">
          <input
            ref={(input) => {
              if (input) input.indeterminate = someSelected && !allSelected;
            }}
            type="checkbox"
            checked={allSelected}
            onChange={onToggleAll}
            className={CHECKBOX_CLASS}
          />
          전체 선택
        </label>
      )}
      <ul className="space-y-3">
        {requests.map((joinRequest) => (
          <li key={joinRequest.joinRequestId} className="card flex">
            {selectable && (
              <label className="grid w-12 shrink-0 cursor-pointer place-items-center">
                <input
                  type="checkbox"
                  aria-label={`${joinRequest.userName} 선택`}
                  checked={selectedIds.has(joinRequest.joinRequestId)}
                  onChange={() => onToggleSelect(joinRequest.joinRequestId)}
                  className={CHECKBOX_CLASS}
                />
              </label>
            )}
            {/* 이름을 따로 붙이지 않는다 — 붙이면 학과·학번이 읽히지 않아 이름이 같은 두 사람을 구분할 수 없다. */}
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => onOpenDetail(joinRequest.joinRequestId)}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-3 rounded-lg py-3 pr-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
                !selectable && 'pl-4',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[15px] font-semibold text-ink-deep">
                  {joinRequest.userName}
                  {/* 운영진 손을 거치지 않고 승인된 요청이라, 표시가 없으면 승인 경위를 알 길이 없다. */}
                  {joinRequest.autoApproved && (
                    <span className="ml-1.5 inline-block rounded-full bg-sage-mist px-2 py-0.5 text-xs font-medium text-ink">
                      자동 승인
                    </span>
                  )}
                </span>{' '}
                <span className="mt-0.5 block text-[13px] text-charcoal-2">{joinRequest.major}</span>{' '}
                <span className="mt-0.5 block text-xs tabular-nums text-charcoal-3">
                  {joinRequest.studentId} · {formatDateKst(joinRequest.requestedAt)} 요청
                </span>
              </span>
              <ChevronRight size={18} aria-hidden className="shrink-0 text-charcoal-3" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
