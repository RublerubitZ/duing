'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { useRoutePathname } from '@/app/_lib/useRoutePathname';
import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';

import {
  clubDetailQueryOptions,
  clubHeroActivitiesQueryOptions,
  useApiClient,
  useClubListQuery,
  useFavoriteIdsQuery,
  useWriteRecommendationWish,
} from '@duing/hooks';
import { isBackNavigationPending } from '@/app/_lib/backNavigationViewTransition';
import { useEnteredFromSkeleton } from '@/app/_lib/useEnteredFromSkeleton';
import { useFavoriteToggleFlow } from '@/app/_lib/useFavoriteToggleFlow';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { useSeededAuthStatus } from '@/app/_lib/useSeededAuthStatus';
import type { ClubDayOfWeek } from '@duing/types';

import { AdSenseUnit } from '@/app/_components/AdSenseUnit';
import { isAiRecommendationEnabled } from '@/app/_lib/aiRecommendation';
import { cn } from '@/app/_lib/cn';
import { SEARCH_KEYWORD_MAX_LENGTH } from '@/app/_lib/searchKeyword';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Sparkle, SparkleFull } from '../../_components/Sparkle';
import { COLLEGE_OPTIONS, collegeDisplayName } from '../../_lib/college';
import { toRoute } from '../../_lib/route';
import { AiFinderLink, aiFinderRowClass } from '../_components/AiFinderLink';
import { ClubCard } from '../_components/ClubCard';
import { ClubListSkeletonItems } from '../_components/ClubExploreSkeleton';
import { ClubListItem } from '../_components/ClubListItem';
import { summaryToClub } from '../_lib/clubAdapter';
import { WISH_MAX_LENGTH } from '../../recommend/_lib/wish';
import { CLUB_SEARCH_PLACEHOLDER, DIVISIONS, SCOPE_CLUB_LABEL, type Division } from '../_lib/clubs';
import { dayLabel, ORDER as DAY_ORDER } from '../_lib/activeDaysLabel';
import {
  CATEGORY_OPTIONS,
  DEFAULT_EXPLORE_PARAMS,
  EXPLORE_PAGE_SIZE,
  RECRUITMENT_LABEL,
  categoryLabel,
  hasNonFavoriteFilters,
  parseExploreParams,
  serializeExploreParams,
  toApiParams,
  type DivisionFilter,
  type ExploreParams,
  type RecruitmentFilter,
  type Scope,
  type SortKey,
} from '../_lib/exploreParams';
import {
  CARD_GRID_CLASS,
  CATEGORY_TAB_CLASS,
  FAVORITE_CHIP_CLASS,
  FILTER_BUTTON_CLASS,
  LIST_TOOLBAR_CLASS,
  SCOPE_SEGMENTS,
  SCOPE_SEGMENT_CLASS,
  SORT_OPTIONS,
  SORT_SELECT_CLASS,
  STAGGER_WINDOW_MS,
  isServerExploreListOnScreen,
  staggerStyle,
} from '../_lib/exploreUi';

/** 등장 스태거 게이트 — 처음 정착한 목록의 조건(직렬화한 탐색 파라미터)과, 그 뒤로 조건이 바뀐 적이 있는지. */
type StaggerGate = { firstSettledCondition: string | null; locked: boolean };

const Icon = {
  search: (props: React.SVGProps<SVGSVGElement>) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
  chev: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  ),
  arrowLeft: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  ),
  arrowRight: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  ),
  check: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  sliders: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="7" y1="12" x2="17" y2="12" />
      <line x1="10" y1="17" x2="14" y2="17" />
    </svg>
  ),
  heart: (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} aria-hidden>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  ),
};

/** 모바일 목록의 인피드 광고 자리 — 이 행 수 뒤에 한 번. 한 쪽(20개)에 광고는 하나뿐이다. */
const FEED_AD_AFTER_ROWS = 5;

