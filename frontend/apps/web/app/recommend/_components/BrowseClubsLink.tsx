import Link from 'next/link';

import { toRoute } from '@/app/_lib/route';

/** 탐색으로 가는 링크 — 이 화면에는 하단 탭바가 없다. */
export function BrowseClubsLink() {
  return (
    <Link
      href={toRoute('/clubs')}
      className="inline-flex min-h-11 items-center text-[15px] text-charcoal-2 underline decoration-sage underline-offset-4 hover:text-ink"
    >
      동아리 둘러보기
    </Link>
  );
}
