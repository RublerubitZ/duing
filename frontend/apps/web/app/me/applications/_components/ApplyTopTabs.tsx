/* a-apply-status-parts.jsx → TypeScript 변환: ApplyTopTabs */

import { cn } from '@/app/_lib/cn';
import { FILTERS, PAGE_MAX, PAGE_PAD } from '../_constants/data';
import type { Counts, FilterKey } from '../_constants/data';

type Props = {
  active: FilterKey[];
  onToggle: (key: FilterKey) => void;
  /** null 은 불러오는 중 — 숫자를 그리지 않는다(거짓 0 방지) */
  counts: Counts | null;
};

export function ApplyTopTabs({ active, onToggle, counts }: Props) {
  return (
    <section style={{ padding: `22px ${PAGE_PAD} 0` }}>
      <div style={{
        maxWidth: PAGE_MAX, margin: '0 auto',
        display: 'flex', gap: 6, flexWrap: 'wrap',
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