export function ClubExplorePage() {
  const router = useGuardedRouter();
  const searchParams = useSearchParams();
  // 목록 가드(스펙 P1 §3.3) — 인터셉트 상세(/clubs/<id>)가 열린 동안 이 목록은 숨은 채 마운트돼 있다. 그 주소의 빈 쿼리를 받아들이면
  // 기본 필터로 다시 받고 다시 그리므로, 탐색 주소(/clubs — 끝 슬래시는 정규화 훅이 접는다)일 때만 live 쿼리를 쓰고 아니면 마지막으로
  // 커밋된 목록 쿼리를 쓴다. 목록은 보일 때만 새로 마운트되므로(ClubsSlotFrame) 첫 값은 마운트 때의 live 쿼리다.
  const isExplorePath = useRoutePathname() === '/clubs';
  const liveSearch = searchParams?.toString() ?? '';
  const committedListSearchRef = useRef(liveSearch);
  useEffect(() => {
    if (isExplorePath) committedListSearchRef.current = liveSearch;
  }, [isExplorePath, liveSearch]);
  const listSearch = isExplorePath ? liveSearch : committedListSearchRef.current;
  const params = useMemo<ExploreParams>(
    () => parseExploreParams(new URLSearchParams(listSearch)),
    [listSearch],
  );

  /** 검색 인풋은 입력 중 URL 을 흔들지 않도록 별도 로컬 상태로 둔다 */
  const [keywordDraft, setKeywordDraft] = useState(params.keyword);
  /** 모바일 필터 바텀시트 — "동아리 N곳 보기"로 닫기 위해 제어 상태로 둔다 */
  const [filterOpen, setFilterOpen] = useState(false);

  const updateParams = useCallback(
    (patch: Partial<ExploreParams>) => {
      // 숨은 목록(인터셉트 상세가 열린 동안)은 주소를 바꾸지 않는다 — 보정 effect 같은 백그라운드 replace 가 상세를 닫는다(§3.3).
      if (!isExplorePath) return;
      const next: ExploreParams = { ...DEFAULT_EXPLORE_PARAMS, ...params, ...patch };
      const query = serializeExploreParams(next);
      router.replace(toRoute(`/clubs${query ? `?${query}` : ''}`), { scroll: false });
    },
    [isExplorePath, params, router],
  );

  const authStatus = useSeededAuthStatus();
  /** 찜 필터 + 미인증 — 목록 쿼리를 보내지 않는다. 비로그인 401 은 전역 리프레시
      플로우를 깨우므로 요청 차단이 1차 방어다(스펙 §비로그인 처리). */
  const requiresLoginForFavorite = params.favorite && authStatus !== 'authenticated';
  const clubListQuery = useClubListQuery(toApiParams(params, EXPLORE_PAGE_SIZE), {
    enabled: !requiresLoginForFavorite,
  });
  // 스태거를 재생하는 마운트 — 마운트 때 값으로 고정된다. 둘 중 하나면 재생한다.
  // ① 데이터 없이 마운트(로딩·대기) — 스켈레톤을 거친 첫 도착이다. isLoading 이 아닌 isPending 이라, 인증을 기다리며
  //    꺼져 있던 찜 필터 쿼리도 첫 목록이 오면 연출한다. 뒤로 가기여도 기다림을 거친 도착이라 재생한다.
  // ② 앞으로 들어왔고(뒤로·앞으로 가기 아님) 서버 목록을 바꿔 끼우는 교체가 아님 — 시드·캐시가 있어도 앱 안 이동은
  //    떠오른다. 첫 로드에서는 서버 목록(ClubExploreFallback)이 이미 첫 화면에서 떠올랐으므로, 그것을 바꿔 끼우는 이
  //    마운트는 다시 재생하지 않는다(같은 카드가 두 번 떠오르지 않게).
  //    마운트 순간 문서를 읽어도 하이드레이션 불일치가 없다 — 이 화면은 useSearchParams 로 Suspense 경계까지 클라이언트
  //    렌더라 서버에서 그려지지 않는다(서버 HTML 은 ClubExploreFallback). cacheComponents 를 켜면 이 전제를 다시 본다.
  const mountedWithoutData = useEnteredFromSkeleton(clubListQuery.isPending);
  const [entersForward] = useState(() => !isBackNavigationPending() && !isServerExploreListOnScreen());
  const playsStaggerOnFirstSettle = mountedWithoutData || entersForward;
  // 찜 필터 교집합(likedIds)과 조회 실패 판정용으로 ids 를 직접 구독한다 — 같은 쿼리 키라 플로우 훅과 캐시를 공유한다.
  const favoriteIdsQuery = useFavoriteIdsQuery();
  // 토글 동작(방향 가드·로그인 이동·401 처리·PostHog)은 하트 버튼과 공용 플로우로 공유한다.
  const favoriteFlow = useFavoriteToggleFlow();
  const isFavoriteDirectionUnknown = favoriteFlow.isDirectionUnknown;
  // 찜 목록 조회가 실패해 방향을 끝내 모를 때만 하트를 반투명(disabled)으로 둔다. 응답을 기다리는 동안은
  // 겉모습을 바꾸지 않는다(정상 → 반투명 → 정상 깜빡임, #1360) — 그 사이 카드는 aria-disabled 로 알리고 클릭 핸들러가
  // 토글을 건너뛴다(플로우의 toggle 도 무시).
  const isFavoriteDirectionUnavailable = isFavoriteDirectionUnknown && favoriteIdsQuery.isError;

  const likedIds = useMemo(() => new Set(favoriteIdsQuery.data ?? []), [favoriteIdsQuery.data]);

  const visibleClubs = useMemo(() => {
    const clubs = (clubListQuery.data?.content ?? []).map(summaryToClub);
    // 찜 필터 중엔 낙관적 ids 캐시와 교차해 찜 해제 카드를 재요청 없이 즉시 제거한다.
    // ids 미로딩(undefined) 동안은 교차하지 않는다 — 빈 Set 교차는 전체를 지워 화면이 번쩍인다.
    if (!params.favorite || favoriteIdsQuery.data === undefined) return clubs;
    return clubs.filter((clubItem) => likedIds.has(clubItem.id));
  }, [clubListQuery.data, params.favorite, favoriteIdsQuery.data, likedIds]);

  // 마지막 페이지에서 찜 해제 등으로 총 페이지가 줄면 범위 밖 page 를 마지막 유효 페이지로 보정한다.
  // placeholder(이전 필터의 stale totalPages)로는 보정하지 않는다. totalPages 0(결과 없음)은
  // 빈 상태 렌더에 맡긴다.
  useEffect(() => {
    if (!clubListQuery.data || clubListQuery.isPlaceholderData) return;
    const knownTotalPages = clubListQuery.data.totalPages;
    if (knownTotalPages > 0 && params.page > knownTotalPages) {
      updateParams({ page: knownTotalPages });
    }
  }, [clubListQuery.data, clubListQuery.isPlaceholderData, params.page, updateParams]);

  // 첫 목록이 정착한 뒤 재생 시간 동안만 카드 래퍼에 스태거를 둔다(필터·정렬·페이지 이동은 반복 액션이라 제외).
  // keepPreviousData 라 조건 변경 중에도 data 는 이전 목록으로 truthy 하게 남으므로, isPlaceholderData 가 풀린
  // "정착" 시점을 기준으로 본다.
  // 판정은 목록 객체가 아니라 조건(직렬화한 탐색 파라미터)으로 한다 — 시드·캐시 마운트는 곧바로 다시 받아오는데
  // (updatedAt 0·30초 stale), 같은 조건의 응답이 다른 객체로 와도 재생 중인 카드를 끊지 않게. 첫 정착 뒤 조건이 바뀌면
  // 새 목록이 정착하기 전(이전 목록 딤 구간)이라도 바로 잠근다. 불리언 플래그를 렌더 도중 뒤집는 방식은
  // 쓰지 않는다 — StrictMode 의 이중 렌더에서 커밋되는 쪽은 두 번째 렌더라, 첫 렌더가 세운 플래그를 보고 클래스를 도로
  // 떨어뜨린다. 조건 비교는 몇 번을 다시 그려도 답이 같다.
  // 재생 시간이 지나면 클래스를 뗀다 — 그 뒤 같은 조건의 재요청이 카드 순서를 바꿔 React 가 노드를 옮길 때, 옮겨진
  // 노드에 클래스가 남아 있으면 애니메이션이 처음부터 다시 돌 수 있어 그 가능성을 없앤다.
  const listCondition = serializeExploreParams(params);
  const staggerGateRef = useRef<StaggerGate>({ firstSettledCondition: null, locked: false });
  const staggerGate = staggerGateRef.current;
  const isListSettled = clubListQuery.data !== undefined && !clubListQuery.isPlaceholderData;
  if (!staggerGate.locked) {
    if (staggerGate.firstSettledCondition === null) {
      if (isListSettled) staggerGate.firstSettledCondition = listCondition;
    } else if (staggerGate.firstSettledCondition !== listCondition) {
      staggerGate.locked = true;
    }
  }
  const isMobileExplore = useIsBelowMd();
  const [staggerWindowOver, setStaggerWindowOver] = useState(false);
  const isStaggering =
    playsStaggerOnFirstSettle
    && !staggerGate.locked
    && !staggerWindowOver
    && staggerGate.firstSettledCondition !== null;
  useEffect(() => {
    if (!isStaggering) return;
    const timer = window.setTimeout(() => setStaggerWindowOver(true), STAGGER_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [isStaggering]);

  const totalElements = clubListQuery.data?.totalElements ?? 0;
  const totalPages = clubListQuery.data?.totalPages ?? 0;
  /** 모바일 "지금 N곳 모집 중" — 현재 페이지(EXPLORE_PAGE_SIZE개)가 아니라 현재 필터 조건 전체에서 모집중인
      동아리 수를 서버 count(totalElements)로 센다. size=1 이라 목록 페이로드는 최소. */
  const recruitingCountQuery = useClubListQuery(
    toApiParams({ ...params, recruitment: 'available', page: 1 }, 1),
    { enabled: !requiresLoginForFavorite },
  );
  const recruitingTotal = recruitingCountQuery.data?.totalElements;
  const activeFilterCount =
    (params.favorite ? 1 : 0) +
    (params.recruitment !== 'all' ? 1 : 0) +
    (params.scope !== '전체' ? 1 : 0) +
    (params.division !== '전체' ? 1 : 0) +
    (params.college !== null ? 1 : 0) +
    params.activeDays.length;
  /** 데스크탑 활성 필터 칩 행 노출 여부 — 비면 행 자체를 안 그려 카드가 위에서 시작한다.
      activeFilterCount(모바일 배지)와 다른 이유: ① keyword·category 를 배지는 안 세지만
      칩으로는 그린다 ② 분과 칩은 중앙 스코프에서만 그려지므로 scope 조건이 겸한다(별도
      division 조건을 두면 수동 URL ?division=… 에서 칩 없는 "필터:" 고아 행이 생긴다)
      ③ 요일은 전체 선택 시 칩을 안 그린다 ④ 찜은 배지엔 세지만(모바일에선 바텀시트 안에만
      있어 배지가 유일한 상태 표시) 칩으로는 안 그린다 — 데스크탑은 찜 토글 칩이 상시
      노출되어 그 자체가 상태 표시다. */
  const hasActiveFilterChips =
    params.scope !== '전체' ||
    params.keyword !== '' ||
    params.recruitment !== 'all' ||
    params.college !== null ||
    params.category !== null ||
    (params.activeDays.length > 0 && params.activeDays.length < DAY_ORDER.length);

  const handleToggleLike = favoriteFlow.toggle;

  // 카드 누름 선조회(스펙 P1 §3.4) — 인터셉트 상세 셸은 데이터 없이 마운트한다. 누르는 순간(pointerdown) 받아 두면 흔한 진입은
  // 커밋 때 데이터가 있어 스켈레톤 없이 히어로가 그려진다(데스크탑 로고는 이미지로 착지). 훅과 같은 쿼리 옵션이라 신선한 캐시면
  // 요청하지 않고, 진행 중이면 같은 요청을 함께 쓴다. 터치가 스크롤로 넘어가도(pointercancel) 취소하지 않는다 — 5분 신선이라 곧
  // 그 카드를 누르면 쓰인다. 키보드·포커스·뷰포트 선조회는 하지 않는다(Tab 이동·카드 20장마다 요청이 나간다).
  const queryClient = useQueryClient();
  const apiClient = useApiClient();
  const prefetchClubEntry = (event: React.PointerEvent<HTMLAnchorElement>, clubId: number) => {
    // 보조 버튼·수정키는 새 탭(하드 로드 — 인터셉트 없음)이고, 카드 안 버튼(하트)은 이동하지 않는다.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('button') !== null) return;
    void queryClient.prefetchQuery(clubDetailQueryOptions(apiClient, clubId));
    // 대표 활동은 마우스·펜만 — 데스크탑 첫 화면에 걸리고, 터치(모바일)는 접힌 아래라 스크롤 시작 낭비를 상세 1건으로 묶는다.
    if (event.pointerType !== 'touch') {
      void queryClient.prefetchQuery(clubHeroActivitiesQueryOptions(apiClient, clubId));
    }
  };

  /** 로그인 후 찜 필터가 켜진 채 돌아오도록 next 에 favorite=true 를 얹는다. */
  const favoriteLoginHref = useMemo(() => {
    const query = serializeExploreParams({ ...params, favorite: true });
    return toRoute(`/login?next=${encodeURIComponent(`/clubs?${query}`)}`);
  }, [params]);

  const handleFavoriteFilterToggle = () => {
    // 미인증에서 찜 필터를 켜는 것은 곧 로그인이 필요하다는 뜻이라 바로 로그인으로 보낸다.
    if (!params.favorite && authStatus === 'unauthenticated') {
      router.push(favoriteLoginHref);
      return;
    }
    updateParams({ favorite: !params.favorite, page: 1 });
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    updateParams({ keyword: keywordDraft.trim().slice(0, SEARCH_KEYWORD_MAX_LENGTH), page: 1 });
  };

  const handleScopeChange = (scope: Scope) => {
    updateParams({ scope, division: '전체', college: null, page: 1 });
  };

  const handleDivisionChange = (division: DivisionFilter) => {
    updateParams({ division, page: 1 });
  };

  const handleRecruitmentSelect = (value: RecruitmentFilter) => {
    updateParams({
      recruitment: params.recruitment === value ? 'all' : value,
      page: 1,
    });
  };

  const handleResetFilters = () => {
    setKeywordDraft('');
    updateParams({ ...DEFAULT_EXPLORE_PARAMS });
  };

  const handleToggleActiveDay = (day: ClubDayOfWeek) => {
    const current = params.activeDays;
    const next = current.includes(day)
      ? current.filter((value) => value !== day)
      : [...current, day];
    updateParams({ activeDays: next, page: 1 });
  };

  const handleSortChange = (value: string) => {
    if (value === 'RECOMMENDED' || value === 'DEADLINE_SOON' || value === 'ALPHABETICAL') {
      updateParams({ sort: value, page: 1 });
    }
  };

  // 모바일 목록 행 — 세로 리스트는 래퍼가 플렉스 아이템으로 들어가 폭이 그대로 늘어난다(gap 도 동일). index 는 목록 전체 순번(스태거).
  const renderMobileRow = (club: (typeof visibleClubs)[number], index: number) => (
    <div
      key={club.id}
      className={cn(isStaggering && 'enter-stagger')}
      style={staggerStyle(index)}
    >
      <ClubListItem
        club={club}
        liked={likedIds.has(club.id)}
        isLikeBusy={
          isFavoriteDirectionUnavailable ||
          (favoriteFlow.isPending && favoriteFlow.pendingClubId === club.id)
        }
        // 방향을 모르는 동안 — 카드는 aria-disabled 로 알리고 핸들러가 토글을 건너뛰며, 하트 팝도 재생하지 않는다.
        isFavoriteStateReady={!isFavoriteDirectionUnknown}
        onLikeToggle={handleToggleLike}
        onPointerDown={(event) => prefetchClubEntry(event, club.id)}
      />
    </div>
  );

  return (
    <div>
      {/* 데스크탑·모바일 모두 카드 위 행은 서버 기본 목록(ClubExploreFallback)이 그대로 따라 그린다 — 컨트롤·행 클래스는
          exploreUi 공용 상수로 묶여 있고, 그 밖의 행(섹션·제목 블록 등)을 고치면 fallback 도 맞춘다. 어긋나면 교체 순간
          카드가 움직인다. */}
      {/* ─── 데스크탑 (md+) — 기존 카드형 레이아웃(원본 유지) ─── */}
      <div className="hidden md:block">
      <section className="bg-cream pt-page-top pb-7">
        <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10">
          <div className="flex items-end justify-between mb-7">
            <div>
              <h1 className="text-[48px] mb-3">
                {totalElements > 0 ? `${totalElements}개 동아리를 둘러보세요` : '동아리를 둘러보세요'}
                <SparkleFull
                  size={28}
                  color="var(--sage)"
                  className="inline-block ml-2.5 align-middle"
                />
              </h1>
              <p className="text-[15px] text-charcoal-2">
                관심사·요일·인원 규모로 필터링할 수 있어요.
              </p>
            </div>

            {/* 검색 폼 옆 AI 추천 링크 — ClubExploreFallback 의 같은 행과 맞춘다. 좁은 폭에서는 제목이 눌리지 않게 폼 아래로 간다. */}
            <div className={aiFinderRowClass()}>
              <form
                onSubmit={handleSearchSubmit}
                className="flex items-center gap-2 p-1 w-[360px] bg-paper rounded-[14px] border border-field focus-within:border-ink focus-within:ring-[3px] focus-within:ring-ink/15"
              >
                <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5">
                  <Icon.search className="text-charcoal-3 w-[18px] h-[18px]" />
                  <input
                    value={keywordDraft}
                    maxLength={SEARCH_KEYWORD_MAX_LENGTH}
                    onChange={(event) => setKeywordDraft(event.target.value)}
                    placeholder={CLUB_SEARCH_PLACEHOLDER}
                    aria-label="동아리 검색"
                    className="flex-1 border-none outline-none text-sm bg-transparent"
                    style={{ fontFamily: 'inherit' }}
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm">검색</button>
              </form>
              <AiFinderLink className="h-12 rounded-md" />
            </div>
          </div>

          <div className="flex gap-1.5 mb-4">
            {SCOPE_SEGMENTS.map((segment) => {
              const on = segment.key === params.scope;
              return (
                <button
                  key={segment.key}
                  type="button"
                  onClick={() => handleScopeChange(segment.key)}
                  className={SCOPE_SEGMENT_CLASS(on)}
                >
                  {segment.key === '전체' ? '전체' : SCOPE_CLUB_LABEL[segment.key]}
                  {on && (
                    <span className="text-[11px] text-sage font-medium">
                      · {segment.hint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {params.scope === '중앙' ? (
            <div className="flex gap-2 flex-wrap items-center">
              <span className="text-[11.5px] font-bold text-charcoal-3 mr-1">분과</span>
              {(['전체', ...DIVISIONS] as DivisionFilter[]).map((option) => {
                const on = option === params.division;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => handleDivisionChange(option)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13.5px] font-semibold border ${on ? 'bg-sage-mist text-ink-deep border-ink-deep' : 'bg-paper text-charcoal-2 border-line'}`}
                  >
                    {option}{option !== '전체' && '분과'}
                    {on && <Sparkle size={11} color="var(--ink-deep)" />}
                  </button>
                );
              })}
            </div>
          ) : params.scope === '학과' ? (
            <div className="flex gap-2 flex-wrap items-center">
              <span className="text-[11.5px] font-bold text-charcoal-3 mr-1">단과대학</span>
              {COLLEGE_OPTIONS.map((option) => {
                const on = option.code === params.college;
                return (
                  <button
                    key={option.code}
                    type="button"
                    onClick={() =>
                      updateParams({ college: on ? null : option.code, page: 1 })
                    }
                    className={`px-4 py-2 rounded-full text-[13.5px] font-semibold border ${on ? 'bg-sage-mist text-ink-deep border-ink-deep' : 'bg-paper text-charcoal-2 border-line'}`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>

      <section className="pt-6 pb-20">
        <div className="max-w-layout mx-auto grid grid-cols-[256px_1fr] gap-8 px-4 sm:px-6 md:px-10">
          <aside>
            <div className="sticky top-6 bg-paper rounded-[18px] forced-colors:border px-[22px] py-5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-base font-body text-ink-deep">필터</h3>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs font-semibold text-charcoal-3 hover:text-ink"
                >
                  초기화
                </button>
              </div>

              <FilterGroup title="카테고리">
                {CATEGORY_OPTIONS.map((option) => (
                  <FilterRow
                    key={option.value}
                    label={option.label}
                    checked={params.category === option.value}
                    onChange={() =>
                      updateParams({
                        category: params.category === option.value ? null : option.value,
                        page: 1,
                      })
                    }
                  />
                ))}
              </FilterGroup>

              <FilterGroup title="모집 상태">
                {(['available', 'upcoming', 'closed'] as const).map((value) => (
                  <FilterRow
                    key={value}
                    label={RECRUITMENT_LABEL[value]}
                    checked={params.recruitment === value}
                    onChange={() => handleRecruitmentSelect(value)}
                  />
                ))}
              </FilterGroup>

              <FilterGroup title="활동 요일">
                <div className="flex gap-1 flex-wrap">
                  {DAY_ORDER.map((day) => {
                    const on = params.activeDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => handleToggleActiveDay(day)}
                        className={`w-[30px] h-[30px] rounded-full text-[13px] font-semibold border ${on ? 'bg-ink text-white border-ink' : 'bg-paper text-charcoal-2 border-line'}`}
                      >
                        {dayLabel(day)}
                      </button>
                    );
                  })}
                </div>
              </FilterGroup>

              <FilterGroup title={params.scope === '중앙' ? '분과' : '단과대학'} last>
                {params.scope === '중앙'
                  ? DIVISIONS.map((d) => (
                      <FilterRow
                        key={d}
                        label={`${d}분과`}
                        checked={params.division === d}
                        onChange={() =>
                          handleDivisionChange(params.division === d ? '전체' : (d as Division))
                        }
                      />
                    ))
                  : COLLEGE_OPTIONS.map((option) => (
                      <FilterRow
                        key={option.code}
                        label={option.label}
                        checked={params.college === option.code}
                        onChange={() =>
                          updateParams({
                            college: params.college === option.code ? null : option.code,
                            page: 1,
                          })
                        }
                      />
                    ))}
              </FilterGroup>
            </div>
          </aside>

          <div>
            <div className={LIST_TOOLBAR_CLASS.desktop}>
              {/* 비로그인 찜 게이트에서는 안내 문구 위에 0개/stale 숫자가 뜨지 않게 숨긴다(#801).
                  정렬 select·찜 칩의 우측 정렬을 유지하려고 빈 div 는 남긴다. */}
              <div className="text-sm text-charcoal-2">
                {!requiresLoginForFavorite && (
                  <>
                    <span className="font-bold text-ink">{visibleClubs.length}개</span>{' '}
                    <span className="text-charcoal-3">
                      · 현재 페이지 (전체 {totalElements}개)
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3">
                <FavoriteFilterChip on={params.favorite} onClick={handleFavoriteFilterToggle} />
                <select
                  value={params.sort}
                  onChange={(event) =>
                    updateParams({ sort: event.target.value as SortKey, page: 1 })
                  }
                  className={SORT_SELECT_CLASS.desktop}
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* 활성 필터가 없으면 행 자체를 렌더하지 않는다 — 빈 공간 예약(min-h) 대신
                카운트 행과 카드 그리드가 한 섹션처럼 붙어 카드가 첫 화면 위쪽에서 시작한다. */}
            {hasActiveFilterChips && (
              <div className="flex gap-2 mb-4 flex-wrap">
                <span className="text-[13px] text-charcoal-3 pt-1.5">필터:</span>
                {params.scope !== '전체' && (
                  <ActiveFilterChip
                    label={SCOPE_CLUB_LABEL[params.scope]}
                    variant="primary"
                    onRemove={() => handleScopeChange('전체')}
                  />
                )}
                {params.scope === '중앙' && params.division !== '전체' && (
                  <ActiveFilterChip
                    label={`${params.division}분과`}
                    variant="primary"
                    onRemove={() => handleDivisionChange('전체')}
                  />
                )}
                {params.college && (
                  <ActiveFilterChip
                    label={collegeDisplayName(params.college)}
                    variant="primary"
                    onRemove={() => updateParams({ college: null, page: 1 })}
                  />
                )}
                {params.category && (
                  <ActiveFilterChip
                    label={categoryLabel(params.category)}
                    variant="primary"
                    onRemove={() => updateParams({ category: null, page: 1 })}
                  />
                )}
                {params.keyword && (
                  <ActiveFilterChip
                    label={`"${params.keyword}"`}
                    variant="primary"
                    onRemove={() => {
                      setKeywordDraft('');
                      updateParams({ keyword: '', page: 1 });
                    }}
                  />
                )}
                {params.activeDays.length > 0 && params.activeDays.length < DAY_ORDER.length && (
                  <ActiveFilterChip
                    label={`요일: ${[...params.activeDays].sort((left, right) => DAY_ORDER.indexOf(left) - DAY_ORDER.indexOf(right)).map(dayLabel).join('·')}`}
                    variant="soft"
                    onRemove={() => updateParams({ activeDays: [], page: 1 })}
                  />
                )}
                {params.recruitment !== 'all' && (
                  <ActiveFilterChip
                    label={RECRUITMENT_LABEL[params.recruitment]}
                    variant="soft"
                    onRemove={() => updateParams({ recruitment: 'all', page: 1 })}
                  />
                )}
              </div>
            )}

            {requiresLoginForFavorite ? (
              <FavoriteLoginPrompt loginHref={favoriteLoginHref} />
            ) : (
              <>
                {clubListQuery.isLoading && (
                  <div role="status" aria-busy="true" aria-label="동아리 목록 불러오는 중" className="animate-pulse motion-reduce:animate-none">
                    <ClubListSkeletonItems variant="grid" />
                  </div>
                )}
                {clubListQuery.error && (
                  <p className="text-sm text-coral-deep">
                    {clubListQuery.error instanceof Error
                      ? clubListQuery.error.message
                      : '오류가 발생했습니다.'}
                  </p>
                )}
                {/* 찜 필터의 0건은 "찜이 없다"와 "갱신 중"이 겹친다 — 갱신 중에는 전용 문구도 일반
                    문구도 띄우지 않는다(찜 해제 직후 목록 재검증 사이의 빈 상태 플래시 방지, #801). */}
                {clubListQuery.data && visibleClubs.length === 0 && (
                  params.favorite && !hasNonFavoriteFilters(params) ? (
                    !clubListQuery.isFetching && (
                      <FavoriteEmptyState onBrowse={() => updateParams({ favorite: false, page: 1 })} />
                    )
                  ) : (
                    <NoMatchEmptyState missedKeyword={params.favorite || clubListQuery.isPlaceholderData ? '' : params.keyword} />
                  )
                )}

                {visibleClubs.length > 0 && (
                  /* auto-fill+minmax — 카드 최소 210px 를 보장하고(1280 레이아웃 4열 유지) 컨테이너 폭에 따라 4→3→2→1열로
                     열 수만 줄인다(카드 축소 금지). 사이드바가 있어 뷰포트 브레이크포인트 대신
                     컨테이너 폭 기준이 정확하다. auto-fit 이 아닌 auto-fill: 결과가 적을 때도
                     카드가 트랙 폭 이상으로 늘어나지 않아 비율이 유지된다. */
                  <div
                    // keepPreviousData 전환 중(스코프·필터 변경)에는 이전 카드가 남으므로 딤으로 갱신 중 신호를 준다.
                    // 전이 클래스는 상시 — 딤이 풀릴 때도 같은 전이로 돌아온다(붙을 때만 전이면 복귀가 뚝 끊긴다).
                    aria-busy={clubListQuery.isPlaceholderData}
                    className={cn(CARD_GRID_CLASS, 'transition-opacity', clubListQuery.isPlaceholderData && 'opacity-60')}
                  >
                    {visibleClubs.map((club, index) => (
                      // 스태거 래퍼가 그리드 아이템 자리를 대신 받는다 — grid 로 둬야 카드가 행 높이까지
                      // 늘어나 기존의 mt-auto 하단 정렬(같은 행 카드 높이 맞춤)이 그대로 유지된다.
                      <div
                        key={club.id}
                        className={cn('grid', isStaggering && 'enter-stagger')}
                        style={staggerStyle(index)}
                      >
                        <ClubCard
                          club={club}
                          liked={likedIds.has(club.id)}
                          isLikeBusy={
                            isFavoriteDirectionUnavailable ||
                            (favoriteFlow.isPending && favoriteFlow.pendingClubId === club.id)
                          }
                          // 방향을 모르는 동안 — 카드는 aria-disabled 로 알리고 핸들러가 토글을 건너뛰며, 하트 팝도 재생하지 않는다.
                          isFavoriteStateReady={!isFavoriteDirectionUnknown}
                          onLikeToggle={handleToggleLike}
                          onPointerDown={(event) => prefetchClubEntry(event, club.id)}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {totalPages > 1 && (
                  <Pagination
                    page={params.page}
                    totalPages={totalPages}
                    onPage={(page) => updateParams({ page })}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </section>
      </div>

      {/* ─── 모바일 (<md) — 단일 컬럼 리스트 + 바텀시트 필터 ─── */}
      <div className="md:hidden">
        <section className="bg-cream px-4 pt-page-top pb-4 sm:px-6">
          <h1 className="text-[27px] tracking-tightx">동아리 탐색</h1>
        </section>

        {/* 검색은 목록을 훑는 내내 닿을 수 있어야 해 상단에 고정한다(홈의 검색 바와 동일한 래퍼).
            sticky 라 자기 자리를 차지하므로 아래 콘텐츠에 별도 패딩 보정이 필요 없고,
            스크롤포트 기준이라 노치와도 겹치지 않는다. 하단 헤어라인은 반투명 배경이
            페이지와 거의 같은 색이라 카드가 바 뒤로 지날 때의 유일한 경계다. */}
        <div className="sticky top-0 z-40 border-b border-line bg-cream/95 px-4 py-2.5 backdrop-blur sm:px-6">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2.5 rounded-[14px] border border-field bg-paper px-4 py-3 shadow-1 focus-within:border-ink focus-within:ring-[3px] focus-within:ring-ink/15"
          >
            <Icon.search className="h-[18px] w-[18px] text-charcoal-3" />
            <input
              value={keywordDraft}
              maxLength={SEARCH_KEYWORD_MAX_LENGTH}
              onChange={(event) => setKeywordDraft(event.target.value)}
              placeholder={CLUB_SEARCH_PLACEHOLDER}
              aria-label="동아리 검색"
              className="-my-3 min-w-0 flex-1 border-none bg-transparent py-3 text-sm outline-none"
              style={{ fontFamily: 'inherit' }}
            />
          </form>
        </div>

        <AiFinderLink className="mx-4 mt-3 flex min-h-[46px] rounded-md sm:mx-6" />

        {/* overscroll-x-contain: 카테고리가 짧아 레일이 금세 스크롤 끝에 닿는데(390px 폭에서 20px 안팎,
            좁을수록 늘어남), 문서에 가로 스크롤이 없어 그 오버스크롤이 상위로 전파된다. iOS 에서는
            viewport rubber-band 나 edge-swipe 탐색 제스처로 이어질 수 있어 레일 안에서 끊는다.
            세로축은 auto 로 둔다 — 레일 위에서 시작한 세로 드래그는 페이지가 받아야 한다. */}
        <nav className="flex gap-5 overflow-x-auto overscroll-x-contain bg-cream px-4 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
          {[{ value: null, label: '전체' }, ...CATEGORY_OPTIONS].map((option) => {
            const on = params.category === option.value;
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => updateParams({ category: option.value, page: 1 })}
                className={CATEGORY_TAB_CLASS(on)}
              >
                {option.label}
              </button>
            );
          })}
        </nav>

        <div className={LIST_TOOLBAR_CLASS.mobile}>
          {/* count 미로딩(첫 진입 순간)에는 빈 자리 유지 — 0 으로 거짓말하지 않는다.
              필터 전환 중(keepPreviousData)에는 목록 그리드와 같은 딤으로 "이전 값 갱신 중" 신호를 준다. */}
          <div
            className={cn(
              'text-[13.5px] text-charcoal-2 transition-opacity',
              recruitingCountQuery.isPlaceholderData && 'opacity-60',
            )}
          >
            {/* 비로그인 찜 게이트에서는 안내 문구 위에 0개/stale 숫자가 뜨지 않게 숨긴다(#801). */}
            {!requiresLoginForFavorite && recruitingTotal !== undefined && (
              <>
                지금 <span className="font-bold text-ink">{recruitingTotal}곳</span> 모집 중
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={FILTER_BUTTON_CLASS}
            >
              <Icon.sliders className="h-[15px] w-[15px]" />
              필터
              {activeFilterCount > 0 && (
                <span className="grid h-4 min-w-4 place-items-center rounded-full bg-sage px-1 tabular-nums text-[10px] font-extrabold text-ink-deep">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <div className="relative inline-flex items-center">
              <select
                value={params.sort}
                onChange={(event) => handleSortChange(event.target.value)}
                className={SORT_SELECT_CLASS.mobile}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <Icon.chev className="pointer-events-none absolute right-0 h-[15px] w-[15px] text-charcoal-2" />
            </div>
          </div>
        </div>

        <div className="px-4 pb-8 sm:px-6">
          {requiresLoginForFavorite ? (
            <FavoriteLoginPrompt loginHref={favoriteLoginHref} />
          ) : (
            <>
              {clubListQuery.isLoading && (
                <div role="status" aria-busy="true" aria-label="동아리 목록 불러오는 중" className="animate-pulse motion-reduce:animate-none">
                  <ClubListSkeletonItems variant="list" />
                </div>
              )}
              {clubListQuery.error && <p className="text-sm text-coral-deep">오류가 발생했습니다.</p>}
              {/* 데스크탑과 같은 규칙 — 갱신 중에는 빈 상태를 아예 띄우지 않는다(#801). */}
              {clubListQuery.data && visibleClubs.length === 0 && (
                params.favorite && !hasNonFavoriteFilters(params) ? (
                  !clubListQuery.isFetching && (
                    <FavoriteEmptyState onBrowse={() => updateParams({ favorite: false, page: 1 })} />
                  )
                ) : (
                  <NoMatchEmptyState missedKeyword={params.favorite || clubListQuery.isPlaceholderData ? '' : params.keyword} />
                )
              )}
              {visibleClubs.length > 0 && (
                <div
                  aria-busy={clubListQuery.isPlaceholderData}
                  className={cn(
                    'flex flex-col gap-3 transition-opacity',
                    clubListQuery.isPlaceholderData && 'opacity-60',
                  )}
                >
                  {/* 다섯째 행까지 · 인피드 광고 · 나머지 행 — 세 자리로 나눠 그려 광고가 문서 순서로도 다섯째 행 뒤에 온다.
                      대가: 다섯째·여섯째 경계를 넘는 행(찜 해제로 한 칸 당겨지는 행 등)은 이동이 아니라 다시 마운트된다. 한 배열로
                      합치면 반대로 행 재정렬 때 광고 노드가 옮겨져 소재가 다시 로드될 수 있어 이쪽을 골랐다. */}
                  {visibleClubs.slice(0, FEED_AD_AFTER_ROWS).map((club, index) => renderMobileRow(club, index))}
                  {/* 인피드 광고 — 행이 다섯 개 넘게 있는 쪽에서만(광고가 목록 끝이나 빈 목록에 놓이지 않게), 모바일 목록이 실제로
                      보일 때만 마운트한다. 행 배열 밖의 고정 자리라 쪽 넘김·정렬과 결과가 계속 여섯 개 이상인 필터 변경에는 다시
                      마운트되지 않는다(광고를 새로 요청하지 않는다). 결과가 다섯 개 이하·0건을 거치거나(비로그인 찜 안내·조회 실패로 목록이 사라졌다 돌아오는 경우 포함) 폭이 md 경계를 넘으면 새로
                      요청한다. 채워지기 전에는 높이 0 — 음수 여백이 빈 자리의 gap 한 칸을 지운다. */}
                  {isMobileExplore && visibleClubs.length > FEED_AD_AFTER_ROWS && (
                    <div className="-mt-3 has-[ins[data-ad-status=filled]]:mt-0">
                      <AdSenseUnit placement="clubListFeed" />
                    </div>
                  )}
                  {visibleClubs
                    .slice(FEED_AD_AFTER_ROWS)
                    .map((club, index) => renderMobileRow(club, FEED_AD_AFTER_ROWS + index))}
                </div>
              )}
              {totalPages > 1 && (
                <div className="mt-5">
                  <Pagination
                    page={params.page}
                    totalPages={totalPages}
                    onPage={(page) => updateParams({ page })}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 모바일 필터 바텀시트 */}
      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent
          side="bottom"
          hideClose
          aria-describedby={undefined}
          className="flex max-h-[88%] flex-col overflow-hidden rounded-t-[26px] bg-cream px-0 pb-0"
        >
          <SheetTitle className="sr-only">필터</SheetTitle>
          <div className="shrink-0 px-5 pb-3 pt-2.5">
            <div className="mx-auto mb-3.5 h-[4.5px] w-10 rounded-full bg-line" />
            <div className="flex items-center justify-between">
              <h2 className="text-[21px] tracking-tightx">필터</h2>
              <button
                type="button"
                onClick={handleResetFilters}
                className="tap-44 text-[13px] font-semibold text-charcoal-3 hover:text-ink"
              >
                초기화
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5">
            <MFilterGroup title="찜">
              <FavoriteFilterChip on={params.favorite} onClick={handleFavoriteFilterToggle} />
            </MFilterGroup>

            <MFilterGroup title="모집 상태">
              {(['available', 'upcoming', 'closed'] as const).map((value) => (
                <FilterChip
                  key={value}
                  label={RECRUITMENT_LABEL[value]}
                  on={params.recruitment === value}
                  onClick={() => handleRecruitmentSelect(value)}
                />
              ))}
            </MFilterGroup>

            <MFilterGroup title="소속">
              {(['전체', '중앙', '학과'] as const).map((segment) => (
                <FilterChip
                  key={segment}
                  label={segment === '전체' ? '전체' : SCOPE_CLUB_LABEL[segment]}
                  on={params.scope === segment}
                  onClick={() => handleScopeChange(segment)}
                />
              ))}
            </MFilterGroup>

            <MFilterGroup title={params.scope === '중앙' ? '분과' : '단과대학'}>
              {params.scope === '중앙'
                ? DIVISIONS.map((division) => (
                    <FilterChip
                      key={division}
                      label={`${division}분과`}
                      on={params.division === division}
                      onClick={() =>
                        handleDivisionChange(params.division === division ? '전체' : division)
                      }
                    />
                  ))
                : COLLEGE_OPTIONS.map((option) => (
                    <FilterChip
                      key={option.code}
                      label={option.label}
                      on={params.college === option.code}
                      onClick={() =>
                        updateParams({
                          college: params.college === option.code ? null : option.code,
                          page: 1,
                        })
                      }
                    />
                  ))}
            </MFilterGroup>

            <div className="py-[18px]">
              <div className="mb-3 text-[13px] font-bold text-ink-deep">활동 요일</div>
              <div className="flex gap-1.5">
                {DAY_ORDER.map((day) => {
                  const on = params.activeDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => handleToggleActiveDay(day)}
                      className={cn(
                        'tap-pill tap-44 max-md:before:-inset-x-1 grid aspect-square flex-1 place-items-center rounded-full border-[1.5px] text-[13px] font-bold',
                        on ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-charcoal-2',
                      )}
                    >
                      {dayLabel(day)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            data-bottom-bar
            className="flex shrink-0 gap-2.5 border-t border-line px-5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] pt-3.5"
          >
            <button
              type="button"
              onClick={handleResetFilters}
              className="btn btn-secondary rounded-[14px] px-5"
            >
              초기화
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen(false)}
              className="btn btn-primary flex-1 justify-center rounded-[14px] py-3.5 text-[15px]"
            >
              동아리 {totalElements}곳 보기
              <Icon.arrowRight className="h-4 w-4" />
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// 모바일 바텀시트 — 칩 기반 필터 그룹/칩
function MFilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-line py-[18px]">
      <div className="mb-3 text-[13px] font-bold text-ink-deep">{title}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function FavoriteFilterChip({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={FAVORITE_CHIP_CLASS(on)}
    >
      <Icon.heart className={cn('h-3.5 w-3.5', on && 'text-coral')} />
      찜한 동아리
    </button>
  );
}

function FavoriteLoginPrompt({ loginHref }: { loginHref: ReturnType<typeof toRoute> }) {
  return (
    <div className="py-24 text-center">
      <p className="text-[14px] font-semibold text-charcoal-2">찜한 동아리를 보려면 로그인해 주세요.</p>
      <Link href={loginHref} className="btn btn-primary btn-sm tap-44 mt-4 inline-flex">
        로그인하기
      </Link>
    </div>
  );
}

function FavoriteEmptyState({ onBrowse }: { onBrowse: () => void }) {
  return (
    <div className="py-24 text-center">
      <p className="text-[14px] font-semibold text-charcoal-2">아직 찜한 동아리가 없어요.</p>
      <p className="mt-1.5 text-[13px] text-charcoal-3">관심 있는 동아리를 찜하고 쉽게 다시 찾아보세요.</p>
      <button type="button" onClick={onBrowse} className="btn btn-secondary btn-sm tap-44 mt-4">
        동아리 둘러보기
      </button>
    </div>
  );
}

/**
 * 조건 0건 — 검색어가 있을 때만 AI 추천(검색어를 직접 적기 칸에 채워 둔다)과 등록 신청으로 잇는다(호출부가 판정해 아니면
 * 빈 값을 준다). 필터만으로 0건이면 '없는 동아리'가 아니라 조건 문제라,
 * 찜 필터 안 검색 0건은 '찜한 것 중에 없다'는 뜻이라 띄우지 않는다(스펙 §8-2). 새 검색어의 결과를 받는 동안(이전 0건 목록이
 * 자리를 지키는 동안)도 띄우지 않는다 — 결과가 있을 검색어에 링크가 깜빡인다. 비로그인은 미들웨어가 로그인 뒤 신청 화면으로 돌려보낸다.
 */
function NoMatchEmptyState({ missedKeyword }: { missedKeyword: string }) {
  const writeRecommendationWish = useWriteRecommendationWish();
  return (
    <div>
      <p className="text-sm text-charcoal-2">조건에 맞는 동아리가 없어요.</p>
      {missedKeyword !== '' && isAiRecommendationEnabled() ? (
        <Link
          href={toRoute('/recommend')}
          onClick={(event) => {
            // 새 탭·새 창으로 열면 이 탭은 이동하지 않는다 — 나중에 이 탭에서 추천을 열 때 직접 적기 창이 저절로 뜨지 않게.
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            writeRecommendationWish(missedKeyword.slice(0, WISH_MAX_LENGTH));
          }}
          className="btn btn-primary btn-sm mt-3 min-h-11"
        >
          AI로 찾아보기
        </Link>
      ) : null}
      {missedKeyword !== '' ? (
        <p className="mt-1 text-[13px] text-charcoal-3">
          찾는 동아리가 없나요?{' '}
          <Link
            href={toRoute('/me/club-registration')}
            className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-2"
          >
            동아리 등록 신청
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function FilterChip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'tap-pill tap-44 inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-2 text-[13px] font-semibold',
        on ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-charcoal-2',
      )}
    >
      {on && <Icon.check className="h-3 w-3" />}
      {label}
    </button>
  );
}

type FilterGroupProps = {
  title: string;
  last?: boolean;
  children: React.ReactNode;
};

function FilterGroup({ title, last, children }: FilterGroupProps) {
  return (
    <div className={`pt-[18px] ${last ? '' : 'pb-[18px] border-b border-line'}`}>
      <div className="text-[12.5px] font-bold text-charcoal-2 mb-3">{title}</div>
      {children}
    </div>
  );
}

type FilterRowProps = {
  label: string;
  checked: boolean;
  onChange?: () => void;
  disabled?: boolean;
};

function FilterRow({ label, checked, onChange, disabled = false }: FilterRowProps) {
  return (
    <button
      type="button"
      onClick={onChange}
      disabled={disabled || !onChange}
      className="flex w-full items-center gap-2.5 py-[5px] text-[13.5px] text-charcoal cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span
        className={`w-4 h-4 rounded-[5px] grid place-items-center shrink-0 border-[1.5px] ${checked ? 'bg-ink border-ink' : 'bg-transparent border-line'}`}
      >
        {checked && <Icon.check className="w-[11px] h-[11px] text-white" />}
      </span>
      <span className={`flex-1 text-left ${checked ? 'font-semibold' : 'font-medium'}`}>
        {label}
      </span>
    </button>
  );
}

type ActiveFilterChipProps = {
  label: string;
  variant: 'primary' | 'soft';
  onRemove: () => void;
};

function ActiveFilterChip({ label, variant, onRemove }: ActiveFilterChipProps) {
  const chipClass =
    variant === 'primary' ? 'bg-ink text-white' : 'bg-sage-mist text-ink-deep';
  const closeClass =
    variant === 'primary' ? 'bg-white/[0.18]' : 'bg-ink-deep/10';
  return (
    <span
      className={`inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-full text-[13px] font-semibold ${chipClass}`}
    >
      {label}
      <button
        type="button"
        aria-label={`${label} 필터 제거`}
        onClick={onRemove}
        className={`w-[18px] h-[18px] rounded-full border-none grid place-items-center text-xs ${closeClass}`}
      >
        ×
      </button>
    </span>
  );
}

type PaginationProps = {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
};

function Pagination({ page, totalPages, onPage }: PaginationProps) {
  const pages = buildPageList(page, totalPages);
  // 다른 페이지로 갈 때만 새 페이지의 첫머리(이 화면은 맨 위)로 옮긴다 — 현재 번호를 다시 누른 것은 이동이 아니다.
  const changePage = (event: React.MouseEvent<HTMLButtonElement>, next: number) => {
    onPage(next);
    if (next !== page) scrollToPaginatedListStart(event.currentTarget);
  };
  return (
    <nav aria-label="페이지" className="flex justify-center items-center gap-1 mt-12">
      <button
        type="button"
        onClick={(event) => changePage(event, page - 1)}
        disabled={page <= 1}
        aria-label="이전 페이지"
        className="btn btn-ghost btn-sm tap-44 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Icon.arrowLeft />
      </button>
      {pages.map((entry, index) =>
        entry === 'ellipsis' ? (
          <span key={`e-${index}`} className="w-9 h-9 grid place-items-center text-charcoal-3">
            …
          </span>
        ) : (
          <button
            key={entry}
            type="button"
            onClick={(event) => changePage(event, entry)}
            aria-current={entry === page ? 'page' : undefined}
            className={`tap-44 max-md:before:-inset-x-0.5 w-9 h-9 rounded-[10px] text-[13.5px] font-semibold ${entry === page ? 'bg-ink text-white' : 'bg-transparent text-charcoal-2 hover:bg-graysoft'}`}
          >
            {entry}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={(event) => changePage(event, page + 1)}
        disabled={page >= totalPages}
        aria-label="다음 페이지"
        className="btn btn-ghost btn-sm tap-44 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Icon.arrowRight />
      </button>
    </nav>
  );
}

function buildPageList(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let i = start; i <= end; i += 1) pages.push(i);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}
