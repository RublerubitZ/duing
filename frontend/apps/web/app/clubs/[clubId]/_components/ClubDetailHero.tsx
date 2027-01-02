'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { ClubDetail, RecruitmentDisplayStatus } from '@duing/types';
import { ReportModal } from '@/components/report/ReportModal';
import { cn } from '@/app/_lib/cn';
import { useSeededAuthStatus } from '@/app/_lib/useSeededAuthStatus';
import { useImageLoadFade } from '@/app/_lib/useImageLoadFade';
import { tagLabel } from '@/app/_lib/tags';
import { ClubLogo } from '@/app/_components/ClubLogo';
import { ResizedPhoto } from '@/app/_components/ResizedPhoto';
import { displayStatusLabel } from '../../../_lib/recruitmentDisplay';
import { collegeDisplayName } from '../../../_lib/college';
import { clubCategoryLabel } from '../_lib/clubCategoryLabel';
import { divisionLabelOrNull } from '../../_lib/clubs';
import { pickColor } from '../../_lib/clubAdapter';
import { ClubDetailTopBar } from './ClubDetailTopBar';

type Props = {
  club: ClubDetail;
  /** 활성 모집의 displayStatus. 모집이 없으면 undefined. */
  recruitmentDisplayStatus?: RecruitmentDisplayStatus;
};

