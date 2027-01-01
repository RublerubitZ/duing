import { InterviewRoundsLanding } from './_pages/InterviewRoundsLanding';

type PageParams = {
  params: Promise<{ clubId: string; recruitmentId: string }>;
};

// 정적 셸 — 메뉴 프리페치가 로딩이 아니라 화면까지 미리 받는다. 지킬 것은 clubs/[clubId]/member/notices/page.tsx 주석과 같다.
export function generateStaticParams() {
  return [];
}

// Next.js 15 — params 가 Promise. Server Component 에서 await 후 Client Page 로 전달.
export default async function Page({ params }: PageParams) {
  const { clubId, recruitmentId } = await params;
  return (
    <InterviewRoundsLanding
      clubId={Number(clubId)}
      recruitmentId={Number(recruitmentId)}
    />
  );
}
