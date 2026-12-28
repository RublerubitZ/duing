import { fn } from 'storybook/test';

import { NotificationItem } from '@/app/_components/NotificationItem';

import preview from '../../.storybook/preview';

import type { Notification } from '@duing/types';

const notification: Notification = {
  source: 'PERSONAL',
  id: 1,
  type: 'INTERVIEW_SCHEDULED',
  title: '면접 일정이 확정됐어요',
  body: '두잉 개발 동아리 면접이 9월 20일 14:00 로 정해졌습니다.',
  linkUrl: '/me/applications',
  isRead: false,
  readAt: null,
  createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
};

const meta = preview.meta({ component: NotificationItem, args: { notification, onClick: fn() } });

export const Unread = meta.story({});
export const Read = meta.story({ args: { notification: { ...notification, isRead: true } } });
export const Attention = meta.story({
  args: {
    notification: {
      ...notification,
      type: 'FEE_BILL_OVERDUE',
      title: '회비 납부 기한이 지났어요',
      body: '2학기 회비 20,000원이 아직 납부되지 않았습니다.',
    },
  },
});
