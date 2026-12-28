'use client';

import { useEffect, useRef } from 'react';

import { ApiError } from '@duing/api';
import {
  useApiClient,
  useClubDetailQuery,
  useClubPhotosQuery,
  useClubMembershipQuery,
} from '@duing/hooks';

import { AdSenseUnit } from '@/app/_components/AdSenseUnit';
import { ResourceNotFound } from '@/app/_components/ResourceNotFound';
import { captureEvent } from '@/app/_lib/analytics';
import { cn } from '@/app/_lib/cn';
import { useDocumentTitle } from '@/app/_lib/useDocumentTitle';
import { useEntranceMotion } from '@/app/_lib/useEntranceMotion';
import { useSeededAuthStatus } from '@/app/_lib/useSeededAuthStatus';
import { getVisitorKey } from '@/app/_lib/visitorKey';

import { ClubContactCard } from '../_components/ClubContactCard';
import { ClubDetailApplyBar } from '../_components/ClubDetailApplyBar';
import { ClubDetailHero } from '../_components/ClubDetailHero';
import { ClubDetailSkeleton } from '../_components/ClubDetailSkeleton';
import { ClubDetailStats } from '../_components/ClubDetailStats';
import { ClubDetailTabs } from '../_components/ClubDetailTabs';
import { ClubRecruitmentCard } from '../_components/ClubRecruitmentCard';
import { ClubRecruitmentSummary } from '../_components/ClubRecruitmentSummary';
import { ClubUpcomingEvents } from '../_components/ClubUpcomingEvents';
import type { ClubDetailCheck } from '../_lib/useClubApply';

// 실패 화면 문구 — 화면과 탭 제목이 같은 글자를 쓴다(스펙 P1 §3.6).
const UNAVAILABLE_TITLE = '이 동아리는 지금 볼 수 없어요';
const LOAD_FAILED_TITLE = '동아리 정보를 불러오지 못했습니다';

