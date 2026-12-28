import { todayKstDateString } from '@duing/hooks/datetime';
import type { StudentRecruitmentProjection } from '@duing/types';

import { ClubRecruitmentCard } from '@/app/clubs/[clubId]/_components/ClubRecruitmentCard';

import preview from '../../.storybook/preview';

// D-day 는 오늘을 기준으로 계산된다 — 날짜를 박아 두면 시간이 지나 마감으로 바뀐다.
const daysFromToday = (days: number) => todayKstDateString(new Date(Date.now() + days * 86_400_000));

const recruitment: StudentRecruitmentProjection = {
  id: 10,
  title: '2학기 신입 부원 모집',
  startDate: daysFromToday(-7),
  endDate: daysFromToday(7),
  displayStatus: 'OPEN',
  capacity: 20,
  useInterview: true,
  targetRole: 'MEMBER',
  applicationMode: 'SELF',
  externalFormUrl: null,
  interviewStartDate: daysFromToday(9),
  interviewEndDate: daysFromToday(11),
  applicantCount: 34,
};

const meta = preview.meta({
  component: ClubRecruitmentCard,
  args: {
    clubId: 1,
    recruitment,
    detailCheck: { checkedAt: Date.now(), checkFailed: false, recheck: async () => true },
  },
  render: (args) => (
    <div className="max-w-sm">
      <ClubRecruitmentCard {...args} />
    </div>
  ),
});

export const Open = meta.story({});
export const ClosingToday = meta.story({ args: { recruitment: { ...recruitment, endDate: daysFromToday(0) } } });
export const AlwaysOpen = meta.story({
  args: { recruitment: { ...recruitment, displayStatus: 'ALWAYS_OPEN', endDate: null, useInterview: false } },
});
export const Upcoming = meta.story({
  args: {
    recruitment: {
      ...recruitment,
      displayStatus: 'UPCOMING',
      startDate: daysFromToday(3),
      endDate: daysFromToday(10),
      applicantCount: null,
    },
  },
});
export const Closed = meta.story({
  args: { recruitment: { ...recruitment, displayStatus: 'CLOSED', endDate: daysFromToday(-1) } },
});
export const Empty = meta.story({ args: { recruitment: undefined } });
export const ErrorState = meta.story({
  name: 'Error',
  args: { detailCheck: { checkedAt: 0, checkFailed: true, recheck: async () => false } },
});
