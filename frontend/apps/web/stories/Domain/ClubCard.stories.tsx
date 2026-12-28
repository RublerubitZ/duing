import { fn } from 'storybook/test';

import { ClubCard } from '@/app/clubs/_components/ClubCard';
import { ClubListItem } from '@/app/clubs/_components/ClubListItem';
import type { Club } from '@/app/clubs/_lib/clubs';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../viewports';

const club: Club = {
  id: 1,
  name: '두잉 개발 동아리',
  tagline: '매주 수요일 저녁, 함께 웹 서비스를 만듭니다.',
  cat: 'IT',
  scope: '중앙',
  division: '학술',
  department: null,
  college: null,
  color: '#1F4A36',
  logoUrl: null,
  activeRecruitment: {
    recruitmentId: 10,
    displayStatus: 'OPEN',
    startDate: '2026-09-01',
    endDate: '2026-09-14',
  },
};

const clubs: Club[] = [
  club,
  {
    ...club,
    id: 2,
    name: '아주 긴 이름을 가진 사회복지학과 봉사 동아리 두드림',
    cat: '봉사',
    scope: '학과',
    division: null,
    department: '사회복지학과',
    color: '#B65672',
    activeRecruitment: { recruitmentId: 11, displayStatus: 'ALWAYS_OPEN', startDate: '2026-09-01', endDate: null },
  },
  { ...club, id: 3, name: '밴드 새벽', tagline: null, cat: '음악', color: '#406786', activeRecruitment: null },
];

const meta = preview.meta({
  component: ClubCard,
  args: { club, onLikeToggle: fn() },
  render: (args) => (
    <div className="max-w-xs">
      <ClubCard {...args} />
    </div>
  ),
});

export const Open = meta.story({});
export const Upcoming = meta.story({
  args: {
    club: {
      ...club,
      activeRecruitment: { recruitmentId: 12, displayStatus: 'UPCOMING', startDate: '2026-10-05', endDate: '2026-10-12' },
    },
  },
});
export const Closed = meta.story({
  args: {
    club: {
      ...club,
      activeRecruitment: { recruitmentId: 13, displayStatus: 'CLOSED', startDate: '2026-03-02', endDate: '2026-03-09' },
    },
  },
});
export const NoRecruitment = meta.story({ args: { club: { ...club, activeRecruitment: null } } });
export const Liked = meta.story({ args: { liked: true } });
export const LikeBusy = meta.story({ args: { isLikeBusy: true } });
export const Large = meta.story({ args: { size: 'lg' } });

// 데스크톱 목록은 카드 격자, 모바일 목록은 한 줄 항목으로 그린다 — 이름·소개 길이가 달라도 줄이 맞는지 본다.
export const ListDesktop = meta.story({
  globals: desktop,
  render: () => (
    <div className="grid grid-cols-3 gap-5">
      {clubs.map((each) => (
        <ClubCard key={each.id} club={each} />
      ))}
    </div>
  ),
});
export const ListMobile = meta.story({
  globals: mobile,
  render: () => (
    <>
      {clubs.map((each) => (
        <ClubListItem key={each.id} club={each} />
      ))}
    </>
  ),
});