/** showAd — 서버(page.tsx)가 광고 대상(isAdEligibleClub)으로 판정해 로더를 실은 문서에서만 true 다. 인터셉트 모달은 넘기지 않는다. */
export function ClubDetailPage({ clubId, showAd = false }: { clubId: number; showAd?: boolean }) {
  const apiClient = useApiClient();
  const detail = useClubDetailQuery(clubId);
  const photos = useClubPhotosQuery(clubId);

  useEffect(() => {
    captureEvent('club_detail_viewed', { club_id: clubId });
  }, [clubId]);

  // 홈 "관심도가 높은 동아리" 집계용 조회 기록 — PostHog 이벤트를 대체하는 게 아니라, 서버가 정렬에
  // 쓸 집계를 따로 확보하는 경로다. 부수 신호라 실패해도 화면이 흔들려선 안 되므로 결과를 기다리지
  // 않고 삼킨다(오프라인·429·404 모두 조용히 지나간다).
  // 같은 사람이 같은 날 다시 들어온 경우의 중복 제거는 서버의 유니크 인덱스가 맡는다 —
  // 여기서 "이미 봤는지" 를 캐싱하면 서버 규칙과 두 벌이 되어 조용히 어긋난다.
  useEffect(() => {
    const visitorKey = getVisitorKey();
    if (!visitorKey) return;
    void apiClient.clubs.recordView(clubId, { visitorKey }).catch(() => {});
  }, [apiClient, clubId]);
  // 멤버에게만 공지/일정 탭을 노출한다. 비로그인 시 null 로 비활성화해 불필요한 요청을 막는다.
  const isAuthenticated = useSeededAuthStatus() === 'authenticated';
  const membership = useClubMembershipQuery(isAuthenticated ? clubId : null);

  // 볼 수 없는 동아리(삭제·승인 대기)는 서버가 미존재와 같은 404 로 답한다(열거 방지) — 그 한 경우만 "볼 수 없음" 화면이다.
  const isUnavailable =
    (detail.error instanceof ApiError && detail.error.status === 404) || (detail.isSuccess && !detail.data);
  // 공개 동아리는 서버 메타데이터가 제목을 붙인다 — 서버가 데이터를 못 받은 렌더(셸·인터셉트 상세)에서도 같은 형식이 되도록 데이터
  // 도착 후 맞춘다. 실패로 끝나면 그 화면 문구가 제목이다 — 제목이 그대로면 Next·라우트 공지 영역 모두 침묵한다(스펙 P1 §3.6).
  const screenTitle = detail.isLoading ? null : isUnavailable ? UNAVAILABLE_TITLE : (detail.data?.name ?? LOAD_FAILED_TITLE);
  // 제목을 비우는 건 첫 로드뿐이다 — 로그아웃·세션 만료의 queryClient.clear() 뒤 다시 받는 동안 비우면 정리가 직전 제목(목록·기본 제목)으로
  // 되돌려 탭 제목이 틀리고 refresh 커밋의 공지도 그 제목을 읽는다. 렌더에서 읽고 커밋 뒤에 갱신한다(다른 동아리는 다시 마운트돼 새로 시작).
  const settledTitleRef = useRef<string | null>(null);
  useEffect(() => {
    if (screenTitle !== null) settledTitleRef.current = screenTitle;
  }, [screenTitle]);
  useDocumentTitle(screenTitle ?? settledTitleRef.current);
  // 앞으로 들어왔거나(첫 로드·앱 안 이동) 스켈레톤을 거친 마운트면 본문이 떠오른다(뒤로·앞으로 가기는 그대로) —
  // early return 보다 위에서 잡는다. 서버 HTML 에도 실려 첫 화면에서 CSS 로 재생된다.
  const playsEntrance = useEntranceMotion(detail.isLoading);

  // 150ms 안에 오는 응답은 스켈레톤 없이 곧바로 등장한다 — 경로 로딩 경계(loading.tsx)와 같은 스켈레톤이다.
  if (detail.isLoading) {
    return <ClubDetailSkeleton clubId={clubId} />;
  }
  // "볼 수 없음" 은 404 한 경우만이다(isUnavailable). 5xx·타임아웃·오프라인(status 0)까지 여기로 흘리면 일시적 장애를
  // "삭제됐어요" 로 단정해 사용자가 재시도를 포기한다. 소식 상세(NoticeDetailPage)와 같은 분기 구조다.
  if (isUnavailable) {
    return (
      <ResourceNotFound
        title={UNAVAILABLE_TITLE}
        description="삭제됐거나 승인 대기 중일 수 있어요."
        actionHref="/clubs"
        actionLabel="동아리 탐색으로"
      />
    );
  }
  // 그 밖의 실패(5xx·네트워크·타임아웃)는 중립 오류 — data 없이 아래로 내려가면 본문이 깨진다.
  if (!detail.data) {
    return <p className="p-6 text-sm text-coral-deep">{LOAD_FAILED_TITLE}.</p>;
  }

  const club = detail.data;
  // 지원 버튼이 기대는 상세 확인 상태. dataUpdatedAt 0 = ISR 시드(SeededQuery) — 모집 상태가 재생성 주기만큼 낡았을 수 있어
  // 외부 폼은 누를 때 먼저 다시 받는다(버튼 자체는 잠그지 않는다 — 확인 전후 색·화살표 플립 방지). 마운트 재요청이 끝내 실패하면 새로고침을 안내한다.
  // isFetching 으로 판정하지 않는다 — 재요청이 실패해 fetching 이 끝나도 checkedAt 은 0 으로 남아 외부 폼은 계속 재확인을 거친다.
  const detailCheck: ClubDetailCheck = {
    checkedAt: detail.dataUpdatedAt,
    checkFailed: detail.dataUpdatedAt === 0 && detail.isError,
    recheck: async () => (await detail.refetch({ cancelRefetch: false })).isSuccess,
  };

  return (
    <>
      {/* 히어로는 연출 밖 — 로고 모핑(club-logo-<id>)의 조상에 transform 이 걸리면 모핑이 8px 아래를 목표로 끝나 튄다. */}
      <ClubDetailHero
        club={club}
        recruitmentDisplayStatus={club.activeRecruitment?.displayStatus}
      />

      <section className={cn('bg-cream pb-16', playsEntrance && 'enter-content')}>
        <div className="max-w-layout mx-auto grid grid-cols-1 gap-10 px-4 sm:px-6 md:px-10 lg:grid-cols-[1fr_380px] lg:gap-12">
          {/* min-w-0 은 필수 — 없으면 한 줄로 자르는 긴 행사 제목이 칸을 늘려 오른쪽 모집 카드를 화면 밖으로 민다. */}
          <div className="min-w-0">
            <div className="mb-6 md:mb-8">
              <ClubDetailStats club={club} />
            </div>
            {/* 모바일 전용 모집 요약 — 탭 위. 데스크탑은 우측 사이드바 풀 카드를 쓴다. */}
            <div className="mb-4 md:hidden">
              <ClubRecruitmentSummary recruitment={club.activeRecruitment ?? undefined} />
            </div>
            <ClubUpcomingEvents clubId={clubId} />
            <ClubDetailTabs
              club={club}
              photos={photos.data ?? []}
              membership={membership.data ?? null}
              introFooter={showAd ? <AdSenseUnit placement="clubDetail" /> : undefined}
            />
          </div>

          {/* lg:self-start 는 필수 — grid 기본 stretch 가 sticky 를 무력화한다(self-start 로 컬럼을 콘텐츠 높이로). */}
          <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            {/* 풀 모집 카드는 데스크탑/태블릿 전용. 모바일은 위 요약 + 하단 지원 바로 대체. */}
            <div className="hidden md:block">
              <ClubRecruitmentCard
                recruitment={club.activeRecruitment ?? undefined}
                clubId={clubId}
                membership={membership.data}
                detailCheck={detailCheck}
              />
            </div>
            <ClubContactCard
              clubName={club.name}
              snsLinks={club.snsLinks}
              location={club.location}
              contactPhone={club.contactPhone}
              contactVisibility={club.contactVisibility}
            />
          </div>
        </div>
      </section>

      {/* 모바일 전용 하단 고정 지원 바 (md:hidden). 데스크탑은 우측 모집 카드를 그대로 쓴다.
          등장 섹션 밖에 둔다 — 재생 중인 transform 은 fixed 자손의 기준을 뷰포트에서 그 섹션으로 바꾼다. */}
      <ClubDetailApplyBar
        recruitment={club.activeRecruitment ?? undefined}
        membership={membership.data}
        detailCheck={detailCheck}
      />
    </>
  );
}
