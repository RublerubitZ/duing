'use client';

import { useApplicantNeighborsQuery } from '@duing/hooks';
import type { ApplicantsFilters } from '@duing/types';

import { toRoute } from '@/app/_lib/route';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { requestGuardedNavigation } from '@/app/_lib/useUnsavedChangesGuard';

export type ApplicantNavigationTarget = {
  clubId: number;
  recruitmentId: number;
  applicationId: number;
  filters: ApplicantsFilters;
};

/** 목록 주소와 이전·다음 지원자로 가는 동작 — 위쪽 탐색 카드(데스크탑)와 아래 고정 바(모바일)가 함께 쓴다. */
export function useApplicantNavigation({
  clubId,
  recruitmentId,
  applicationId,
  filters,
}: ApplicantNavigationTarget) {
  const router = useGuardedRouter();
  const { data: neighbors } = useApplicantNeighborsQuery(recruitmentId, applicationId, filters);

  const listPath: `/${string}` = `/manage/clubs/${clubId}/recruitments/${recruitmentId}/applicants`;
  const listQuery = filtersToQuery(filters);
  const querySuffix = listQuery ? `?${listQuery}` : '';

  const goTo = (targetApplicationId: number | null | undefined) => {
    if (!targetApplicationId) return;
    const route = toRoute(`${listPath}/${targetApplicationId}${querySuffix}`);
    // 저장하지 않은 평가가 있으면 평가 카드의 이탈 가드가 묻고 이동까지 맡는다.
    if (!requestGuardedNavigation(route)) router.push(route);
  };

  return {
    listRoute: toRoute(`${listPath}${querySuffix}`),
    hasPrevious: Boolean(neighbors?.prevApplicationId),
    hasNext: Boolean(neighbors?.nextApplicationId),
    goToPrevious: () => goTo(neighbors?.prevApplicationId),
    goToNext: () => goTo(neighbors?.nextApplicationId),
  };
}

/**
 * 목록 복귀·이전/다음 주소에 실을 조건.
 *
 * 검색어(`q`)는 빼고 비식별 조건만 싣는다 — 이름·학번이 주소에 들어가면 방문 기록·referrer·
 * 액세스 로그로 새어나간다. 검색어는 applicants 세그먼트 상태로 이어지므로 이웃 계산(filters)에는
 * 그대로 반영되고, 주소에만 빠진다.
 */
function filtersToQuery(filters: ApplicantsFilters): string {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.college) params.set('college', filters.college);
  if (filters.submittedFrom) params.set('submittedFrom', filters.submittedFrom);
  if (filters.submittedTo) params.set('submittedTo', filters.submittedTo);
  return params.toString();
}
