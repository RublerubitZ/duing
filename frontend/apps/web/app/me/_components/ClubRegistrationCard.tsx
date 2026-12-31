import Link from 'next/link';

import type { MyClubRegistrationSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';

const REGISTRATION_HREF = toRoute('/me/club-registration');

// 카드와 자리 잡기(ClubRegistrationCardPlaceholder)가 함께 쓰는 틀 — 높이는 이 클래스들로만 정해진다
// (패딩 + 아이콘 상자 36px 과 두 줄 글자 중 큰 쪽). 바꾸면 둘이 함께 바뀌어 요약이 와도 아래 탭이 밀리지 않는다.
const OUTER_CLASS = 'max-w-layout mx-auto mt-4 mb-2 px-4 sm:px-6 md:px-10';
const BOX_CLASS = 'flex min-h-11 items-center gap-3 rounded-[14px] px-5 py-3';
const ICON_BOX_CLASS = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-sm';
const TITLE_LINE_CLASS = 'text-[14px] font-semibold';
const SECOND_LINE_CLASS = 'text-[13px]';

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
    <div className={OUTER_CLASS}>
      {/* 카드 전체가 링크다(시안) — 안에 버튼·링크를 겹쳐 두지 않는다. 높이는 터치 영역 44px 을 넘는다. */}
      <Link
        href={REGISTRATION_HREF}
        className={cn(
          BOX_CLASS,
          'bg-paper hover:bg-sage-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink forced-colors:border',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(ICON_BOX_CLASS, 'bg-sage/10 text-[18px] font-semibold text-sage-deep')}
        >
          ＋
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn(TITLE_LINE_CLASS, 'text-ink-deep')}>동아리 등록 신청</p>
          {/* 한글은 어절 단위로 끊고, 띄어쓰기 없는 긴 이름만 아무 데서나 끊는다(break-all 은 한글 어절 중간도 끊는다). */}
          <p className={cn(SECOND_LINE_CLASS, 'break-keep [overflow-wrap:anywhere]', secondLineColorClass)}>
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

/**
 * 요약을 받기 전(하이드레이션 전 포함) 카드 자리 — 같은 틀에 빈 줄 두 개(줄 높이만 차지하는 nbsp)라 한 줄 상태의 카드와 높이가 같다.
 * 이 화면 목록의 로딩처럼 회색 펄스 블록이다. 로딩 안내는 아래 섹션 스켈레톤이 하므로 보조기기에는 숨긴다.
 * 첫 조회가 실패하면 호출부가 이 자리를 지운다(드문 경로라 그때의 접힘은 받아들인다).
 */
export function ClubRegistrationCardPlaceholder() {
  return (
    <div aria-hidden="true" data-testid="club-registration-card-placeholder" className={OUTER_CLASS}>
      <div className={cn(BOX_CLASS, 'animate-pulse bg-graysoft motion-reduce:animate-none')}>
        <span className={ICON_BOX_CLASS} />
        <div className="min-w-0 flex-1">
          <p className={TITLE_LINE_CLASS}>{'\u00a0'}</p>
          <p className={SECOND_LINE_CLASS}>{'\u00a0'}</p>
        </div>
      </div>
    </div>
  );
}
