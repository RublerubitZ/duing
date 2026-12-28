'use client';

import { useState } from 'react';
import Link from 'next/link';

import { toRoute } from '@/app/_lib/route';
import { useOperatorAccess } from '@/app/calendar/_lib/useOperatorAccess';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const composeHref = (clubId: number) => toRoute(`/clubs/${clubId}/member/events?compose=public`);

/** 운영진에게만 보이는 '행사 올리기'. 동아리가 여럿이면 먼저 고른다. */
export function EventComposeEntry() {
  const { managedClubs } = useOperatorAccess();
  const [isChoosing, setIsChoosing] = useState(false);
  const firstClub = managedClubs[0];
  if (!firstClub) return null;

  if (managedClubs.length === 1) {
    return (
      <Link href={composeHref(firstClub.clubId)} className="btn btn-primary btn-sm shrink-0 max-md:min-h-11">
        행사 올리기
      </Link>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setIsChoosing(true)} className="btn btn-primary btn-sm shrink-0 max-md:min-h-11">
        행사 올리기
      </button>
      <Dialog open={isChoosing} onOpenChange={setIsChoosing}>
        <DialogContent className="max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>어느 동아리 행사인가요?</DialogTitle>
          </DialogHeader>
          <ul className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {managedClubs.map((club) => (
              <li key={club.clubId}>
                <Link
                  href={composeHref(club.clubId)}
                  className="block rounded-lg px-3 py-3 text-sm font-semibold text-ink hover:bg-graysoft"
                >
                  {club.clubName}
                </Link>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
