import { descriptionToPlainText } from '@/app/clubs/[clubId]/_lib/descriptionText';
import { applicantRow, newRowKey } from './registrationForm';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { ClubRegistrationOfficerRole, MyClubRegistrationDetail, User } from '@duing/types';

/**
 * 반려된 신청의 제출 내용 → '다시 신청' 폼 값. 1행(회장)은 지금 계정 값으로 다시 채우고, 나머지 명단은 제출 순서대로 옮긴다.
 * 파기·복호화 실패로 명단이 없으면 1행만 남긴다. 동의는 모두 새 제출이라 다시 받는다.
 */
export function detailToRegistrationValues(detail: MyClubRegistrationDetail, applicant: User): ClubRegistrationFormValues {
  const otherMembers = (detail.members ?? [])
    .filter((member) => member.officerRole !== 'LEADER')
    .map((member) => ({ rowKey: newRowKey(), member }));
  const rowKeyOfRole = (role: ClubRegistrationOfficerRole) =>
    otherMembers.find(({ member }) => member.officerRole === role)?.rowKey ?? '';
  return {
    name: detail.clubName,
    category: detail.category,
    centralClub: detail.centralClub,
    division: detail.division ?? '',
    college: detail.college ?? '',
    department: detail.department ?? '',
    tagline: detail.tagline ?? '',
    // 총동연이 콘솔 에디터로 소개를 고치면 HTML 로 저장된다 — 여러 줄 입력칸에는 태그가 글자로 보인다.
    description: descriptionToPlainText(detail.description ?? ''),
    logoUrl: detail.logoUrl ?? '',
    memberCount: detail.centralClub ? '' : String(detail.memberCount),
    members: [
      applicantRow(applicant),
      ...otherMembers.map(({ rowKey, member }) => ({
        rowKey,
        name: member.name,
        studentId: member.studentId,
        department: member.department,
        phone: member.phone,
      })),
    ],
    viceLeaderRowKey: rowKeyOfRole('VICE_LEADER'),
    treasurerRowKey: rowKeyOfRole('TREASURER'),
    advisorName: detail.advisor?.name ?? '',
    advisorDepartment: detail.advisor?.department ?? '',
    advisorConsentConfirmed: detail.advisor !== null && detail.advisorConsentConfirmed,
    bylawsText: detail.bylawsText ?? '',
    bylawsCoversMembership: detail.bylawsCoversMembership,
    bylawsCoversOfficers: detail.bylawsCoversOfficers,
    bylawsCoversFinance: detail.bylawsCoversFinance,
    privacyConsent: false,
    provisionConsent: false,
    noticeConsent: false,
    sensitiveConsent: false,
  };
}

/**
 * 불러온 내용에 명단·지도교수가 빠진 이유 — 빠지지 않았으면 null.
 * 단과대는 명단을 내지 않으므로 지도교수만 말한다. 지도교수를 안 적은 단과대 신청도 파기 표시는 붙을 수 있어 '적었다면'을 붙인다.
 */
export function prefillNotice(detail: MyClubRegistrationDetail): string | null {
  if (detail.purged) {
    return detail.centralClub
      ? '보관 기간이 지나 명단·지도교수 정보는 파기됐어요. 다시 적어 주세요.'
      : '보관 기간이 지나 지도교수 정보는 파기됐어요. 적었다면 다시 적어 주세요.';
  }
  if (detail.detailsUnavailable) {
    return detail.centralClub
      ? '명단·지도교수 정보를 불러오지 못했어요. 다시 적어 주세요.'
      : '지도교수 정보를 불러오지 못했어요. 적었다면 다시 적어 주세요.';
  }
  return null;
}

/**
 * 현황의 '고쳐서 다시 신청' 아래 안내 — 불러오지 못하는 정보가 있으면 무엇이 왜 빠지는지 적는다(prefillNotice 와 같은 구분).
 * 단과대는 명단을 내지 않으므로 지도교수만 말하고, 적지 않았을 수도 있어 '남아 있지 않아요'로 쓴다.
 */
export function reapplyNote(detail: MyClubRegistrationDetail): string {
  if (detail.purged) {
    return detail.centralClub
      ? '명단·지도교수 정보는 보관 기간이 지나 파기됐어요. 나머지 내용만 불러와요.'
      : '지도교수 정보는 보관 기간이 지나 남아 있지 않아요. 나머지 내용만 불러와요.';
  }
  if (detail.detailsUnavailable) {
    return detail.centralClub
      ? '명단·지도교수 정보는 지금 불러올 수 없어요. 나머지 내용만 불러와요.'
      : '지도교수 정보는 지금 불러올 수 없어요. 나머지 내용만 불러와요.';
  }
  return '적어 둔 내용은 그대로 불러와요.';
}
