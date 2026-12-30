'use client';

import { useId, useRef, useState } from 'react';
import { useInterviewRoundCandidatesQuery } from '@duing/hooks';
import type { InterviewRoundCandidate } from '@duing/types';
import { RetryButton } from '@/app/_components/RetryButton';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import {
  APPLICATION_STATUS_BADGE_CLASS,
  APPLICATION_STATUS_OPERATOR_LABEL,
} from '@/app/_constants/application-status';
import { COLLEGE_DISPLAY_NAME, GRADE_DISPLAY_NAME } from '@duing/types';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { WizardFooter } from './WizardFooter';

// Step1: 면접 라운드 대상 후보 선정 (ephemeral — 서버에 저장하지 않음).
// 미결정(SUBMITTED·ON_HOLD) / 면접 대상(INTERVIEW_PENDING) 그룹 헤더로 분리.
// 기본 includeUndecided=true (정기 wizard 진입 §10.3).
//
// 선택 상태는 RoundWizard 가 Map<number, InterviewRoundCandidate> 로 보유.
// 토글로 화면에서 필터링돼도 이미 선택된 미결정 후보는 맵에서 유지된다.
// 토글 off 상태에서도 미결정 선택 항목을 하단에 칩으로 표시하고 개별 해제 가능.

/** 미결정 = 아직 면접 대상/최종 결정 전인 지원 (SUBMITTED·ON_HOLD) — RoundWizard 도 사용. */
export function isUndecidedCandidate(candidate: InterviewRoundCandidate): boolean {
  return candidate.status === 'SUBMITTED' || candidate.status === 'ON_HOLD';
}

type Props = {
  recruitmentId: number;
  /** applicationId → 선택된 후보 레코드 (RoundWizard 보유) — 아직 손대지 않았으면 null */
  chosenMap: Map<number, InterviewRoundCandidate> | null;
  preselectedApplicationIds: number[];
  onSelectionMapChange: (nextMap: Map<number, InterviewRoundCandidate>) => void;
  onNext: () => void;
};

