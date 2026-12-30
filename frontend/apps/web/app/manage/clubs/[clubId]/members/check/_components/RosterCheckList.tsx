import { useId } from 'react';
import type { ClubMember, Grade } from '@duing/types';
import { GRADE_DISPLAY_NAME } from '@duing/types';
import { formatDateKst } from '@duing/hooks';

import { clubMemberRoleLabel } from '@/app/_lib/clubMemberRoleLabel';
import { cn } from '@/app/_lib/cn';

type SelectionProps = {
  /** 거짓이면(임원) 체크박스 없이 보기만 한다. */
  selectable: boolean;
  selectedIds: ReadonlySet<number>;
  onToggleSelect: (memberId: number) => void;
};

type RosterCheckListProps = SelectionProps & {
  checkFirst: ClubMember[];
  others: ClubMember[];
};

export function RosterCheckList({ checkFirst, others, ...selection }: RosterCheckListProps) {
  return (
    <>
      <RosterGroup title="먼저 확인해 보세요" hint="졸업생·휴학생" members={checkFirst} {...selection} />
      <RosterGroup title="나머지 부원" members={others} {...selection} />
    </>
  );
}

type RosterGroupProps = SelectionProps & {
  title: string;
  hint?: string;
  members: ClubMember[];
};

function RosterGroup({ title, hint, members, selectable, selectedIds, onToggleSelect }: RosterGroupProps) {
  const headingId = useId();
  if (members.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="card overflow-hidden">
      <header className="flex flex-wrap items-baseline gap-x-2 px-4 pb-2.5 pt-3.5 md:px-5">
        <h2 id={headingId} className="text-sm">
          {title} <span className="font-semibold tabular-nums text-charcoal-3">{members.length}</span>
        </h2>
        {hint && <span className="text-xs text-charcoal-3">{hint}</span>}
      </header>
      <ul>
        {members.map((member) => {
          const checkboxId = `roster-member-${member.memberId}`;
          const isSelected = selectedIds.has(member.memberId);
          return (
            <li key={member.memberId} className="border-t border-line">
              {selectable ? (
                <label htmlFor={checkboxId} className={cn(ROW_CLASS, 'cursor-pointer', isSelected && 'bg-sage-tint')}>
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(member.memberId)}
                    // 아래 고정 바에 가려진 채 초점이 머물지 않게 여백을 두고 스크롤한다.
                    className="h-5 w-5 shrink-0 cursor-pointer accent-ink focus-visible:scroll-mb-24 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  />
                  <RosterMemberInfo member={member} />
                </label>
              ) : (
                <div className={ROW_CLASS}>
                  <RosterMemberInfo member={member} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ROW_CLASS = 'flex items-center gap-3 px-4 py-2.5 md:px-5 lg:min-h-12 lg:gap-3.5 lg:py-1.5';
const BADGE_CLASS = 'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold';

// 졸업·휴학은 학년 자리가 아니라 이름 옆 배지로 보인다.
const isGradeBadge = (grade: Grade) => grade === 'GRADUATED' || grade === 'ON_LEAVE';

/** 이름 옆 표시 — 임원·졸업생/휴학생·회비 미납. 탈퇴 확인 창도 같은 표시를 쓴다. */
export function RosterMemberBadges({ member }: { member: ClubMember }) {
  return (
    <>
      {member.role === 'OFFICER' && <span className="text-xs text-charcoal-3">{clubMemberRoleLabel(member.role)}</span>}{' '}
      {isGradeBadge(member.grade) && (
        <span className={cn(BADGE_CLASS, 'bg-graysoft text-charcoal-2')}>{GRADE_DISPLAY_NAME[member.grade]}</span>
      )}{' '}
      {member.feeStatus === 'UNPAID' && <span className={cn(BADGE_CLASS, 'bg-coral/10 text-coral-deep')}>회비 미납</span>}
    </>
  );
}

/** 세 줄로 쌓고, 사이드바를 빼고도 폭이 남는 lg 부터 한 줄로 편다. 칸 사이 {' '} 는 화면 낭독기가 칸을 붙여 읽지 않게 한다. */
function RosterMemberInfo({ member }: { member: ClubMember }) {
  const joinedDate = formatDateKst(member.joinedAt);

  return (
    <span className="min-w-0 flex-1 break-keep text-[13px] tabular-nums text-charcoal-3 [overflow-wrap:anywhere] lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_4.25rem_6.5rem_6.5rem] lg:items-center lg:gap-x-3.5 lg:text-charcoal-2">
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className="text-[15px] font-semibold text-ink-deep">{member.name}</span> <RosterMemberBadges member={member} />
      </span>{' '}
      <span className="mt-0.5 block lg:contents">
        <span>
          {member.major}
          {!isGradeBadge(member.grade) && ` · ${GRADE_DISPLAY_NAME[member.grade]}`}
        </span>{' '}
        <span className="lg:hidden">· </span>
        <span>{member.studentId}</span>
      </span>{' '}
      <span className="block lg:contents">
        <span>{member.phoneMasked}</span>{' '}
        {member.phoneMasked !== null && <span className="lg:hidden">· </span>}
        <span className="text-charcoal-3">
          {joinedDate.slice(0, 7)}
          <span className="max-md:hidden">{joinedDate.slice(7)}</span> 가입
        </span>
      </span>
    </span>
  );
}
