'use client';

import { scrollToPaginatedListStart } from '@/app/_lib/paginationScroll';

type Props = {
  page: number;
  totalPages: number;
  onChange: (next: number) => void;
  ariaLabel?: string;
  /** 둘 다 지정하면 좌측에 "1–20 / 42건" 범위를 표기한다. 총계가 부정확한 병합 목록 등에선 생략. */
  totalElements?: number;
  pageSize?: number;
  /** 기본 여백(mt-8)은 목록 아래에 독립적으로 놓일 때 기준이다 — 카드 안에 들어갈 땐 호출부가 조정한다. */
  className?: string;
};

export function Pagination({
  page,
  totalPages,
  onChange,
  ariaLabel = '페이지',
  totalElements,
  pageSize,
  className = 'mt-8',
}: Props) {
  if (totalPages <= 1) return null;

  const windowSize = 5;
  const start = Math.max(0, Math.min(page - 2, totalPages - windowSize));
  const end = Math.min(totalPages, start + windowSize);
  const visible: number[] = [];
  for (let i = start; i < end; i++) visible.push(i);

  const showRange = totalElements !== undefined && pageSize !== undefined && totalElements > 0;
  // 다른 페이지로 갈 때만 새 페이지의 첫머리로 옮긴다 — 현재 번호를 다시 누른 것은 이동이 아니다(onChange 는 그대로 부른다).
  const changePage = (event: React.MouseEvent<HTMLButtonElement>, next: number) => {
    onChange(next);
    if (next !== page) scrollToPaginatedListStart(event.currentTarget);
  };

  return (
    <nav aria-label={ariaLabel} className={`flex items-center justify-center gap-1.5 ${className}`}>
      {showRange && (
        <span className="mr-1.5 text-xs tabular-nums text-charcoal-3">
          {page * pageSize + 1}–{Math.min(totalElements, (page + 1) * pageSize)} / {totalElements}건
        </span>
      )}
      <button
        type="button"
        onClick={(event) => changePage(event, page - 1)}
        disabled={page === 0}
        className="tap-44 px-3 py-1.5 rounded-md text-[13px] font-semibold text-charcoal-2 disabled:text-charcoal-3 disabled:cursor-not-allowed hover:bg-graysoft"
      >이전</button>
      {visible.map((p) => (
        <button
          key={p}
          type="button"
          onClick={(event) => changePage(event, p)}
          aria-current={p === page ? 'page' : undefined}
          // 옆 번호와 간격이 6px 라 좌우는 그 절반만 넓힌다.
          className={`tap-44 max-md:before:-inset-x-[3px] min-w-[34px] px-2 py-1.5 rounded-md text-[13px] font-semibold ${
            p === page ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-graysoft'
          }`}
        >{p + 1}</button>
      ))}
      <button
        type="button"
        onClick={(event) => changePage(event, page + 1)}
        disabled={page >= totalPages - 1}
        className="tap-44 px-3 py-1.5 rounded-md text-[13px] font-semibold text-charcoal-2 disabled:text-charcoal-3 disabled:cursor-not-allowed hover:bg-graysoft"
      >다음</button>
    </nav>
  );
}
