import Link from 'next/link';

import type { MyClubRegistrationSummary } from '@duing/types';

import { toRoute } from '@/app/_lib/route';

const REGISTRATION_HREF = toRoute('/me/club-registration');

type Props = {
  /** undefined = 아직 모름(조회 중·실패·하이드레이션 전) — 그리지 않는다. null = 신청 없음. */
  summary: MyClubRegistrationSummary | null | undefined;
};

/** 마이페이지 헤더와 섹션 탭 사이의 등록 신청 카드(스펙 §8-2). 요약 조회 결과만 쓴다(명단 복호화 없음). */
export function ClubRegistrationCard({ summary }: Props) {
  if (summary === undefined) return null;

  // 심사 중·반려일 때만 동아리 이름과 상태를 적는다. 신청 없음·승인·운영 중단은 안내 문구만 —
  // 승인 현황·다른 동아리 신청은 신청 화면이 보여 준다.
  const reviewingSummary =
    summary !== null && (summary.status === 'PENDING_APPROVAL' || summary.status === 'REJECTED') ? summary : null;
  // 둘째 줄 색은 상태를 따른다(시안) — 총동연 상태 배지(STATUS_BADGE_CLASS)와 같은 글자 토큰이다: 심사 중 warm-deep, 반려 coral-deep.
  // 안내 문구(신청 없음·승인·운영 중단)는 상태가 아니라 회색이다. 흰 바탕·hover(sage-mist) 모두 4.5:1 을 넘는다.
  const secondLineColorClass =
    reviewingSummary === null
      ? 'text-charcoal-2'
      : reviewingSummary.status === 'REJECTED'
        ? 'text-coral-deep'
        : 'text-warm-deep';
  return (
    <div className="max-w-layout mx-auto mt-4 mb-2 px-4 sm:px-6 md:px-10">
      {/* 카드 전체가 링크다(시안) — 안에 버튼·링크를 겹쳐 두지 않는다. 높이는 터치 영역 44px 을 넘는다. */}
      <Link
        href={REGISTRATION_HREF}
        className="flex min-h-11 items-center gap-3 rounded-[14px] bg-paper px-5 py-3 hover:bg-sage-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink forced-colors:border"
      >
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-sage/10 text-[18px] font-semibold text-sage-deep"
        >
          ＋
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink-deep">동아리 등록 신청</p>
          {/* 한글은 어절 단위로 끊고, 띄어쓰기 없는 긴 이름만 아무 데서나 끊는다(break-all 은 한글 어절 중간도 끊는다). */}
          <p className={`break-keep text-[13px] [overflow-wrap:anywhere] ${secondLineColorClass}`}>
            {reviewingSummary
              ? `${reviewingSummary.clubName} · ${reviewingSummary.status === 'REJECTED' ? '반려' : '심사 중'}`
              : '우리 동아리를 두잉에 올리고 싶다면'}
          </p>
        </div>
        <span aria-hidden="true" className="shrink-0 text-[18px] text-charcoal-3">
          ›
        </span>
      </Link>
    </div>
  );
}
