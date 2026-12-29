import { RoundWizard } from './_components/RoundWizard';

type PageParams = {
  params: Promise<{ clubId: string; recruitmentId: string }>;
  /** 미리 고를 지원서 id 를 쉼표로 이은 것 — 라운드를 확정한 직후 화면이 시간을 못 정한 사람들을 넘긴다. */
  searchParams: Promise<{ applicationIds?: string | string[] }>;
};

// Next.js 15 — params 가 Promise. Server Component 에서 await 후 Client Wizard 로 전달.
export default async function Page({ params, searchParams }: PageParams) {
  const { clubId, recruitmentId } = await params;
  const { applicationIds } = await searchParams;
  return (
    <RoundWizard
      clubId={Number(clubId)}
      recruitmentId={Number(recruitmentId)}
      preselectedApplicationIds={String(applicationIds ?? '')
        .split(',')
        .map(Number)
        .filter((applicationId) => Number.isInteger(applicationId) && applicationId > 0)}
    />
  );
}
