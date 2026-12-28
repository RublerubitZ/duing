'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useClubDetailQuery } from '@duing/hooks';
import { MemberPageHeader } from '../../_components/MemberPageHeader';
import { ClubEventList } from '../../_components/ClubEventList';

type Props = { clubId: number };

export function ClubMemberEventsPage() {
  const params = useParams<{ clubId: string }>();
  const clubId = params.clubId ? Number(params.clubId) : null;
  if (clubId === null) return null;

  return <ClubMemberEvents clubId={clubId} />;
}

function ClubMemberEvents({ clubId }: Props) {
  const { data: club } = useClubDetailQuery(clubId);

  return (
    <>
      <MemberPageHeader clubId={clubId} clubName={club?.name ?? '동아리'} />
      {/* useSearchParams 경계 — 정적 셸(page.tsx)이 주소의 쿼리를 읽지 않게 목록만 감싼다. */}
      <Suspense fallback={<ClubEventList clubId={clubId} />}>
        <ClubEventListFromAddress clubId={clubId} />
      </Suspense>
    </>
  );
}

function ClubEventListFromAddress({ clubId }: Props) {
  const opensPublicCompose = useSearchParams().get('compose') === 'public';
  return <ClubEventList clubId={clubId} opensPublicCompose={opensPublicCompose} />;
}
