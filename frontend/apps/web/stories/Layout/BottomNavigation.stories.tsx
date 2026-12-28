import { createPortal } from 'react-dom';

import { BottomNav } from '@/app/_components/BottomNav';

import preview from '../../.storybook/preview';
import { mobile } from '../shared';

// md 미만에서만 보인다. 활성 탭은 주소가 정한다.
const meta = preview.meta({
  component: BottomNav,
  globals: mobile,
  // 앱과 같이 .duing 밖, body 바로 아래에 그린다(app/layout.tsx).
  decorators: [(Story) => createPortal(<Story />, document.body)],
  parameters: { nextjs: { navigation: { pathname: '/' } } },
});

export const Home = meta.story({});
export const Clubs = meta.story({ parameters: { nextjs: { navigation: { pathname: '/clubs' } } } });
// 시설은 '일정·시설' 탭에 묶인다.
export const Facilities = meta.story({ parameters: { nextjs: { navigation: { pathname: '/facilities' } } } });
