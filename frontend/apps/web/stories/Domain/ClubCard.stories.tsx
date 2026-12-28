import { fn } from 'storybook/test';

import { ClubCard } from '@/app/clubs/_components/ClubCard';
import { ClubListItem } from '@/app/clubs/_components/ClubListItem';

import preview from '../../.storybook/preview';
import { daysFromToday, mobile } from '../shared';

import type { Club } from '@/app/clubs/_lib/clubs';

const club: Club = {
  id: 1,
  name: '두잉 개발 동아리',
  tagline: '매주 수요일 저녁, 함께 웹 서비스를 만듭니다.',
  cat: '학술',
  scope: '중앙',
  division: '학술',
  department: null,
  college: null,
  color: '#1F4A36',
  logoUrl: null,
  activeRecruitment: {
    recruitmentId: 10,
    displayStatus: 'OPEN',
    startDate: daysFromToday(-7),
    endDate: daysFromToday(7),
  },
};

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
      activeRecruitment: { recruitmentId: 12, displayStatus: 'UPCOMING', startDate: daysFromToday(3), endDate: daysFromToday(10) },
    },
  },
});
export const Closed = meta.story({
  args: {
    club: {
      ...club,
      activeRecruitment: { recruitmentId: 13, displayStatus: 'CLOSED', startDate: daysFromToday(-14), endDate: daysFromToday(-7) },
    },
  },
});
export const NoRecruitment = meta.story({ args: { club: { ...club, activeRecruitment: null } } });
export const Liked = meta.story({ args: { liked: true } });
export const LikeBusy = meta.story({ args: { isLikeBusy: true } });
export const Large = meta.story({ args: { size: 'lg' } });

// md 미만 목록은 카드 대신 한 줄 항목으로 그린다.
export const MobileRow = meta.story({
  globals: mobile,
  render: ({ club: clubItem, liked, onLikeToggle }) => (
    <ClubListItem club={clubItem} liked={liked} onLikeToggle={onLikeToggle} />
  ),
});
