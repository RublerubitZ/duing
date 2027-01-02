import { JoinRequestsPage } from './_pages/JoinRequestsPage';

// 정적 셸 — 메뉴 프리페치가 로딩이 아니라 화면까지 미리 받는다. 지킬 것은 clubs/[clubId]/member/notices/page.tsx 주석과 같다.
export function generateStaticParams() {
  return [];
}

export default function Page({ params }: { params: Promise<{ clubId: string }> }) {
  return <JoinRequestsPage params={params} />;
}
