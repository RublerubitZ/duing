import type { Metadata } from 'next';

import { VerifyPage } from '../_pages/VerifyPage';

export const metadata: Metadata = {
  title: '재학생 인증 | 두잉',
  description: '학생총회 택시팟을 올리려면 재학생 인증을 해 주세요.',
  alternates: { canonical: '/assembly/verify' },
};

export default function Page() {
  return <VerifyPage />;
}
