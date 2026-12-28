import { InfoTabs } from '@/app/_components/InfoTabs';
import { PageSegment } from '@/app/_components/PageSegment';
import { CALENDAR_FACILITY_SEGMENT_ITEMS } from '@/app/_lib/mainNav';

import preview from '../../.storybook/preview';
import { mobile, noControls } from '../shared';

const meta = preview.meta({
  component: PageSegment,
  args: { label: '일정·시설', items: CALENDAR_FACILITY_SEGMENT_ITEMS },
  parameters: { nextjs: { navigation: { pathname: '/calendar' } } },
});

// 화면 안에서 형제 페이지를 오가는 세그먼트 — md 미만에서만 보인다.
export const Segment = meta.story({ globals: mobile });
export const Info = meta.story({
  parameters: { ...noControls, nextjs: { navigation: { pathname: '/notices' } } },
  render: () => <InfoTabs />,
});
