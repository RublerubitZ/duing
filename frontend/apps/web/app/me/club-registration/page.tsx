import type { Metadata } from 'next';

import { ClubRegistrationPage } from './_pages/ClubRegistrationPage';

export const metadata: Metadata = { title: '동아리 등록 신청 | 두잉' };

export default function Page() {
  return <ClubRegistrationPage />;
}
