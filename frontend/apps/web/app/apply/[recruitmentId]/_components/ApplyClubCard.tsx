'use client';

import { useId } from 'react';

import { kstDateTimeFormatter, parseKstInstant, useClubDetailQuery } from '@duing/hooks';

import { ClubLogo } from '@/app/_components/ClubLogo';
import { ddayLabel } from '@/app/_lib/dday';
import { RECRUITMENT_DISPLAY_STATUS_LABEL } from '@/app/_lib/recruitmentDisplay';
import { useRecruitmentDaysLeft } from '@/app/_lib/useRecruitmentDaysLeft';
import { clubCategoryLabel } from '@/app/clubs/[clubId]/_lib/clubCategoryLabel';
import type { ClubDetail, RecruitmentDetail } from '@duing/types';

type Props = {
  recruitment: RecruitmentDetail;
  /** 작성 중 마감·시작 전으로 지원할 수 없게 됐는가 — 마감일만 보는 D-day 알약이 조기 마감을 모르므로 숨긴다. */
  isClosed: boolean;
};

// "M월 D일 (요일)" — 로케일 패턴 대신 formatToParts 로 조립한다(ApplyForm 임시저장 시각과 같은 이유, TIMEZONE.md).
const SCHEDULE_DATE_FORMATTER = kstDateTimeFormatter({ month: 'numeric', day: 'numeric', weekday: 'short' });

const TERM_CLASS = 'text-xs text-charcoal-3 lg:text-[13.5px]';
const DETAIL_CLASS =
  'mt-0.5 flex flex-wrap items-center gap-1.5 break-keep text-sm font-semibold text-charcoal lg:mt-0 lg:text-[13.5px] lg:font-normal';

function scheduleDateLabel(isoDate: string, withWeekday: boolean): string | null {
  const parsed = parseKstInstant(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const formattedParts = SCHEDULE_DATE_FORMATTER.formatToParts(parsed);
  const partValue = (partType: Intl.DateTimeFormatPartTypes): string =>
    formattedParts.find((part) => part.type === partType)?.value ?? '';
  const dateLabel = `${partValue('month')}월 ${partValue('day')}일`;
  return withWeekday ? `${dateLabel} (${partValue('weekday')})` : dateLabel;
}

function interviewPeriodLabel(startDate: string, endDate: string | null): string | null {
  const startLabel = scheduleDateLabel(startDate, false);
  if (startLabel === null) return null;
  if (endDate === null || endDate === startDate) return startLabel;
  const endLabel = scheduleDateLabel(endDate, false);
  return endLabel === null ? startLabel : `${startLabel} ~ ${endLabel}`;
}

function affiliationLabel(club: ClubDetail): string {
  return [clubCategoryLabel(club.category), club.centralClub ? '중앙동아리' : club.department]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' · ');
}

export function ApplyClubCard({ recruitment, isClosed }: Props) {
  const titleId = useId();
  // 받는 중·실패여도 카드는 바로 그린다 — 로고 자리는 이니셜, 소속 줄은 빈 자리(폼을 막지 않는다).
  const { data: club } = useClubDetailQuery(recruitment.clubId);
  const daysLeft = useRecruitmentDaysLeft(recruitment.endDate);
  const deadlineText =
    recruitment.endDate === null
      ? RECRUITMENT_DISPLAY_STATUS_LABEL.ALWAYS_OPEN
      : (scheduleDateLabel(recruitment.endDate, true) ?? recruitment.endDate);
  const interviewText =
    recruitment.useInterview && recruitment.interviewStartDate !== null
      ? interviewPeriodLabel(recruitment.interviewStartDate, recruitment.interviewEndDate)
      : null;
  const affiliation = club ? affiliationLabel(club) : '';
  const initial = recruitment.clubName.trim().charAt(0);

  return (
    <section aria-labelledby={titleId} className="rounded-lg bg-paper p-5 forced-colors:border lg:p-6">
      <div className="flex items-center gap-3 lg:gap-3.5">
        <div className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-sage-mist lg:h-[52px] lg:w-[52px]">
          <ClubLogo logoUrl={club?.logoUrl} thumbnailUrl={club?.logoThumbnailUrl} alt="">
            <span aria-hidden="true" className="text-[19px] font-extrabold text-ink-deep lg:text-[22px]">
              {initial}
            </span>
          </ClubLogo>
        </div>
        <div className="min-w-0">
          {/* 상단 바 링크는 한 줄 말줄임이라 긴 이름은 여기서 두 줄까지 보인다. */}
          <p className="line-clamp-2 break-keep text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">
            {recruitment.clubName}
          </p>
          {/* 소속 줄 자리는 늘 둔다 — 조회가 끝나 글이 들어와도 이름·아래 내용이 밀리지 않게. 빈 자리는 같은 높이의 공백이라 읽지 않게 숨긴다. */}
          <p aria-hidden={affiliation ? undefined : true} className="mt-0.5 text-[12.5px] text-charcoal-3">
            {affiliation || '\u00A0'}
          </p>
        </div>
      </div>
      <h1
        id={titleId}
        className="mt-4 break-words text-[20px] font-bold leading-[1.35] tracking-tightest text-ink-deep lg:text-[22px]"
      >
        {recruitment.title}
      </h1>
      <dl className="mt-4 grid grid-cols-3 gap-2 tabular-nums lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-x-4 lg:gap-y-2.5">
        <div className="min-w-0 lg:contents">
          <dt className={TERM_CLASS}>마감</dt>
          <dd className={DETAIL_CLASS}>
            <span>{deadlineText}</span>
            {!isClosed && recruitment.endDate !== null && daysLeft !== null && daysLeft >= 0 && (
              <span className="rounded-full bg-warm/20 px-2 py-0.5 text-xs font-semibold text-warm-deep">
                {ddayLabel(daysLeft)}
              </span>
            )}
          </dd>
        </div>
        {interviewText !== null && (
          <div className="min-w-0 lg:contents">
            <dt className={TERM_CLASS}>면접</dt>
            <dd className={DETAIL_CLASS}>{interviewText}</dd>
          </div>
        )}
        {recruitment.capacity > 0 && (
          <div className="min-w-0 lg:contents">
            <dt className={TERM_CLASS}>모집 인원</dt>
            <dd className={DETAIL_CLASS}>{recruitment.capacity}명</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
