'use client';

import Link from 'next/link';

import type { MyClubMembership, StudentRecruitmentProjection } from '@duing/types';
import {
  RECRUITMENT_DISPLAY_STATUS_LABEL,
  displayStatusLabel,
  recruitmentPeriodLabel,
} from '../../../_lib/recruitmentDisplay';
import { ddayLabel } from '../../../_lib/dday';
import { useRecruitmentDaysLeft } from '../../../_lib/useRecruitmentDaysLeft';
import { toRoute } from '../../../_lib/route';
import { FavoriteToggleButton } from '../../../_components/FavoriteToggleButton';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { useClubApply, type ClubDetailCheck } from '../_lib/useClubApply';

type Props = {
  /** 진행 중인 모집(없으면 undefined). 모집중·예정·상시·마감 모두 받아 처리한다. */
  recruitment: StudentRecruitmentProjection | undefined;
  clubId: number;
  /** 뷰어의 이 동아리 소속. undefined = 비로그인·로딩(모름), null = 비소속, 객체 = 소속. */
  membership?: MyClubMembership | null;
  /** 상세 확인 상태 — 외부 폼은 누를 때 최신 상세로만 열고, 확인 실패면 새로고침을 안내한다(useClubApply). */
  detailCheck: ClubDetailCheck;
};

