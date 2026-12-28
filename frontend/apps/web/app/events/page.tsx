import type { Metadata } from 'next';

import { EventsPage } from './_pages/EventsPage';

export const metadata: Metadata = {
  title: '행사 | 두잉',
  description: '대구대학교 동아리와 총동연이 여는, 누구나 갈 수 있는 행사',
};

// 정적 껍데기 — 목록은 브라우저가 받는다(/calendar 와 같다). 서버가 '오늘' 을 정하지 않는다.
export default function Page() {
  return <EventsPage />;
}
