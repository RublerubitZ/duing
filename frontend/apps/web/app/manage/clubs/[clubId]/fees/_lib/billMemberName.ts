import type { ClubMember, FeeBill } from '@duing/types';

type BillMemberName = { name: string; studentId: string | null; isFormer: boolean };

/** 청구 대상의 표시 이름 — 서버가 준 이름 → 부원 목록 → 번호 순서. 이름과 학번은 한 출처에서만 가져온다. */
export function billMemberName(bill: FeeBill, member: ClubMember | undefined): BillMemberName {
  // 옛 서버는 formerMember 를 보내지 않는다 — 값이 없으면 나갔다고 단정하지 않는다.
  const isFormer = bill.formerMember === true;
  if (bill.memberName) {
    return { name: bill.memberName, studentId: bill.memberStudentId ?? null, isFormer };
  }
  if (member) {
    return { name: member.name, studentId: member.studentId, isFormer };
  }
  return { name: `${isFormer ? '탈퇴 회원' : '부원'} #${bill.userId}`, studentId: null, isFormer: false };
}
