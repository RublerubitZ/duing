import type { Metadata } from 'next';

import { SponsorsPage } from '../_pages/SponsorsPage';

export const metadata: Metadata = {
  title: '학생총회 후원 안내 | 두잉',
  description: '학생총회를 위해 마음을 모아주신 졸업생 및 동문 여러분의 후원 내역이에요.',
  alternates: { canonical: '/assembly/sponsors' },
  // 학교 구성원만 보는 게시판 글을 옮긴 화면이라 검색 결과에는 올리지 않는다.
  robots: { index: false, follow: true },
};

export default function Page() {
  return <SponsorsPage />;
}
