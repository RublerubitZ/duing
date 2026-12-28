import { ClubExploreFallback } from '@/app/clubs/_components/ClubExploreFallback';

import preview from '../../.storybook/preview';
import { daysFromToday, desktop, mobile, tablet } from '../shared';

import type { ClubSummary } from '@duing/types';

const club: ClubSummary = {
  id: 1,
  name: '두잉 개발 동아리',
  category: 'ACADEMIC',
  division: '학술',
  college: null,
  logoUrl: null,
  status: 'ACTIVE',
  tags: [],
  tagline: '매주 수요일 저녁, 함께 웹 서비스를 만듭니다.',
  centralClub: true,
  activeRecruitment: {
    recruitmentId: 10,
    displayStatus: 'OPEN',
    startDate: daysFromToday(-7),
    endDate: daysFromToday(7),
  },
};

const clubs: ClubSummary[] = [
  club,
  {
    ...club,
    id: 2,
    name: '아주 긴 이름을 가진 사회복지학과 봉사 동아리 두드림',
    category: 'VOLUNTEER',
    division: null,
    college: 'SOCIAL_SCIENCE',
    department: '사회복지학과',
    tagline: '한 달에 두 번 지역 아동센터를 찾아갑니다.',
    centralClub: false,
    activeRecruitment: { recruitmentId: 11, displayStatus: 'ALWAYS_OPEN', startDate: daysFromToday(-30), endDate: null },
  },
  { ...club, id: 3, name: '밴드 새벽', category: 'ART', division: '문화예술', tagline: null, activeRecruitment: null },
];

// 동아리 탐색의 서버 렌더 화면 — md 미만은 한 줄 목록, 이상은 필터 자리와 카드 격자로 바뀐다.
const meta = preview.meta({
  component: ClubExploreFallback,
  args: { page: { content: clubs, page: 0, size: 20, totalElements: 3, totalPages: 1, hasNext: false } },
});

export const Mobile = meta.story({ globals: mobile });
export const Tablet = meta.story({ globals: tablet });
export const Desktop = meta.story({ globals: desktop });
export const Loading = meta.story({ args: { page: null } });
