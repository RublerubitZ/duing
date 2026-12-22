'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import type { ClubSummary, RecommendedClub } from '@duing/types';

import { ClubLogo } from '@/app/_components/ClubLogo';
import { FavoriteToggleButton } from '@/app/_components/FavoriteToggleButton';
import { captureEvent } from '@/app/_lib/analytics';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { RecruitBadge } from '@/app/clubs/_components/RecruitBadge';
import { ScopeChip } from '@/app/clubs/_components/ScopeChip';
import { summaryToClub } from '@/app/clubs/_lib/clubAdapter';
import { clubAffiliationLabel, type Club } from '@/app/clubs/_lib/clubs';

import { BrowseClubsLink } from './BrowseClubsLink';
import { ScreenHeading } from './ScreenHeading';

function isRecruiting({ activeRecruitment }: ClubSummary) {
  return activeRecruitment?.displayStatus === 'OPEN' || activeRecruitment?.displayStatus === 'ALWAYS_OPEN';
}

type Props = {
  recommendations: RecommendedClub[];
  /** 오늘 남은 횟수. 받은 뒤 횟수가 다시 찼으면 null — 받을 때의 값이 맞지 않다. */
  remainingToday: number | null;
  /** 방금 받은 결과인지. 다른 화면에서 돌아온 때는 초점을 옮기지 않고 움직임도 없다. */
  isFresh: boolean;
  onStartOver: () => void;
};

/** 추천 결과 — 지금 지원할 한 곳, 나머지 모집 중, 모집 안 하는 곳. 빈 묶음은 제목째 그리지 않는다. */
export function RecommendationResult({ recommendations, remainingToday, isFresh, onStartOver }: Props) {
  const recruiting = recommendations.filter(({ club }) => isRecruiting(club));
  const notRecruiting = recommendations.filter(({ club }) => !isRecruiting(club));
  const [top, ...otherRecruiting] = recruiting;

  // grid-cols-1 을 빼면 한 줄로 두는 긴 이름만큼 열이 늘어나 모든 상자가 화면 밖으로 나간다.
  return (
    <div className="mx-auto grid max-w-[520px] grid-cols-1 items-start gap-10 px-5 pb-12 pt-7 lg:max-w-[1080px] lg:grid-cols-[420px_minmax(0,1fr)] lg:gap-14 lg:pt-14">
      <div className="grid gap-5 lg:sticky lg:top-12">
        <ScreenHeading takesFocus={isFresh} className="text-[28px]">
          {top ? '지금 지원한다면' : '지금 모집하는 곳 중에는 딱 맞는 곳이 없어요'}{' '}
          <span className="ml-1 inline-block rounded-full bg-sage-mist px-2.5 py-1 align-middle text-[13px] font-bold tracking-normal text-ink">
            AI 추천
          </span>
        </ScreenHeading>
        {top && <TopPick recommended={top} isFresh={isFresh} />}
      </div>

      <div className="grid grid-cols-1 gap-9">
        {otherRecruiting.length > 0 && (
          <section>
            <h2 className="mb-3 px-0.5 text-[20px] font-bold tracking-tightest text-ink-deep">
              여기도 지금 지원할 수 있어요
            </h2>
            <ClubRows clubs={otherRecruiting} group="recruiting" />
          </section>
        )}
        {notRecruiting.length > 0 && (
          <section>
            <h2 className="px-0.5 text-[20px] font-bold tracking-tightest text-ink-deep">
              지금은 모집 안 하지만 잘 맞아요
            </h2>
            <p className="mb-3 mt-1 px-0.5 text-sm text-charcoal-3">찜해 두면 모집을 시작할 때 알려 드려요.</p>
            <ClubRows clubs={notRecruiting} group="not_recruiting" />
          </section>
        )}
        <div className="grid justify-items-center gap-2 pt-4 text-center text-sm text-charcoal-3">
          {remainingToday === 0 ? (
            <p>오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.</p>
          ) : (
            <>
              <button type="button" onClick={onStartOver} className="btn btn-secondary min-h-[48px] text-base">
                다시 해 보기
              </button>
              {remainingToday !== null && <p>오늘 {remainingToday}번 더 할 수 있어요</p>}
            </>
          )}
          <BrowseClubsLink />
        </div>
      </div>
    </div>
  );
}

