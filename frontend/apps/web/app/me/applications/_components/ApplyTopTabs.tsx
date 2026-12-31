/* a-apply-status-parts.jsx → TypeScript 변환: ApplyTopTabs */

import { cn } from '@/app/_lib/cn';
import { FILTER_GROUPS, FILTERS, PAGE_MAX, PAGE_PAD } from '../_constants/data';
import type { Counts, FilterKey } from '../_constants/data';

type Props = {
  active: FilterKey[];
  onToggle: (key: FilterKey) => void;
  /** 모바일 알약 — 묶음에 든 상태를 한꺼번에 고른다 */
  onSelectGroup: (keys: FilterKey[]) => void;
  /** 목록을 기다리는 중 — 알약 위에 할 일 카드가 끼어들 수 있어 그때까지 알약은 자리만 차지한다 */
  isListPending: boolean;
  /** null 은 불러오는 중 — 숫자를 그리지 않는다(거짓 0 방지) */
  counts: Counts | null;
};

export function ApplyTopTabs({ active, onToggle, onSelectGroup, isListPending, counts }: Props) {
  return (
    <section style={{ padding: `22px ${PAGE_PAD} 0` }}>
      {/* 정적 HTML 에 그려지는 자리라 폭은 CSS 로만 가른다 — JS 로 가르면 하이드레이션 뒤 줄 수가 바뀌어 화면이 밀린다. */}
      <div
        role="group"
        aria-label="지원 상태 묶음"
        className={cn('flex gap-1.5 md:hidden', isListPending && 'invisible')}
      >
        {FILTER_GROUPS.map(({ label, keys }) => {
          const isActive = keys.length === active.length && keys.every((key) => active.includes(key));
          return (
            <button
              key={label}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectGroup(keys)}
              className={cn(
                'min-h-11 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold tabular-nums',
                isActive ? 'border-ink-deep bg-ink-deep text-paper' : 'border-line bg-paper text-charcoal-2',
              )}
            >
              {label}
              {counts && ` ${keys.reduce((sum, key) => sum + (counts[key] ?? 0), 0)}`}
            </button>
          );
        })}
      </div>
      {/* display 를 인라인으로 적으면 hidden 을 이겨 모바일에도 보인다. */}
      <div className="hidden md:flex" style={{
        maxWidth: PAGE_MAX, margin: '0 auto',
        gap: 6, flexWrap: 'wrap',
      }}>
        {FILTERS.map(filterTab => {
          const isActive = active.includes(filterTab.key);
          return (
            <button
              key={filterTab.key}
              onClick={() => onToggle(filterTab.key)}
              // 두 줄로 꺾여 위아래는 줄 간격(6px)의 절반까지만 넓힌다 — 테두리가 있는 쪽은 1px 을 더한다.
              className={cn('tap-44', isActive ? 'max-md:before:-inset-y-[3px]' : 'max-md:before:-inset-y-1')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 14px',
                borderRadius: 999,
                border: isActive ? 'none' : '1px solid var(--gray-line)',
                background: isActive ? 'var(--ink-deep)' : 'var(--paper)',
                color: isActive ? 'var(--paper)' : 'var(--charcoal-2)',
                fontSize: 12.5, fontWeight: 600,
                fontFamily: 'inherit',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all .15s ease',
              }}
            >
              {filterTab.label}
              {counts && <span style={{
                fontSize: 11.5, fontWeight: 700,
                color: isActive ? 'rgba(255,255,255,0.85)' : 'var(--charcoal-3)',
                fontVariantNumeric: 'tabular-nums',
              }}>{counts[filterTab.key]}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
