/* a-apply-status-parts.jsx → TypeScript 변환: ApplyRow */

import { daysUntilKst, formatTimeKst } from '@duing/hooks/datetime';

import { CAT_LABEL_COLOR } from '../_constants/data';
import { ClubLogo } from './ClubLogo';
import { StepTimeline } from './StepTimeline';
import { StatusBadge } from './StatusBadge';
import type React from 'react';
import type { App } from '../_constants/data';
import type { InterviewTodo } from './InterviewTodoCard';

type ApplyRowProps = {
  app: App;
  onOpen: (id: string) => void;
  isActive: boolean;
};

export function ApplyRow({ app, onOpen, isActive }: ApplyRowProps) {
  const labelColor = CAT_LABEL_COLOR[app.cat] ?? 'var(--sage-deep)';
  return (
    <div
      onClick={() => onOpen(app.id)}
      className="apply-row"
      style={{
        background: 'var(--paper)',
        border: `1px solid ${isActive ? 'var(--ink)' : 'transparent'}`,
        borderRadius: 14,
        padding: '16px 18px',
        cursor: 'pointer',
        transition: 'transform .15s ease, box-shadow .15s ease, border-color .15s ease',
      }}
      onMouseEnter={(e: React.MouseEvent<HTMLDivElement>) => {
        e.currentTarget.style.transform = 'translateY(-1px)';
        e.currentTarget.style.boxShadow = 'var(--shadow-2)';
        e.currentTarget.style.borderColor = 'var(--ink)';
      }}
      onMouseLeave={(e: React.MouseEvent<HTMLDivElement>) => {
        e.currentTarget.style.transform = 'none';
        e.currentTarget.style.boxShadow = 'none';
        if (!isActive) e.currentTarget.style.borderColor = 'transparent';
      }}
    >
      {/* 1. 로고 */}
      <div className="ar-logo">
        <ClubLogo logo={app.logo} size={50} />
      </div>

      {/* 2. 동아리 정보 */}
      <div className="ar-info">
        <div style={{
          display: 'inline-block',
          fontSize: 11, fontWeight: 700,
          color: labelColor,
          background: 'var(--sage-tint)',
          padding: '2px 7px', borderRadius: 999,
          marginBottom: 4,
          whiteSpace: 'nowrap',
        }}>{app.cat}</div>
        <div style={{
          fontSize: 15.5, fontWeight: 700,
          color: 'var(--ink-deep)',
          marginBottom: 2,
          lineHeight: 1.2,
        }}>{app.name}</div>
        <div style={{
          fontSize: 11, color: 'var(--charcoal-3)',
          marginBottom: 4,
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>{app.tag}</div>
        <div style={{
          fontSize: 11, color: 'var(--charcoal-3)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          지원일 {app.appliedDate}
        </div>
      </div>

      {/* 3. 타임라인 */}
      <div className="ar-timeline" style={{ padding: '0 2px' }}>
        <StepTimeline steps={app.steps} />
      </div>

      {/* 4. 상태 + 부가 정보 */}
      <div className="ar-status" style={{ textAlign: 'left' }}>
        {app.status && (
          <div style={{ marginBottom: 6 }}>
            <StatusBadge status={app.status} />
          </div>
        )}
        {app.right && (
          <>
            <div style={{ fontSize: 11, color: 'var(--charcoal-3)', marginBottom: 1 }}>
              {app.right.eyebrow}
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-deep)', fontVariantNumeric: 'tabular-nums' }}>
              {app.right.value}
            </div>
            {app.right.sub && (
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-deep)', fontVariantNumeric: 'tabular-nums' }}>
                {app.right.sub}
              </div>
            )}
          </>
        )}
      </div>

      {/* 5. 화살표 (lg+ 전용 — 그 아래는 카드 전체가 탭 영역) */}
      <div className="ar-arrow hidden place-items-center lg:grid" style={{ color: 'var(--charcoal-3)' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </div>
    </div>
  );
}

type MobileApplyRowProps = {
  app: App;
  /** 면접 시간을 골라야 하는 지원이면 그 할 일 */
  todo?: InterviewTodo;
  onOpen: (id: string) => void;
};

const deadlineNote = (deadline: string, now: Date): string | null => {
  const daysLeft = daysUntilKst(deadline, now);
  if (daysLeft < 0) return null;
  return daysLeft > 0 ? `마감까지 ${daysLeft}일` : `오늘 ${formatTimeKst(deadline)} 마감`;
};

/** 모바일 줄 — 동아리·모집·상태만 두고, 할 일의 마감이나 확정된 면접 일시를 한 줄 더한다. */
export function MobileApplyRow({ app, todo, onOpen }: MobileApplyRowProps) {
  const note = todo
    ? todo.deadline && deadlineNote(todo.deadline, new Date())
    : app.status === 'interview-scheduled' && app.right && `${app.right.value} ${app.right.sub ?? ''}`;
  return (
    <button type="button" onClick={() => onOpen(app.id)} className="card tap-card block w-full p-4 text-left">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-base font-bold text-ink-deep break-keep [overflow-wrap:anywhere]">{app.name}</span>{' '}
        <span className="shrink-0">
          {todo ? <span className="pill pill-warm">시간 고르기</span> : <StatusBadge status={app.status} />}
        </span>
      </span>
      <span className="mt-1 block text-sm text-charcoal-2 break-keep [overflow-wrap:anywhere]">{app.tag}</span>
      {note && (
        <span className="mt-1.5 block text-[13px] font-semibold tabular-nums text-ink-deep [overflow-wrap:anywhere]">{note}</span>
      )}
    </button>
  );
}
