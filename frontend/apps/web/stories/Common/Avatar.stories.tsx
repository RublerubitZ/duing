import { ClubLogo } from '@/app/_components/ClubLogo';

import preview from '../../.storybook/preview';

const meta = preview.meta({
  component: ClubLogo,
  args: { logoUrl: '/duing-mascot.png', alt: '두잉 개발 동아리 로고', children: '두' },
  // ClubLogo 는 부모 칸을 꽉 채운다 — 크기와 모서리는 쓰는 쪽이 정한다.
  decorators: [
    (Story) => (
      <div className="relative grid h-16 w-16 place-items-center overflow-hidden rounded-[16px] bg-ink text-[30px] font-bold text-white">
        <Story />
      </div>
    ),
  ],
});

export const Default = meta.story({});
export const Empty = meta.story({ args: { logoUrl: null } });
export const ErrorState = meta.story({ name: 'Error', args: { logoUrl: '/no-such-logo.png' } });