export function ClubDetailHero({ club, recruitmentDisplayStatus }: Props) {
  const categoryLabel = clubCategoryLabel(club.category);
  // 소속 보조 표기 — 중앙은 분과, 단과대는 학과. 비중앙 행의 division 은 단과대명·분과명이 섞인
  // 잔여 데이터라 centralClub 게이트로 함께 막는다(탐색 카드와 같은 규칙).
  const affiliation = club.centralClub ? divisionLabelOrNull(club.division) : club.department;
  // 모바일 히어로용 소속 조각 — 데스크탑은 카테고리 pill 옆이라 짧게(분과/학과) 두지만,
  // 모바일에는 소속을 보여줄 자리가 여기뿐이라 단과대 동아리는 단과대학까지 함께 밝힌다.
  // 값이 없는 조각은 통째로 빠지고, 전부 없으면 소속 표기 자체를 그리지 않는다.
  const affiliationParts = (
    club.centralClub
      ? [divisionLabelOrNull(club.division)]
      : [club.college != null && collegeDisplayName(club.college), club.department]
  ).filter((part): part is string => typeof part === 'string' && part.length > 0);
  const initial = club.name.trim().charAt(0);
  // 로고박스 배경 — 로고 유무와 상관없이 카드/리스트와 같은 시그니처 색. 로고가 있으면 이미지가 덮지만, 썸네일 디코딩 전
  // 한 프레임이 생겨도 목록과 같은 색이라 (데스크탑) 모핑 중 초록(ink) 상자로 튀지 않는다(iOS 깜빡임 P0 §5). 모바일은 push 라 모핑이 없다.
  const logoColor = pickColor(club.id);
  const logoBoxBackground = `linear-gradient(135deg, ${logoColor} 0%, ${logoColor}CC 100%)`;
  const isAuthenticated = useSeededAuthStatus() === 'authenticated';

  const [reportOpen, setReportOpen] = useState(false);

  // 모바일 배너 이미지 — 커버가 없으면 활동 사진 첫 장이 같은 자리를 채운다.
  // 로드 실패한 URL 만 파생 상태로 기억해(ClubLogo 의 실패 URL 기억 관례, useEffect 없음)
  // 실패하면 배너 자체를 접고 커버·사진이 모두 없는 동아리와 같은 화면으로 돌아간다.
  const [failedHeroImageUrl, setFailedHeroImageUrl] = useState<string | null>(null);
  const resolvedHeroImageUrl = resolveHeroImageUrl(club);
  const heroImageUrl = resolvedHeroImageUrl === failedHeroImageUrl ? null : resolvedHeroImageUrl;

  // 커버 로드 페이드 — 클라이언트 이동으로 들어온 상세의 커버가 로드 완료 때 한 번에 튀어나오지 않고 200ms 로 드러난다(§6.2).
  // 서버 HTML·하이드레이션 첫 렌더는 보이는 상태다(첫 화면 LCP). 데스크탑·모바일 커버는 DOM 에 둘 다 있어 각자 판정한다.
  const desktopCoverFade = useImageLoadFade();
  const mobileCoverFade = useImageLoadFade();

  // 모바일 이름 뒤 중앙동아리 아이콘용 — 마지막 글자와 아이콘을 한 덩어리로 묶어야
  // 이름이 여러 줄로 접힐 때 아이콘만 다음 줄에 남는 것을 막을 수 있다.
  const nameChars = Array.from(club.name);
  const nameHead = nameChars.slice(0, -1).join('');
  const nameTail = nameChars.at(-1) ?? '';

  return (
    <>
      {/* ===================== 데스크탑/태블릿 히어로 (md+) ===================== */}
      <div className="hidden md:block">
        <div className="bg-cream">
          <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-4 text-[12.5px] text-charcoal-3">
            동아리 탐색 / <span>{categoryLabel}</span> /{' '}
            <span className="font-semibold text-ink">{club.name}</span>
          </div>
        </div>

        <section className="relative overflow-hidden bg-cream">
          {club.coverUrl && (
            <>
              {/* Hero 배경 분위기용. priority 를 주지 않는다(모바일 배너도 같다) — 세 가지 이유다.
                  ① 배경 분위기용(불투명도 50%)이라 지금은 priority 를 두지 않는다 — 공개 동아리는 서버
                     렌더로 coverUrl 이 초기 HTML 에 있으므로, LCP 요소가 되는지는 배포 뒤
                     CWV 계측(#1116)으로 확인한다.
                  ② 데스크탑/모바일 커버는 CSS(hidden md:block / md:hidden)로만 갈리고 DOM 에는 둘 다
                     있어서, 한쪽에 priority 를 주면 그 폭에서 안 보이는 쪽까지 대형 변형을 강제로 받는다.
                  ③ 기본 lazy 면 display:none 인 쪽은 교차 자체가 없어 아예 받지 않는다 — 지금 raw <img>
                     가 두 장을 모두 받던 낭비까지 사라진다. 보이는 쪽은 마운트 즉시 교차라 체감 차이 없다. */}
              {/* 페이드는 감싸는 요소에 — 커버 자체의 opacity-50 과 opacity 유틸리티가 서로 덮어쓴다(useImageLoadFade 문서). */}
              <div className={cn('absolute inset-0', desktopCoverFade.className)} aria-hidden>
                <Image
                  src={club.coverUrl}
                  alt=""
                  aria-hidden
                  fill
                  // 히어로 배경은 뷰포트 전체 폭을 채운다(풀블리드).
                  sizes="100vw"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover opacity-50"
                  {...desktopCoverFade.imageProps}
                />
              </div>
              {/* cream 오버레이 — 텍스트 가독성 보존. 좌하단에서 우상단으로 갈수록 cover 살짝 더 비침. */}
              <div
                className="absolute inset-0 bg-gradient-to-tr from-cream/85 via-cream/65 to-cream/45"
                aria-hidden
              />
            </>
          )}
          <div className="relative max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-9">
            <div className="flex flex-col items-start gap-6 md:flex-row">
              {/* 커버는 히어로 전체 배경(풀블리드)이라 걸침 없음 — 보더·섀도만 규칙 통일. */}
              <div
                className="relative grid h-[140px] w-[140px] shrink-0 place-items-center overflow-hidden rounded-[28px] border-[3px] border-white text-white shadow-lg"
                style={{
                  background: logoBoxBackground,
                  // 공유요소 전환 — 목록 카드 로고에서 모핑되어 들어온다.
                  viewTransitionName: `club-logo-${club.id}`,
                }}
              >
                <ClubLogo logoUrl={club.logoUrl} thumbnailUrl={club.logoThumbnailUrl}>
                  <span className="text-[56px] font-bold leading-none">
                    {initial}
                  </span>
                </ClubLogo>
              </div>

              <div className="flex-1 pt-2">
                <div className="mb-3.5 flex flex-wrap items-center gap-2">
                  {club.centralClub && <span className="pill pill-solid">중앙동아리</span>}
                  <span className="pill">
                    {categoryLabel}
                    {affiliation ? ` · ${affiliation}` : ''}
                  </span>
                  {recruitmentDisplayStatus && (
                    <span className="pill pill-solid">
                      {displayStatusLabel(recruitmentDisplayStatus)}
                    </span>
                  )}
                  {(club.foundedYear !== null || club.cohortNumber !== null) && (
                    <span className="text-[13px] text-charcoal-3">
                      {club.foundedYear !== null && `${club.foundedYear}년 창설`}
                      {club.foundedYear !== null && club.cohortNumber !== null && ' · '}
                      {club.cohortNumber !== null && `${club.cohortNumber}기`}
                    </span>
                  )}
                </div>
                <h1 className="mb-4 text-[56px] leading-none tracking-tightx">{club.name}</h1>
                {/* 이름 아래는 해시태그 — 소개 본문은 소개 탭에서만 보여준다(중복 제거). */}
                {club.tags.length > 0 && (
                  <div className="flex max-w-[580px] flex-wrap gap-1.5">
                    {club.tags.map((tagName) => (
                      <span key={tagName} className="pill pill-outline bg-paper/60 text-[12px]">
                        {tagLabel(tagName)}
                      </span>
                    ))}
                  </div>
                )}

                {isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="mt-4 flex items-center gap-1.5 text-xs text-charcoal-3 underline-offset-2 hover:text-danger hover:underline"
                  >
                    <FlagIcon />
                    신고하기
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ===================== 모바일 히어로 (md 미만) ===================== */}
      <div className="md:hidden">
        {/* 커버 배너(있으면) + 상단 액션바(오버레이). 부모 relative. */}
        <div className="relative">
          {heroImageUrl ? (
            <div className="relative h-[150px] w-full overflow-hidden bg-sage-mist">
              {club.coverUrl ? (
                /* 모바일 커버 배너. priority 없음 — 데스크탑 커버와 같은 이유(위 주석 참고). */
                <Image
                  src={club.coverUrl}
                  alt=""
                  aria-hidden
                  fill
                  sizes="100vw"
                  decoding="async"
                  className={cn('h-full w-full object-cover', mobileCoverFade.className)}
                  {...mobileCoverFade.imageProps}
                />
              ) : (
                // 활동 사진 storageKey 는 도메인 화이트리스트 밖 호스트·상대 경로가 섞여 있어 next/image 면 런타임 throw 로 상세 페이지 전체가 죽는다 — 그런 주소는 ResizedPhoto 가 원본 그대로 쓴다(활동 사진 탭과 동일 관례).
                <ResizedPhoto
                  photoUrl={heroImageUrl}
                  resizeWidth={1080}
                  alt=""
                  aria-hidden
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                  onError={() => setFailedHeroImageUrl(heroImageUrl)}
                />
              )}
              {/* 배너 하단을 cream 으로 페이드 — 아래 콘텐츠와 매끄럽게 잇고 겹친 로고를 받쳐준다. */}
              <div
                className="absolute inset-0 bg-gradient-to-t from-cream via-cream/20 to-transparent"
                aria-hidden
              />
            </div>
          ) : (
            <div className="h-[calc(3.25rem+env(safe-area-inset-top))]" />
          )}
          <ClubDetailTopBar clubId={club.id} />
        </div>

        <div className="px-4 pb-1">
          {/* 로고 · 동아리명 한 행 — 이름이 행 폭을 다 쓰도록 신고하기는 아래 메타 행으로 내렸다. */}
          <div className="flex items-center gap-3">
            <div
              // 로고 1/3만 커버에 걸침 — 히어로 프로필 규칙(편집 폼·Preview와 통일).
              // 겹침 마진과 self-start 를 행이 아닌 로고에 두는 게 핵심 — 행은 커버 아래에서
              // 시작해 이름이 몇 줄이든 아래로만 자라고, 로고 걸침 폭은 줄 수와 무관하게 일정하다.
              className={cn(
                'relative grid h-20 w-20 shrink-0 self-start place-items-center overflow-hidden rounded-[22px] border-[3px] border-white text-white shadow-lg',
                heroImageUrl ? '-mt-6' : 'mt-1',
              )}
              style={{
                background: logoBoxBackground,
                // 공유요소 전환 이름(club-logo-<id>)은 달지 않는다 — 모바일 히어로이고, 모바일 전환은 화면 전체 push 다(globals.css).
              }}
            >
              <ClubLogo logoUrl={club.logoUrl} thumbnailUrl={club.logoThumbnailUrl}>
                <span className="text-[34px] font-bold leading-none">{initial}</span>
              </ClubLogo>
            </div>
            {/* break-keep+anywhere: 한글은 어절 단위로 접고, 공백 없는 긴 이름(라틴·괄호)은
                글자 단위로 쪼개 잘림을 막는다. 글꼴 확대(OS 접근성 설정) 상태까지 방어. */}
            <h1 className="min-w-0 text-[28px] leading-[1.15] tracking-tightx break-keep [overflow-wrap:anywhere]">
              {/* 중앙동아리는 칩 대신 이름 뒤 은은한 체크 아이콘으로만 표시 — 없으면 단과대/일반. */}
              {club.centralClub ? (
                <>
                  {nameHead}
                  <span className="whitespace-nowrap">
                    {nameTail}
                    <VerifiedIcon />
                    <span className="sr-only"> 중앙동아리</span>
                  </span>
                </>
              ) : (
                club.name
              )}
            </h1>
          </div>

          {/* 소속(좌) 과 신고하기(우) 한 행 — 이름 행 폭을 비워 긴 동아리명을 살린다.
              창설년도·기수는 이 줄에서 뺐다 — 창설년도는 바로 아래 통계에, 기수는 상세정보 탭에
              이미 있어서 여기서 겹치기만 한다. 긴 소속이 접힐 때 신고하기가 첫 줄에 남도록 items-start. */}
          {(affiliationParts.length > 0 || isAuthenticated) && (
            <div className="mt-2.5 flex items-start gap-3">
              {affiliationParts.length > 0 && (
                <div className="min-w-0 text-[12px] text-charcoal-3">
                  {affiliationParts.join(' · ')}
                </div>
              )}
              {/* 글자(약 17px)는 그대로 두고 누르는 영역만 위아래 14px 씩 넓혀 44px 로 만든다 — 폭은 이미 44px 을 넘는다. */}
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="relative before:absolute before:inset-x-0 before:-inset-y-3.5 before:content-[''] ml-auto flex shrink-0 items-center gap-1.5 text-[11px] text-charcoal-3 underline-offset-2 hover:text-danger hover:underline"
                >
                  <FlagIcon />
                  신고하기
                </button>
              )}
            </div>
          )}

          {/* 이름 아래는 해시태그 — 소개 본문은 소개 탭에서만 보여준다(데스크탑 히어로와 동일 규칙). */}
          {club.tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {club.tags.map((tagName) => (
                <span key={tagName} className="pill pill-outline bg-paper/60 text-[11px]">
                  {tagLabel(tagName)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {reportOpen && (
        <ReportModal
          targetType="CLUB"
          targetId={club.id}
          targetLabel={club.name}
          onClose={() => setReportOpen(false)}
        />
      )}
    </>
  );
}

/**
 * 히어로 배너 이미지 — 운영진 커버가 우선, 없으면 활동 사진 첫 장(displayOrder 최소). 둘 다 없으면 null.
 *
 * 대표 활동(heroActivities)은 쓰지 않는다 — 별도 쿼리라 상세와 함께 실린다는 보장이 없다(조회가 실패하면 그 시드만 빠진다, #1457).
 * 그때 히어로가 두 번 그려져(스켈레톤→사진) 레이아웃만 흔들린다. photos 는 상세 응답에 이미 실려 와 추가 요청이 0 이다.
 * 서버가 displayOrder 오름차순으로 주지만 방어적으로 정렬한다(표시 8장 이내, 비용 무시 가능).
 * 공백뿐인 storageKey 는 건너뛴다. 형식 검증은 하지 않는다 — 잘못된 URL 은 <img onError> 가 흡수한다.
 */
export function resolveHeroImageUrl(club: Pick<ClubDetail, 'coverUrl' | 'photos'>): string | null {
  if (club.coverUrl) return club.coverUrl;
  return (
    [...club.photos]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((photo) => photo.storageKey.trim())
      .find((storageKey) => storageKey.length > 0) ?? null
  );
}

/** 중앙동아리 표시 아이콘 — 이름 톤에 묻히도록 muted 색·소형(옆 텍스트 대비 튀지 않게). */
function VerifiedIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className="ml-1.5 inline-block h-[17px] w-[17px] align-[-1.5px] text-charcoal-3"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="m8 12.2 2.7 2.7L16 9.6" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" x2="4" y1="22" y2="15" />
    </svg>
  );
}
