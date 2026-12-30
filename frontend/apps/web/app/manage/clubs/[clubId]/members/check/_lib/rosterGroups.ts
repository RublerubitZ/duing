import type { ClubMember, Grade } from '@duing/types';

/** 점검 화면의 두 묶음 — 회장은 뺀다. 먼저 볼 사람은 졸업생 다음 휴학생이고, 그 안의 순서와 나머지는 서버가 준 순서다. */
export const groupRoster = (members: ClubMember[]) => {
  const candidates = members.filter((member) => member.role !== 'LEADER');
  const ofGrade = (grade: Grade) => candidates.filter((member) => member.grade === grade);
  const checkFirst = [...ofGrade('GRADUATED'), ...ofGrade('ON_LEAVE')];
  return { checkFirst, others: candidates.filter((member) => !checkFirst.includes(member)) };
};
