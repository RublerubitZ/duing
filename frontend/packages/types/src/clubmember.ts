import type { College, Grade } from './user';

// 동아리 단위 역할 (Club-scoped). 시스템 전역 역할은 UserRole 참조.
export type ClubMemberRole = 'MEMBER' | 'OFFICER' | 'LEADER';

// 멤버 목록·EXPORT 응답의 회비 납부 상태 요약. BE MemberFeeStatus enum 과 1:1.
// 비-CANCELLED 청구 중 덜 낸 청구(PENDING 납부대기·PARTIAL_PAID 부분납부·OVERDUE 연체)가 1건이라도 있으면 UNPAID / 전부 완납 PAID / 청구 없음 NONE.
export type MemberFeeStatus = 'PAID' | 'UNPAID' | 'NONE';

// GET /admin/clubs/{clubId}/members — 총동연 전용 동아리원 명단(학교 제출용, BE AdminClubMemberResponse 1:1).
// 리더용 ClubMember 와 달리 college 를 포함하고 전화번호는 담지 않는다. grade·college 는 원값(라벨은 FE).
export type AdminClubMember = {
  memberId: number;
  name: string;
  studentId: string;
  major: string;
  college: College;
  grade: Grade;
  role: ClubMemberRole;
};

export type ClubMember = {
  memberId: number;
  userId: number;
  name: string;
  studentId: string;
  role: ClubMemberRole;
  joinedAt: string;
  major: string;
  grade: Grade;
  // 개인정보 최소 노출 정책에 따라 백엔드에서 마스킹된 값(010-****-5678). 미등록 시 null.
  phoneMasked: string | null;
  // 기수(회원이 합류한 기). use_generation 표시 설정과 무관하게 저장되며, 미설정 시 null.
  generation: number | null;
  feeStatus: MemberFeeStatus;
};

// 승급/강등 페이로드. LEADER 는 받을 수 없음 (3.7 transferLeader 로만 변경).
export type UpdateMemberRolePayload = {
  role: 'OFFICER' | 'MEMBER';
};

// PATCH /clubs/{clubId}/members/bulk — 여러 부원에게 같은 작업을 한 번에(BE ClubMemberBulkAction 1:1). 한 번에 최대 500명.
export type BulkUpdateClubMembersPayload = { memberIds: number[] } & (
  | { action: 'PROMOTE' | 'DEMOTE' | 'REMOVE' }
  | { action: 'CHANGE_GENERATION'; generation: number }
);

// 규칙에 걸린 부원만 failures 에 담기고 나머지는 처리된다. reason 은 서버 문구를 그대로 표시한다.
export type BulkUpdateClubMembersResult = {
  updated: number;
  failures: {
    memberId: number;
    reason: string;
  }[];
};

// 회장 이양 응답. formerLeader/newLeader 는 ClubMember 를 재사용하지만, BE 가 이양 응답에는
// 회비 상태를 계산하지 않고 feeStatus 를 항상 'NONE' 으로 채운다(generation 은 실값).
// ⚠️ 이 결과로 멤버 목록 캐시를 setQueryData 하지 말 것 — 회비 상태가 오염된다. invalidate 만 한다.
export type TransferLeaderResult = {
  formerLeader: ClubMember;
  newLeader: ClubMember;
};

export type ClubMemberExportRow = {
  memberId: number;
  name: string;
  studentId: string;
  major: string;
  phone: string | null;
  role: ClubMemberRole;
  joinedAt: string;
  generation: number | null;
  feeStatus: MemberFeeStatus;
};

/**
 * 회장이 명시적으로 조회한 원본 연락처. 목록(ClubMember)은 phoneMasked 만 제공하며,
 * 원본은 전용 API 응답으로만 존재한다.
 */
export type ClubMemberPhone = {
  phone: string;
};
