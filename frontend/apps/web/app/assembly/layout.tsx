import type { ReactNode } from 'react';

import { ExploreNav } from '../_components/ExploreNav';
import { HomeFooter } from '../_components/HomeFooter';

// 크림 캔버스·GNB 를 레이아웃에 두는 이유와 min-h-lvh 근거는 faq/layout.tsx·notices/layout.tsx 참조(하단 탭바가 뜨는 캔버스).
export default function AssemblyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="duing min-h-lvh max-md:min-h-[calc(100lvh+60px)] bg-cream">
      <ExploreNav slimOnMobile />
      {children}
      <HomeFooter />
    </div>
  );
}