function TopPick({ recommended, isFresh }: { recommended: RecommendedClub; isFresh: boolean }) {
  const club = summaryToClub(recommended.club);
  const affiliation = clubAffiliationLabel(club);
  const reason = recommended.quote ?? club.tagline;
  return (
    <motion.article
      initial={isFresh ? { y: -70, rotate: -9, opacity: 0 } : false}
      animate={{ y: 0, rotate: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
      className="relative isolate"
    >
      {/* 뒤에 겹친 종이 두 장 */}
      <div aria-hidden className="absolute inset-0 -z-10 -rotate-[3.5deg] rounded-xl bg-sage-soft" />
      <div aria-hidden className="absolute inset-0 -z-10 rotate-3 rounded-xl bg-sage-mist" />
      <div className="rounded-xl bg-paper p-6 shadow-3 forced-colors:border">
        <div className="flex items-center gap-4">
          <LogoBox club={club} className="h-[84px] w-[84px] rounded-[22px] text-[34px]" />
          <div className="min-w-0 flex-1">
            <h2 className="break-keep text-[26px] font-bold leading-tight tracking-tightest text-ink-deep [overflow-wrap:anywhere]">
              {club.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-charcoal-3">
              <ScopeChip scope={club.scope} />
              {affiliation && <span>{affiliation}</span>}
              <RecruitBadge recruitment={club.activeRecruitment} />
            </div>
          </div>
          <FavoriteToggleButton
            clubId={club.id}
            className="z-10 -mr-2 h-11 w-11 shrink-0 self-start text-charcoal-3"
            favoritedClassName="text-coral"
          />
        </div>
        {reason && <q className="mt-4 block break-keep text-[17px] leading-relaxed text-charcoal [overflow-wrap:anywhere]">{reason}</q>}
        {/* 상자 전체가 이 링크다(after). 찜만 그 위에 있다. */}
        <Link
          href={toRoute(`/clubs/${club.id}`)}
          aria-label={`${club.name} 지원하러 가기`}
          onClick={() => captureEvent('ai_recommendation_club_opened', { club_id: club.id, group: 'top' })}
          className="btn btn-primary mt-5 min-h-[54px] w-full text-[17px] after:absolute after:inset-0 after:rounded-xl"
        >
          지원하러 가기
        </Link>
      </div>
    </motion.article>
  );
}

function ClubRows({ clubs, group }: { clubs: RecommendedClub[]; group: 'recruiting' | 'not_recruiting' }) {
  return (
    <ul className="grid grid-cols-1 gap-2.5">
      {clubs.map((recommended) => {
        const club = summaryToClub(recommended.club);
        const reason = recommended.quote ?? club.tagline;
        return (
          <li
            key={club.id}
            className="relative flex items-center gap-3 rounded-2xl bg-paper p-3.5 transition-shadow hover:shadow-2 forced-colors:border"
          >
            <LogoBox club={club} className="h-14 w-14 rounded-2xl text-[23px]" />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <Link
                  href={toRoute(`/clubs/${club.id}`)}
                  onClick={() => captureEvent('ai_recommendation_club_opened', { club_id: club.id, group })}
                  className="min-w-0 truncate text-[17px] font-bold leading-tight tracking-tightx text-ink-deep outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
                >
                  {club.name}
                </Link>
                <ScopeChip scope={club.scope} />
              </div>
              {/* 문장이 없어도 두 줄 높이를 비워 상자 크기를 맞춘다. */}
              <p className="mt-1 line-clamp-2 min-h-[2.9em] break-keep text-[13px] leading-[1.45] text-charcoal-2 [overflow-wrap:anywhere]">
                {reason && <q>{reason}</q>}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end justify-between gap-1 self-stretch">
              {group === 'recruiting' && <RecruitBadge recruitment={club.activeRecruitment} />}
              <FavoriteToggleButton
                clubId={club.id}
                className="z-10 -mb-2 -mr-2 mt-auto h-11 w-11 text-charcoal-3"
                favoritedClassName="text-coral"
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function LogoBox({ club, className }: { club: Club; className: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden font-bold leading-none text-white shadow-1',
        className,
      )}
      // 로고가 없거나 불러오지 못했을 때만 보인다 — 탐색 카드와 같은 색이다.
      style={{ background: `linear-gradient(135deg, ${club.color} 0%, ${club.color}CC 100%)` }}
    >
      <ClubLogo logoUrl={club.logoUrl} thumbnailUrl={club.logoThumbnailUrl}>
        {club.name.trim().charAt(0)}
      </ClubLogo>
    </div>
  );
}
