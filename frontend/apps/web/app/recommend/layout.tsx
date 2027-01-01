import type { ReactNode } from 'react';

import { ExploreNav } from '../_components/ExploreNav';

export default function RecommendLayout({ children }: { children: ReactNode }) {
  return (
    <div className="duing min-h-dvh bg-cream">
      <ExploreNav active="동아리" slimOnMobile />
      {children}
    </div>
  );
}
