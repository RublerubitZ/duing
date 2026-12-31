import { isClubCategory, isCollege } from '@duing/types';
import { summaryToClub } from '@/app/clubs/_lib/clubAdapter';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { MyClubRegistrationDetail } from '@duing/types';
import type { Club } from '@/app/clubs/_lib/clubs';

const PLACEHOLDER_NAME = '동아리 이름';

/** 신청서 값 → 탐색 카드 모양. 탐색 화면과 같은 변환기(summaryToClub)를 지나 색·분류 표기가 같다. id 0 은 미리보기 전용. */
export function toPreviewClub(values: ClubRegistrationFormValues): Club {
  return summaryToClub({
    id: 0,
    name: values.name.trim() || PLACEHOLDER_NAME,
    category: isClubCategory(values.category) ? values.category : 'OTHER',
    division: values.centralClub === true && values.division !== '' ? values.division : null,
    college: values.centralClub === false && isCollege(values.college) ? values.college : null,
    department: values.centralClub === false ? values.department.trim() || null : null,
    logoUrl: values.logoUrl === '' ? null : values.logoUrl,
    status: 'PENDING_APPROVAL',
    tags: [],
    tagline: values.tagline.trim() || null,
    centralClub: values.centralClub !== false,
    activeRecruitment: null,
  });
}

/** 제출 내용 → 탐색 카드 모양(현황 화면). */
export function detailToPreviewClub(detail: MyClubRegistrationDetail): Club {
  return summaryToClub({
    id: 0,
    name: detail.clubName,
    category: detail.category,
    division: detail.division,
    college: detail.college,
    department: detail.department,
    logoUrl: detail.logoUrl,
    status: detail.status,
    tags: [],
    tagline: detail.tagline,
    centralClub: detail.centralClub,
    activeRecruitment: null,
  });
}
