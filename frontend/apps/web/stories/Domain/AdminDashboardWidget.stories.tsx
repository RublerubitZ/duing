import { FeeKpiCards } from '@/app/admin/fees/_components/FeeKpiCards';
import { DashboardTaskGroupList } from '@/app/manage/_components/dashboard/DashboardTaskGroupList';
import { DashboardCard } from '@/components/dashboard/DashboardCard';

import preview from '../../.storybook/preview';
import { desktop, mobile, noControls } from '../shared';

import type { AdminFeeClubDetail, DashboardTaskGroup } from '@duing/types';

const groups: DashboardTaskGroup[] = [
  {
    key: 'NOW',
    tasks: [
      {
        source: 'RECRUITMENT',
        item: {
          type: 'APPLICANTS_AWAITING_REVIEW',
          recruitmentId: 10,
          recruitmentTitle: '2학기 신입 부원 모집',
          count: 12,
          pendingDays: 6,
          submitted: 10,
          onHold: 2,
        },
      },
      { source: 'OPERATION', item: { type: 'FEE_OVERDUE', count: 4 } },
    ],
  },
  {
    key: 'WAITING',
    tasks: [
      {
        source: 'OPERATION',
        item: { type: 'JOIN_REQUESTS_PENDING', count: 3, oldestRequestedAt: '2026-09-02T01:00:00Z' },
      },
    ],
  },
  {
    key: 'INFO',
    tasks: [
      {
        source: 'OPERATION',
        item: {
          type: 'FACILITY_BOOKING_ATTENTION',
          bookingId: 7,
          roomName: '학생회관 대연습실',
          date: '2026-09-10',
          startTime: '18:00:00',
          endTime: '20:00:00',
          status: 'REJECTED',
        },
      },
    ],
  },
];

const feeDetail: AdminFeeClubDetail = {
  clubId: 1,
  clubName: '두잉 개발 동아리',
  clubStatus: 'ACTIVE',
  memberCount: 48,
  activePolicyCount: 1,
  billCount: 46,
  paidCount: 38,
  unpaidCount: 5,
  overdueCount: 2,
  cancelledCount: 1,
  totalBilled: 900_000,
  totalPaid: 760_000,
  outstanding: 140_000,
  collectionRate: 84,
  bankMatchingActive: true,
};

// 콘솔 홈 카드 안에 할 일 목록을 넣은 실제 조합.
const meta = preview.meta({
  component: DashboardTaskGroupList,
  args: { clubId: 1, groups, now: new Date('2026-09-04T03:00:00Z'), variant: 'home', showCounts: true },
  render: (args) => (
    <DashboardCard title="할 일">
      <DashboardTaskGroupList {...args} />
    </DashboardCard>
  ),
});

export const TasksDesktop = meta.story({ globals: desktop });
export const TasksMobile = meta.story({ globals: mobile });
export const FeeSummaryDesktop = meta.story({ parameters: noControls, globals: desktop, render: () => <FeeKpiCards detail={feeDetail} /> });
export const FeeSummaryMobile = meta.story({ parameters: noControls, globals: mobile, render: () => <FeeKpiCards detail={feeDetail} /> });
