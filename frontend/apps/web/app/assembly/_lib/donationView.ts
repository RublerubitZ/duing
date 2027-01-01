import type { AssemblyDonation, AssemblyDonationCategory, AssemblyDonationStatus } from '@duing/types';

export const DONATION_SOURCE = '에브리타임 게시글';

export const DONATION_CATEGORY_LABELS: Record<AssemblyDonationCategory, string> = {
  DRINK: '음료',
  SNACK: '간식',
  WARM: '방한용품',
  GOODS: '물품',
  MONEY: '교통비·금전',
  ETC: '기타',
};

export const DONATION_STATUS_LABELS: Record<AssemblyDonationStatus, string> = {
  NEEDS_CHECK: '확인 필요',
  PLANNED: '예정',
  ONGOING: '진행 중',
  SOLD_OUT: '소진',
  ENDED: '종료',
};

/** 지금 받을 수 있는 것부터 — 확인하지 못한 후원은 끝난 후원보다 앞이다. */
const STATUS_ORDER: Record<AssemblyDonationStatus, number> = {
  ONGOING: 0,
  PLANNED: 1,
  NEEDS_CHECK: 2,
  SOLD_OUT: 3,
  ENDED: 4,
};

export const isFinishedDonation = ({ status }: Pick<AssemblyDonation, 'status'>) =>
  status === 'SOLD_OUT' || status === 'ENDED';

/** 금전 모금은 받아 가는 물품 후원과 섞지 않는다. */
export const isFundraising = ({ categories }: Pick<AssemblyDonation, 'categories'>) =>
  categories.includes('MONEY');

export type DonationFilter = AssemblyDonationCategory | 'ALL';

export function filterDonations(donations: readonly AssemblyDonation[], filter: DonationFilter): AssemblyDonation[] {
  return donations
    .filter(({ categories }) => filter === 'ALL' || categories.includes(filter))
    .sort((left, right) => STATUS_ORDER[left.status] - STATUS_ORDER[right.status] || left.id - right.id);
}

/** 관리자가 적은 주소라도 https 만 링크로 연다. */
export const safeHttpsUrl = (url: string | null) => (url?.startsWith('https://') ? url : null);
