import type { Metadata } from 'next';

import { TaxiPage } from '../_pages/TaxiPage';

export const metadata: Metadata = {
  title: '학생총회 택시팟 | 두잉',
  description: '재학생의 귀갓길 택시비를 졸업생이 1:1로 후원하는 택시팟이에요.',
  alternates: { canonical: '/assembly/taxi' },
};

export default function Page() {
  return <TaxiPage />;
}
