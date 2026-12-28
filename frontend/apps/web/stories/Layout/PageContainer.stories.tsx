import { HomeFooter } from '@/app/_components/HomeFooter';
import { ResourceNotFound } from '@/app/_components/ResourceNotFound';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../viewports';

// 페이지 폭 공식 — 상한 1280px, 좌우 여백 16 → 24 → 40px.
const meta = preview.meta({
  component: ResourceNotFound,
  args: {
    title: '동아리를 찾을 수 없어요',
    description: '주소가 바뀌었거나 삭제된 동아리입니다.',
    actionHref: '/clubs',
    actionLabel: '동아리 둘러보기',
  },
});

export const NotFoundPage = meta.story({});

export const ContainerWidth = meta.story({
  render: () => (
    <div className="mx-auto max-w-layout px-4 sm:px-6 md:px-10">
      <div className="card p-6 text-sm">콘텐츠가 놓이는 폭</div>
    </div>
  ),
});

export const FooterDesktop = meta.story({ globals: desktop, render: () => <HomeFooter /> });
export const FooterMobile = meta.story({ globals: mobile, render: () => <HomeFooter /> });
