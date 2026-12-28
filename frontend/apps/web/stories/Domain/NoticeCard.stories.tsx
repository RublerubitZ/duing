import { fn } from 'storybook/test';

import { ClubNoticeCard } from '@/app/clubs/[clubId]/member/_components/ClubNoticeCard';

import preview from '../../.storybook/preview';

import type { NoticeCardItem } from '@duing/types';

const notice: NoticeCardItem = {
  id: 1,
  title: '2학기 정기 총회 안내',
  summary: '9월 15일 저녁 7시, 학생회관 301호에서 정기 총회를 엽니다. 회비 사용 내역과 하반기 일정을 함께 정합니다.',
  coverImageUrl: '',
  linkUrl: null,
  category: 'GENERAL',
  tags: [],
  pinned: false,
  expiresAt: null,
  createdAt: '2026-09-03T05:20:00Z',
  owningClubId: 1,
  clubName: '두잉 개발 동아리',
};

const meta = preview.meta({
  component: ClubNoticeCard,
  args: { clubId: 1, notice, canEdit: false, canDelete: false, onEdit: fn(), onDelete: fn() },
  render: (args) => (
    <ul>
      <ClubNoticeCard {...args} />
    </ul>
  ),
});

export const Default = meta.story({});
export const Pinned = meta.story({ args: { notice: { ...notice, pinned: true } } });
export const Editable = meta.story({ args: { canEdit: true, canDelete: true } });
