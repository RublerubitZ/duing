'use client';

import {
  COLLEGE_DISPLAY_NAME,
  GRADE_DISPLAY_NAME,
  isCollege,
  type AdminUserSearchResult,
} from '@duing/types';
import { ChevronRight } from 'lucide-react';

import { USER_ROLE_LABEL } from './AdminUsersTable';
import { UserStatusBadge } from './UserStatusBadge';

type Props = {
  items: readonly AdminUserSearchResult[];
  onOpenDetail: (user: AdminUserSearchResult) => void;
};

/**
 * 모바일(768px 미만) 회원 목록 — 카드 어디를 눌러도 상세가 열린다. 조치 버튼은 표와 같은 이유로 두지 않는다.
 * 정상·학생은 기본값이라 적지 않고, 학과·학년·단과대는 있는 값만 적는다.
 */
export function AdminUserList({ items, onOpenDetail }: Props) {
  return (
    <ul className="space-y-3">
      {items.map((user) => {
        const department = [user.major?.trim(), user.grade && GRADE_DISPLAY_NAME[user.grade]]
          .filter(Boolean)
          .join(' ');
        const collegeName = isCollege(user.college) ? COLLEGE_DISPLAY_NAME[user.college] : null;
        return (
          <li
            key={user.id}
            className="relative flex items-center gap-3 rounded-lg bg-paper p-4 text-[13px] leading-5 text-charcoal-2 [overflow-wrap:anywhere] forced-colors:border"
          >
            {/* 이름 바로 옆이라 읽어주면 "정 정하늘"이 된다. */}
            <span
              aria-hidden
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sage/15 text-[15px] font-bold text-ink"
            >
              {user.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[15px] font-semibold leading-snug text-ink-deep">{user.name}</span>
                {user.status === 'SUSPENDED' && <UserStatusBadge status={user.status} />}
                {user.role && user.role !== 'STUDENT' && (
                  <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-paper">
                    {/* 모르는 역할 값도 표처럼 원문으로 보인다. */}
                    {USER_ROLE_LABEL[user.role] ?? user.role}
                  </span>
                )}
              </p>
              {department && <p className="break-keep">{department}</p>}
              <p className="break-keep">
                {user.studentId}
                {collegeName && ` · ${collegeName}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenDetail(user)}
              aria-label={`${user.name} 상세`}
              className="-mr-2 grid h-11 w-8 shrink-0 place-items-center text-charcoal-3 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
