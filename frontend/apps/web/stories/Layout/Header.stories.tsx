import { ExploreNav } from '@/app/_components/ExploreNav';
import { HomeNav } from '@/app/_components/HomeNav';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../shared';

// 비로그인 상태만 담는다 — 로그인 상태(알림·내 메뉴)는 서버 조회가 필요하다.
const meta = preview.meta({
  component: ExploreNav,
  args: { slimOnMobile: true },
  parameters: { nextjs: { navigation: { pathname: '/clubs' } } },
});

export const Desktop = meta.story({ globals: desktop });
export const Mobile = meta.story({ globals: mobile });
export const Home = meta.story({
  parameters: { nextjs: { navigation: { pathname: '/' } } },
  render: ({ slimOnMobile }) => <HomeNav slimOnMobile={slimOnMobile} />,
});
