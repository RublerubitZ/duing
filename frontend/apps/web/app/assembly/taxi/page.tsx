import type { Metadata } from 'next';

import { TaxiPage } from '../_pages/TaxiPage';

export const metadata: Metadata = {
  title: '학생총회 택시팟 | 두잉',
  description: '재학생이 쓴 교통비를 졸업생이 1:1로 후원하는 택시팟이에요.',
  alternates: { canonical: '/assembly/taxi' },
  // 학생이 적은 구간·시각·교통비가 7일 뒤 삭제돼도 검색 결과에 남지 않게 한다.
  robots: { index: false, follow: true },
};

export default function Page() {
  return <TaxiPage />;
}