export function ClubRecruitmentCard({ recruitment, clubId, membership, detailCheck }: Props) {
  const {
    canApply,
    handleApply,
    applyButtonLabel,
    pendingLabel,
    existingApplicationId,
  } = useClubApply(recruitment, detailCheck);
  // 부원 모집에 이미 소속된 뷰어는 서버가 409 로 거절한다 — 누르기 전에 잠근다. 운영진 모집은 반대로 소속이어야 한다.
  const isAlreadyMember = membership != null && recruitment?.targetRole === 'MEMBER';
  // 확인 실패 안내는 잠긴 이유가 확인 실패일 때만 — 지원서 보기 링크는 그대로 열리고, 소속 잠금은 새로고침해도 그대로다.
  const showsCheckFailure =
    detailCheck.checkFailed && existingApplicationId === null && !isAlreadyMember;

  const status = recruitment?.displayStatus;
  const daysLeft = useRecruitmentDaysLeft(recruitment?.endDate);

  const header = (() => {
    if (!recruitment) return '모집 없음';
    // 마감 당일은 'D-day'(ddayLabel SSOT). 음수 구간은 카운트다운 없이 '모집중' 으로 폴백한다.
    if (status === 'OPEN') {
      const openLabel = RECRUITMENT_DISPLAY_STATUS_LABEL.OPEN;
      return daysLeft !== null && daysLeft >= 0
        ? `${openLabel} · ${ddayLabel(daysLeft)}`
        : openLabel;
    }
    if (status === 'ALWAYS_OPEN') return RECRUITMENT_DISPLAY_STATUS_LABEL.ALWAYS_OPEN;
    if (status === 'UPCOMING') {
      return `${RECRUITMENT_DISPLAY_STATUS_LABEL.UPCOMING} · ${recruitment.startDate}부터`;
    }
    return RECRUITMENT_DISPLAY_STATUS_LABEL.CLOSED;
  })();

  const heading = (() => {
    if (!recruitment) return '현재 진행 중인\n모집이 없습니다';
    if (status === 'OPEN') return '지금 바로\n지원할 수 있어요';
    if (status === 'ALWAYS_OPEN') return '언제든\n지원할 수 있어요';
    if (status === 'UPCOMING') return '곧 모집이\n시작돼요';
    return '이번 모집은\n종료됐어요';
  })();

  return (
    <aside className="relative">
      {/* 찜 버튼은 전 모집 상태 공통으로 카드 우상단에 플로팅한다(aside 가 positioning context). */}
      <FavoriteToggleButton clubId={clubId} size="md" className="absolute right-5 top-5" />
      <div className="rounded-[24px] forced-colors:border bg-paper p-7 shadow-2">
        <div className="mb-3 text-xs font-bold text-ink">
          {header}
        </div>
        <h3 className="mb-5 whitespace-pre-line font-body text-2xl font-bold text-ink-deep">
          {heading}
        </h3>

        {recruitment && (
          <div className="mb-5 flex flex-col gap-3.5 text-sm">
            <Row
              label="모집 인원"
              value={`${recruitment.capacity}명${recruitment.useInterview ? ' (서류 + 면접)' : ' (서류)'}`}
            />
            <Row
              label="모집 기간"
              value={recruitmentPeriodLabel(recruitment.startDate, recruitment.endDate)}
            />
            <Row
              label="모집 대상"
              value={recruitment.targetRole === 'OFFICER' ? '운영진' : '부원'}
            />
            {/* 면접을 끄면 서버가 면접 기간을 그대로 둔다(부분 갱신) — 인원의 '(서류)' 와 같은 기준으로 가린다. */}
            {recruitment.useInterview &&
              recruitment.interviewStartDate &&
              recruitment.interviewEndDate && (
                <Row
                  label="면접 일정"
                  value={`${recruitment.interviewStartDate} ~ ${recruitment.interviewEndDate}`}
                />
              )}
            {recruitment.applicantCount !== null && (
              <Row
                label="지원자"
                value={`${status === 'CLOSED' ? '최종' : '현재'} ${recruitment.applicantCount}명 지원`}
              />
            )}
            <Row label="상태" value={displayStatusLabel(recruitment.displayStatus)} last />
          </div>
        )}

        {recruitment?.targetRole === 'OFFICER' && (
          <p className="mb-5 rounded-md bg-warm/10 p-3 text-xs text-warm-deep">
            이 모집은 운영진 모집입니다. 이 동아리의 기존 부원만 지원할 수 있습니다.
          </p>
        )}

        {existingApplicationId !== null && !isAlreadyMember ? (
          // 이미 지원한 모집 — 서버가 409 로 막는 버튼 대신 제출한 지원서로 보낸다. 소속 잠금이 있으면 그 안내가 우선이다.
          <Link
            href={toRoute(`/me/applications/${existingApplicationId}`)}
            className="btn btn-secondary btn-big w-full"
          >
            지원 완료 · 지원서 보기
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleApply}
            disabled={!canApply || isAlreadyMember}
            // 누른 뒤 확인 중엔 disabled(딤)로 잠그지 않는다 — 색이 바뀌며 깜빡인다. aria-disabled 로 알리고 중복 클릭은 handleApply 가 무시한다.
            aria-disabled={pendingLabel !== null || undefined}
            className="btn btn-primary btn-big w-full disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isAlreadyMember ? (
              '이미 소속된 동아리예요'
            ) : (
              // 라벨은 누른 뒤에도 그대로다. 확인 중 스피너는 흐름 밖(라벨 왼쪽 절대 배치)이라 나타날 때도 사라질 때도 라벨이 움직이지 않고,
              // 0.8초 늦게 드러나 빠른 회선(0.5초 안팎)에선 보이지 않는다(.delayed-show-late) — 짧은 확인에 스피너가 깜빡이지 않게.
              <span className="relative inline-flex items-center">
                {pendingLabel !== null && (
                  <span
                    role="status"
                    aria-label={pendingLabel}
                    className="delayed-show-late absolute right-full mr-2 inline-flex"
                  >
                    <ButtonSpinner />
                  </span>
                )}
                {applyButtonLabel}
              </span>
            )}
          </button>
        )}
        {showsCheckFailure && (
          <p role="status" className="mt-3 text-center text-xs text-coral-deep">
            모집 정보를 확인하지 못했어요. 새로고침해 주세요.
          </p>
        )}
      </div>
    </aside>
  );
}

function Row({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div className={`flex gap-3 ${last ? '' : 'border-b border-dashed border-line pb-3'}`}>
      <div className="w-20 text-[12.5px] text-charcoal-3">{label}</div>
      <div className="flex-1 font-semibold text-charcoal">{value}</div>
    </div>
  );
}
