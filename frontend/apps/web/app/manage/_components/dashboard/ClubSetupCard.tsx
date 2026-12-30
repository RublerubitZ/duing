'use client';

import { useId } from 'react';
import Link from 'next/link';
import { Check, ChevronRight } from 'lucide-react';
import { useClubDetailQuery, useClubMembersQuery, useClubPhotosQuery, useClubRecruitmentsQuery } from '@duing/hooks';
import { cn } from '@/app/_lib/cn';
import { htmlToPlainText } from '@/app/_lib/htmlToPlainText';
import { toRoute } from '@/app/_lib/route';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';

/** 동아리 준비 목록 — 모바일(768px 미만)에서 모집이 하나도 없는 동아리에만 보인다. 닫힌 모집도 모집으로 센다. */
export function ClubSetupCard({ clubId }: { clubId: number }) {
  const headingId = useId();
  const isBelowMd = useIsBelowMd();
  const recruitmentsQuery = useClubRecruitmentsQuery(isBelowMd ? clubId : undefined);
  const hasNoRecruitment = recruitmentsQuery.data?.length === 0;
  // 카드를 그리지 않는 PC 와 모집이 있는 동아리에는 요청을 늘리지 않는다.
  const setupClubId = hasNoRecruitment ? clubId : undefined;
  const detailQuery = useClubDetailQuery(setupClubId);
  const photosQuery = useClubPhotosQuery(setupClubId);
  const membersQuery = useClubMembersQuery(setupClubId);
  const setupQueries = [detailQuery, photosQuery, membersQuery];

  // isError 로 보면 실패한 조회를 다시 받을 때마다(다른 카드의 '다시 시도'·창 전환) 자리표시가 끼어들어 아래 카드를 민다.
  const hasFailed = setupQueries.some((query) => query.data === undefined && query.isFetchedAfterMount);
  if (!hasNoRecruitment || hasFailed) return null;

  const isReady = setupQueries.every((query) => query.data !== undefined);
  const hasTagline = Boolean(detailQuery.data?.tagline?.trim());
  // 소개 글은 에디터가 HTML 로 저장한다 — 태그를 걷어내야 빈 문단을 '없음'으로 본다.
  const hasDescription = htmlToPlainText(detailQuery.data?.description ?? '') !== '';
  const clubPath = `/manage/clubs/${clubId}` as const;
  const steps = [
    {
      title: '동아리 소개 쓰기',
      description:
        hasTagline === hasDescription
          ? '동아리 목록과 상세에 보입니다'
          : hasTagline
            ? '소개 글이 아직 없습니다'
            : '한 줄 소개가 아직 없습니다',
      isDone: hasTagline && hasDescription,
      href: toRoute(`${clubPath}/info`),
    },
    {
      title: '로고 올리기',
      description: '목록에서 눈에 띄게 합니다',
      isDone: Boolean(detailQuery.data?.logoUrl),
      href: toRoute(`${clubPath}/info`),
    },
    {
      title: '활동 사진 올리기',
      description: '지원자가 가장 먼저 봅니다',
      isDone: (photosQuery.data?.length ?? 0) >= 1,
      href: toRoute(`${clubPath}/photos`),
    },
    {
      title: '부원 초대하기',
      description: '링크를 단체방에 보내면 됩니다',
      // 명단에는 회장도 들어 있다.
      isDone: (membersQuery.data?.length ?? 0) >= 2,
      href: toRoute(`${clubPath}/members`),
    },
    {
      title: '모집 만들기',
      description: '지원서와 면접까지 두잉에서 받습니다',
      isDone: false,
      href: toRoute(`${clubPath}/recruitments/new`),
    },
  ];
  const doneCount = steps.filter((step) => step.isDone).length;

  return (
    <section aria-labelledby={headingId} className="mb-4">
      <div className="card overflow-hidden">
        <div className="flex min-h-9 items-center justify-between gap-2 px-4 pt-4">
          <h2 id={headingId} className="text-sm font-semibold text-charcoal">동아리 준비하기</h2>
          {isReady ? (
            <>
              <span aria-hidden className="text-xs tabular-nums text-charcoal-3">{doneCount} / {steps.length}</span>
              {/* 화면 낭독기는 위 글자를 '2'·'슬래시'·'5' 세 조각으로 읽는다. */}
              <span className="sr-only">{`${steps.length}개 중 ${doneCount}개 끝남`}</span>
            </>
          ) : null}
        </div>
        <div aria-hidden className="mx-4 mb-3 mt-2 h-1.5 overflow-hidden rounded-full bg-graysoft">
          <div className="h-full rounded-full bg-sage" style={{ width: `${isReady ? (doneCount / steps.length) * 100 : 0}%` }} />
        </div>
        <div className="relative">
          {/* 받는 동안에도 줄을 숨긴 채 깔아 둔다 — 좁은 폭에서 설명이 두 줄로 접혀도 다 받았을 때 아래 카드가 밀리지 않게. */}
          <ul className={cn(!isReady && 'invisible')}>
            {steps.map((step) => (
              <li key={step.title}>
                <Link
                  href={step.href}
                  className="flex min-h-[60px] items-center gap-3 border-t border-line px-4 py-2 transition hover:bg-sage-tint focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid h-6 w-6 shrink-0 place-items-center rounded-full border',
                      step.isDone ? 'border-ink bg-ink text-paper' : 'border-field',
                    )}
                  >
                    {step.isDone ? <Check size={14} /> : null}
                  </span>
                  <span className="min-w-0 flex-1 break-keep">
                    <span
                      className={cn(
                        'block text-[15px]',
                        step.isDone ? 'text-charcoal-3' : 'font-semibold text-ink-deep',
                      )}
                    >
                      {step.title}
                    </span>{' '}
                    <span className="block text-[13px] text-charcoal-3">{step.description}</span>
                  </span>{' '}
                  {step.isDone ? (
                    <span className="sr-only">끝남</span>
                  ) : (
                    <ChevronRight size={18} aria-hidden className="shrink-0 text-charcoal-3" />
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {isReady ? null : (
            <ListRowsSkeleton
              rows={5}
              rowClassName="h-12"
              className="absolute inset-0 px-4 py-1.5"
              label="동아리 준비 목록 불러오는 중"
            />
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-charcoal-3">모집을 만들면 이 카드는 사라집니다</p>
    </section>
  );
}
