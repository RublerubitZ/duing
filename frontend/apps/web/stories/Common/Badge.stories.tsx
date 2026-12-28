import { BookingStatusBadge } from '@/app/_components/BookingStatusBadge';
import { StatusPill } from '@/app/_components/StatusPill';
import { UserStatusBadge } from '@/app/admin/users/_components/UserStatusBadge';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

import type { BookingStatus } from '@duing/types';

const PILL_CLASSES = [
  '', 'pill-solid', 'pill-outline', 'pill-warm', 'pill-warm-outline', 'pill-coral', 'pill-berry', 'pill-sky',
];
const BOOKING_STATUSES: BookingStatus[] = ['PENDING', 'APPROVED', 'CONFIRMED', 'REJECTED', 'CONFLICT', 'CANCELLED'];

const meta = preview.meta({ component: StatusPill, args: { label: '모집 중', className: '' } });

export const Default = meta.story({});

export const Variants = meta.story({
  parameters: noControls,
  render: () => (
    <div className="flex flex-wrap gap-2">
      {PILL_CLASSES.map((className) => (
        <StatusPill key={className} label={className || 'pill'} className={className} />
      ))}
    </div>
  ),
});

export const Booking = meta.story({
  parameters: noControls,
  render: () => (
    <div className="flex flex-wrap gap-3">
      {BOOKING_STATUSES.map((status) => (
        <BookingStatusBadge key={status} status={status} />
      ))}
    </div>
  ),
});

export const UserAccount = meta.story({
  parameters: noControls,
  render: () => (
    <div className="flex gap-3">
      <UserStatusBadge status="ACTIVE" />
      <UserStatusBadge status="SUSPENDED" />
    </div>
  ),
});
