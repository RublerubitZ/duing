'use client';

import { Link } from 'next-view-transitions';

import { useHeartPop } from '@/app/_lib/useHeartPop';
import { ClubLogo } from '../../_components/ClubLogo';
import { RECRUITMENT_DISPLAY_STATUS_LABEL } from '../../_lib/recruitmentDisplay';
import { toRoute } from '../../_lib/route';
import { ScopeChip } from './ScopeChip';
import { CAT_COLORS, clubAffiliationLabel, type Club } from '../_lib/clubs';
import type { RecruitmentDisplayStatus } from '@duing/types';

// 꺼진 하트를 본 뒤 켜질 때만 팝 — 호출부에서 key 로 리마운트해 키프레임을 처음부터 재생한다
// (해제·낙관적 롤백은 색만 바뀌고, 이미 찜한 채로 들어온 화면에서는 튀지 않는다). 모바일 ClubListItem 과 같은 규칙.
function HeartIcon({ filled = false, pop = false }: { filled?: boolean; pop?: boolean }) {
  return filled ? (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className={pop ? 'animate-heart-pop' : undefined} aria-hidden>
      <path d="M12 21s-7.5-4.5-9.5-9.5C1 7 4.5 4 8 5c1.6.4 2.8 1.4 4 3 1.2-1.6 2.4-2.6 4-3 3.5-1 7 2 5.5 6.5C19.5 16.5 12 21 12 21z" />
    </svg>
  ) : (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

type Props = {
  club: Club;
  size?: 'md' | 'lg';
  liked?: boolean;
  isLikeBusy?: boolean;
  /**
   * 찜 상태(방향)를 아는지 — 모르는 동안 하트는 겉모습 그대로 aria-disabled 로 두고 클릭해도 토글하지 않는다
   * (disabled 의 반투명 깜빡임 방지, #1360). 찜 목록 도착 전 반영에는 하트 팝도 재생하지 않는다.
   */
  isFavoriteStateReady?: boolean;
  onLikeToggle?: (id: number) => void;
  /** 카드 누름(pointerdown) — 탐색 화면이 상세 선조회를 붙인다(스펙 P1 §3.4). 넘기지 않으면(서버 fallback·단독 렌더) 지금과 같다. */
  onPointerDown?: (event: React.PointerEvent<HTMLAnchorElement>) => void;
  /**
   * 신청서 미리보기(스펙 §8-1) — 링크·찜 버튼·공유요소 이름 없이 같은 모양만 그린다. 래퍼가 div 라 프리페치도 없다.
   * 감싸는 쪽이 미리보기 전체를 aria-hidden 으로 두고 옆에 설명 라벨을 단다.
   */
  preview?: boolean;
};

type StatusKey = RecruitmentDisplayStatus | 'NONE';

type StatusStyle = {
  label: string;
  dotClass: string;
  chipClass: string;
};

const STATUS_STYLES: Record<StatusKey, StatusStyle> = {
  OPEN:        { label: RECRUITMENT_DISPLAY_STATUS_LABEL.OPEN,     dotClass: 'bg-sage ring-[3px] ring-sage/20', chipClass: 'bg-sage-mist text-ink-deep' },
  // 우측 기간 영역이 "상시모집"을 표기하므로 칩은 모집 가능 상태만 말한다(중복 제거).
  ALWAYS_OPEN: { label: RECRUITMENT_DISPLAY_STATUS_LABEL.OPEN,     dotClass: 'bg-sage ring-[3px] ring-sage/20', chipClass: 'bg-sage-mist text-ink-deep' },
  UPCOMING:    { label: RECRUITMENT_DISPLAY_STATUS_LABEL.UPCOMING, dotClass: 'bg-warm', chipClass: 'pill-warm' },
  CLOSED:      { label: RECRUITMENT_DISPLAY_STATUS_LABEL.CLOSED,   dotClass: 'bg-charcoal-3', chipClass: 'bg-graysoft text-charcoal-2' },
  // '모집 없음'은 표시 상태 테이블의 키가 아니라 리터럴로 둔다.
  NONE:        { label: '모집 없음',                               dotClass: 'bg-charcoal-3', chipClass: 'bg-graysoft text-charcoal-2' },
};

// 미리보기(div)와 링크가 같은 모양을 쓴다 — 누를 수 있다는 신호(커서·hover 그림자)는 링크에만 붙인다.
const CARD_SHAPE_CLASS = 'relative flex flex-col gap-3.5 overflow-hidden bg-paper forced-colors:border rounded-[18px] p-[18px]';

/** "2026-08-08" → "8.8" — 앞자리 0 을 떼 달력 표기처럼 읽히게 한다. */
function formatMonthDay(isoDate: string): string {
  const parts = isoDate.split('-');
  const month = Number(parts[1] ?? '');
  const day = Number(parts[2] ?? '');
  return `${month}.${day}`;
}

function renderPeriod(club: Club): React.ReactNode {
  const recruitment = club.activeRecruitment;
  if (recruitment === null) {
    return null;
  }
  switch (recruitment.displayStatus) {
    case 'OPEN':
      if (recruitment.endDate === null) return null;
      return (
        <span className="font-bold text-ink">
          {formatMonthDay(recruitment.startDate)} - {formatMonthDay(recruitment.endDate)}
        </span>
      );
    case 'ALWAYS_OPEN':
      return <span className="font-bold text-ink">상시모집</span>;
    case 'UPCOMING':
      return (
        <span className="font-bold text-[var(--pill-warm-ink)]">
          {formatMonthDay(recruitment.startDate)}부터 모집
        </span>
      );
    case 'CLOSED':
      return <span className="text-charcoal-3">모집 종료</span>;
  }
}

export function ClubCard({
  club,
  size = 'md',
  liked = false,
  isLikeBusy = false,
  isFavoriteStateReady = true,
  onLikeToggle,
  onPointerDown,
  preview = false,
}: Props) {
  const cat = CAT_COLORS[club.cat];
  const affiliation = clubAffiliationLabel(club);
  // 백엔드가 먼저 배포한 새 모집 상태가 서버 렌더(ISR)를 깨지 않게 모르는 값은 '모집 없음'으로 본다.
  const displayStatus = club.activeRecruitment?.displayStatus;
  const statusKey: StatusKey = displayStatus && STATUS_STYLES[displayStatus] ? displayStatus : 'NONE';
  const statusStyle = STATUS_STYLES[statusKey];
  const logoSize = size === 'lg' ? 96 : 64;
  const initial = (club.name || '?').trim().charAt(0);
  const shouldPop = useHeartPop(liked, isFavoriteStateReady);

  const cardBody = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div
          className={`relative grid place-items-center shrink-0 text-white font-bold leading-none shadow-1 overflow-hidden ${size === 'lg' ? 'rounded-[22px]' : 'rounded-[16px]'}`}
          style={{
            width: logoSize,
            height: logoSize,
            // 로고 이미지가 있어도 항상 칠한다 — 이미지가 덮으므로 정상 로드 시 보이지 않고, 로드 실패 폴백(이니셜)에서만
            // 드러난다. 투명 PNG 는 흰색 대신 이 색이 비친다(허용).
            background: `linear-gradient(135deg, ${club.color} 0%, ${club.color}CC 100%)`,
            fontSize: size === 'lg' ? 44 : 30,
            letterSpacing: '-0.03em',
            // 공유요소 전환 — 상세 히어로의 같은 이름 로고로 모핑된다(clubs 목록 → 상세). 미리보기는 이동할 상세가 없어 달지 않는다.
            viewTransitionName: preview ? undefined : `club-logo-${club.id}`,
          }}
          aria-label={`${club.name} 로고`}
        >
          <ClubLogo logoUrl={club.logoUrl} thumbnailUrl={club.logoThumbnailUrl}>{initial}</ClubLogo>
        </div>

        {/* 계층 2 — 소속은 우측 상단 속성 자리(이름과 경쟁 금지), 하트는 그 옆 코너 액션. */}
        <div className="flex items-center gap-1 shrink-0">
          <ScopeChip scope={club.scope} />
          {preview ? (
            <span aria-hidden="true" className="grid place-items-center w-8 h-8 rounded-full shrink-0 bg-transparent text-charcoal-3">
              <HeartIcon />
            </span>
          ) : (
            <button
              type="button"
              aria-label={liked ? '찜 해제' : '찜 추가'}
              aria-pressed={liked}
              aria-disabled={!isFavoriteStateReady || undefined}
              disabled={isLikeBusy}
              onClick={(event) => {
                // 준비 전에도 카드 링크 이동은 막는다 — 토글만 건너뛴다.
                event.preventDefault();
                event.stopPropagation();
                if (isFavoriteStateReady) onLikeToggle?.(club.id);
              }}
              className={`grid place-items-center w-8 h-8 rounded-full shrink-0 disabled:opacity-50 ${liked ? 'bg-coral/10 text-coral' : 'bg-transparent text-charcoal-3'}`}
            >
              <HeartIcon key={liked ? 'on' : 'off'} filled={liked} pop={shouldPop} />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
          {/* 계층 1·2 — 이름 + 한줄 소개(1줄 말줄임). 미작성이면 문구 없이 빈 줄로 높이만 유지해
              모든 카드에서 카테고리 행 위치가 일정하게 정렬되도록 한다(NBSP가 줄 높이 확보). */}
          {/* 이름은 1줄 말줄임 — 카드 리듬(이름/소개/카테고리 각 1줄)을 모든 카드에서 고정한다.
              긴 이름이 카드를 늘리거나(2~3줄) 예약 공간이 구멍을 만들지 않도록 1줄이 유일해다.
              전체 이름은 title 툴팁·상세 페이지에서 확인(접근성 이름은 전체 유지). */}
          <h3 className="truncate text-[20px] leading-[1.25]" title={club.name}>
            {club.name}
          </h3>
          <p className="truncate text-[14px] text-charcoal-2 leading-[1.5]">
            {club.tagline ?? ' '}
          </p>
        </div>
        {/* 계층 3·4 — 카테고리는 pill 없이 카테고리별 색상 텍스트로, 소속(중앙=분과·단과대=학과)은 회색 보조 텍스트. */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-[13px] font-semibold ${cat.text}`}>{club.cat}</span>
          {affiliation && <span className="text-[13px] text-charcoal-3">{affiliation}</span>}
        </div>
      </div>

      <div className="mt-auto pt-3 flex items-center justify-between gap-2">
        {/* 기간 텍스트가 길어 줄바꿈될 때 칩이 눌려 "모집\n중"으로 세로 분리되지 않게 nowrap+shrink-0. */}
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap pl-2 pr-2.5 py-1 rounded-full text-[12px] font-bold tracking-[0.02em] ${statusStyle.chipClass}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotClass}`} />
          {statusStyle.label}
        </span>

        <span className="text-[13px] text-charcoal-2 inline-flex items-center gap-1.5">
          {renderPeriod(club)}
        </span>
      </div>
    </>
  );

  if (preview) {
    return <div className={CARD_SHAPE_CLASS}>{cardBody}</div>;
  }

  // 모집 없음·마감도 흐리게 그리지 않는다 — 탐색은 동아리 정보를 보는 화면이라 상태는 칩·기간 글자로만 말한다(#1759).
  return (
    <Link
      href={toRoute(`/clubs/${club.id}`)}
      onPointerDown={onPointerDown}
      className={`${CARD_SHAPE_CLASS} cursor-pointer transition hover:shadow-2`}
    >
      {cardBody}
    </Link>
  );
}