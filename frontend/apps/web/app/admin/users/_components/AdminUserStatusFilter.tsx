'use client';

import type { UserStatus } from '@duing/types';

import { cn } from '@/app/_lib/cn';

import { MOBILE_PILL_CLASS } from '../../_components/AdminStatusPills';

const OPTIONS: { label: string; value?: UserStatus }[] = [
  { label: '전체', value: undefined },
  { label: '정상', value: 'ACTIVE' },
  { label: '이용 정지', value: 'SUSPENDED' },
];

/** 옆의 '관리자만' 토글도 같은 칩으로 보이도록 내보낸다. */
export function filterChipClass(selected: boolean): string {
  return cn(
    'rounded-full border px-3 py-1 text-[12.5px] font-semibold transition-colors',
    MOBILE_PILL_CLASS,
    selected ? 'border-ink bg-ink text-paper' : 'border-line bg-paper text-charcoal-2 hover:bg-graysoft',
  );
}

type Props = {
  value?: UserStatus;
  onChange: (next?: UserStatus) => void;
  /** 이름 뒤에 붙일 건수(모바일). 모르거나 0 이면 붙이지 않는다. */
  totalCount?: number;
  suspendedCount?: number;
};

export function AdminUserStatusFilter({ value, onChange, totalCount, suspendedCount }: Props) {
  return (
    // shrink-0 이 없으면 옆의 검색 입력(w-full)이 남은 폭을 다 가져가 칩이 넓은 화면에서도 줄바꿈된다.
    // flex-wrap 은 그래도 폭이 모자라는 좁은 화면용 안전장치다(가로 스크롤 대신 줄바꿈).
    <div
      className="flex shrink-0 flex-wrap gap-1.5 max-md:flex-nowrap max-md:gap-2"
      role="group"
      aria-label="계정 상태 필터"
    >
      {OPTIONS.map((option) => {
        const selected = option.value === value;
        const count =
          option.value === undefined ? totalCount : option.value === 'SUSPENDED' ? suspendedCount : undefined;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={filterChipClass(selected)}
          >
            {option.label}
            {count ? ` ${count.toLocaleString('ko-KR')}` : ''}
          </button>
        );
      })}
    </div>
  );
}