export function Step1Candidates({
  recruitmentId,
  chosenMap,
  preselectedApplicationIds,
  onSelectionMapChange,
  onNext,
}: Props) {
  const isBelowMd = useIsBelowMd();
  const [includeUndecided, setIncludeUndecided] = useState(true);
  const candidatesQuery = useInterviewRoundCandidatesQuery(recruitmentId, includeUndecided);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const loadFailure = useLoadFailure(withoutStaleData(candidatesQuery), headingRef);

  const candidates = candidatesQuery.data ?? [];
  // 손대기 전에는 목록을 따라간다 — 초안을 폐기해 돌아온 사람은 더해지고, 그사이 다른 라운드에 든 사람은 빠진다.
  const selectedMap =
    chosenMap ??
    new Map(
      candidates
        .filter((candidate) => preselectedApplicationIds.includes(candidate.applicationId))
        .map((candidate) => [candidate.applicationId, candidate]),
    );

  const undecidedCandidates = candidates.filter(isUndecidedCandidate);
  const interviewPendingCandidates = candidates.filter(
    (candidate) => candidate.status === 'INTERVIEW_PENDING',
  );

  const toggleCandidate = (candidate: InterviewRoundCandidate) => {
    const next = new Map(selectedMap);
    if (next.has(candidate.applicationId)) {
      next.delete(candidate.applicationId);
    } else {
      next.set(candidate.applicationId, candidate);
    }
    onSelectionMapChange(next);
  };

  const toggleAll = (group: InterviewRoundCandidate[], checked: boolean) => {
    const next = new Map(selectedMap);
    if (checked) {
      for (const candidate of group) {
        next.set(candidate.applicationId, candidate);
      }
    } else {
      for (const candidate of group) {
        next.delete(candidate.applicationId);
      }
    }
    onSelectionMapChange(next);
  };

  // 현재 화면에 없는 선택된 미결정 후보 (토글 off 시 보존 안내용)
  const visibleIds = new Set(candidates.map((candidate) => candidate.applicationId));
  const hiddenSelectedUndecided = Array.from(selectedMap.values()).filter(
    (candidate) => isUndecidedCandidate(candidate) && !visibleIds.has(candidate.applicationId),
  );

  const canProceed = selectedMap.size > 0;

  const renderGroup = (
    groupLabel: string,
    groupCandidates: InterviewRoundCandidate[],
  ) => {
    if (groupCandidates.length === 0) return null;

    const allSelected = groupCandidates.every((candidate) =>
      selectedMap.has(candidate.applicationId),
    );

    return (
      <div key={groupLabel} className="space-y-2 max-md:card max-md:p-2">
        <div className="flex items-center gap-2 pb-1 max-md:relative max-md:min-h-11 max-md:px-2 max-md:pb-0">
          {/* 눌리는 영역만 44px — 사방 음수 여백이라 배치 자리는 체크박스 16px 그대로(제목 위치 불변). 모바일은 제목 줄 전체가 눌린다 */}
          <label className="-m-3.5 max-md:-m-3 grid h-11 w-11 shrink-0 cursor-pointer place-items-center max-md:after:absolute max-md:after:inset-0">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(event) => toggleAll(groupCandidates, event.target.checked)}
              className="h-4 w-4 rounded border-line max-md:h-5 max-md:w-5"
              aria-label={`${groupLabel} 전체 선택`}
            />
          </label>
          <h3 className="text-sm font-semibold text-charcoal max-md:break-keep">{groupLabel}</h3>
          <span className="text-xs text-charcoal-3 max-md:shrink-0 max-md:text-[13px]">({groupCandidates.length}명)</span>
        </div>
        <ul className="space-y-1">
          {groupCandidates.map((candidate) => {
            const isSelected = selectedMap.has(candidate.applicationId);
            const badgeClass = APPLICATION_STATUS_BADGE_CLASS[candidate.status];
            const statusLabel =
              APPLICATION_STATUS_OPERATOR_LABEL[candidate.status] ??
              candidate.status;

            return (
              <li key={candidate.applicationId}>
                {/* 행 전체(패딩 포함)가 눌린다. 모바일만 44px, PC(lg)는 기존 36px. 토글은 input onChange 1회뿐 —
                    라벨 클릭은 click 이 두 번 오므로 라벨에 부수효과 핸들러를 달지 않는다 */}
                <label
                  className={cn(
                    'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-cream max-md:px-2 lg:min-h-0',
                    isSelected && 'bg-cream',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleCandidate(candidate)}
                    aria-label={`${candidate.userName} 선택`}
                    className="h-4 w-4 shrink-0 rounded border-line max-md:h-5 max-md:w-5"
                  />
                  {/* lg 미만은 이름 아래 학과·학년을 글줄로 잇는다(한 줄에 다 넣으면 이름·학년이 글자 단위로 꺾였다).
                      PC(lg)는 lg:contents 로 감싼 칸이 사라져 기존 한 줄 배치 그대로 — 사이 공백은 flex 에서 그려지지 않는다 */}
                  <span className="min-w-0 break-keep [overflow-wrap:anywhere] lg:contents">
                    <span className="block font-medium text-ink-deep">{candidate.userName}</span>
                    <span className="text-charcoal-3 max-md:text-[13px]">
                      {COLLEGE_DISPLAY_NAME[candidate.college]} · {candidate.major}
                    </span>{' '}
                    <span className="text-charcoal-3 max-md:text-[13px]">{GRADE_DISPLAY_NAME[candidate.grade]}</span>
                  </span>
                  <span className={cn(badgeClass, 'ml-auto shrink-0 px-2 py-0.5 text-[11px] max-md:text-xs')}>
                    {statusLabel}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const groups = [
    renderGroup(
      `미결정(${APPLICATION_STATUS_OPERATOR_LABEL.SUBMITTED}·${APPLICATION_STATUS_OPERATOR_LABEL.ON_HOLD})`,
      undecidedCandidates,
    ),
    renderGroup(APPLICATION_STATUS_OPERATOR_LABEL.INTERVIEW_PENDING, interviewPendingCandidates),
  ];

  if (loadFailure.isShown) {
    return (
      <div className="p-4">
        <p id={loadFailureId} role="alert" className="text-sm text-coral-deep">
          후보 목록을 불러오지 못했습니다.
        </p>
        <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
      </div>
    );
  }

  // 미리 고를 사람이 있으면 새 목록을 기다린다 — 옛 목록에서 건드리면 고르기가 그 목록에 굳어, 대기열로 막 돌아온 사람이 빠진다.
  const isAwaitingPreselection =
    chosenMap === null && preselectedApplicationIds.length > 0 && candidatesQuery.isFetching;
  if (candidatesQuery.isPending || isAwaitingPreselection) {
    return <LoadingGate label="후보 목록 불러오는 중" className="min-h-0 py-8" />;
  }

  return (
    <div className="space-y-6 max-md:space-y-3">
      <div className="flex items-center justify-between">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">대상 선정</h2>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-charcoal-2 max-md:min-h-11 max-md:pr-3">
          <input
            type="checkbox"
            aria-label="미결정 포함"
            checked={includeUndecided}
            onChange={(event) => {
              // 목록이 바뀌기 전에 미리 고른 사람을 굳힌다 — 미결정을 숨겨도 고른 사람은 남는다.
              onSelectionMapChange(selectedMap);
              setIncludeUndecided(event.target.checked);
            }}
            className="h-4 w-4 rounded border-line max-md:h-5 max-md:w-5"
          />
          미결정 포함
        </label>
      </div>

      {candidates.length === 0 ? (
        <p className="text-sm text-charcoal-3 max-md:card max-md:p-4">후보가 없습니다.</p>
      ) : (
        <div className="space-y-4 max-md:space-y-3">
          {/* 모바일은 이미 면접 대상인 사람을 먼저 — 미결정이 길면 아래로 한참 밀린다 */}
          {isBelowMd ? groups.reverse() : groups}
        </div>
      )}

      {/* 토글 off 상태에서 화면에 안 보이지만 이미 선택된 미결정 후보 안내 */}
      {hiddenSelectedUndecided.length > 0 && (
        <div className="space-y-2 rounded-md border border-warm/40 bg-warm/10 px-3 py-2">
          <p className="text-xs text-warm-deep max-md:break-keep max-md:text-[13px]">
            화면에 표시되지 않지만 선택된 미결정 후보 {hiddenSelectedUndecided.length}명:
          </p>
          <ul className="flex flex-wrap gap-1">
            {hiddenSelectedUndecided.map((candidate) => (
              <li key={candidate.applicationId}>
                <button
                  type="button"
                  onClick={() => toggleCandidate(candidate)}
                  aria-label={`${candidate.userName} 선택 해제`}
                  className="flex items-center gap-1 rounded-full bg-warm/20 px-2 py-0.5 text-xs text-warm-deep max-md:min-h-11 max-md:px-3.5 max-md:text-[13px] hover:ring-1 hover:ring-inset hover:ring-warm-deep/40"
                >
                  {candidate.userName}
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <WizardFooter className="flex items-center justify-between pt-4">
        <span className="text-sm text-charcoal-2 max-md:break-keep">
          {selectedMap.size > 0 ? (
            <>
              {selectedMap.size}명 선택
              {hiddenSelectedUndecided.length > 0 && (
                <span className="ml-1 text-warm-deep max-md:ml-0 max-md:block max-md:text-[13px]">
                  (미결정 {hiddenSelectedUndecided.length}명 포함)
                </span>
              )}
            </>
          ) : (
            '후보를 선택하세요'
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            onSelectionMapChange(selectedMap);
            onNext();
          }}
          disabled={!canProceed}
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          다음
        </button>
      </WizardFooter>
    </div>
  );
}
