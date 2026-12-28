import { BottomNav } from '@/app/_components/BottomNav';

import preview from '../../.storybook/preview';
import { mobile } from '../viewports';

// md 미만에서만 보인다. 활성 탭은 주소가 정한다.
const meta = preview.meta({
  component: BottomNav,
  globals: mobile,
  parameters: { nextjs: { navigation: { pathname: '/' } } },
});

export const Home = meta.story({});
export const Clubs = meta.story({ parameters: { nextjs: { navigation: { pathname: '/clubs' } } } });
// 시설은 '일정·시설' 탭에 묶인다.
export const Facilities = meta.story({ parameters: { nextjs: { navigation: { pathname: '/facilities' } } } });
