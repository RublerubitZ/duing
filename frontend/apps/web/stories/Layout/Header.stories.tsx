import { ExploreNav } from '@/app/_components/ExploreNav';
import { HomeNav } from '@/app/_components/HomeNav';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../viewports';

const meta = preview.meta({
  component: ExploreNav,
  args: { slimOnMobile: true },
  parameters: { nextjs: { navigation: { pathname: '/clubs' } } },
});

export const Desktop = meta.story({ globals: desktop });
export const Mobile = meta.story({ globals: mobile });
export const Home = meta.story({
  parameters: { nextjs: { navigation: { pathname: '/' } } },
  render: () => <HomeNav slimOnMobile />,
});
