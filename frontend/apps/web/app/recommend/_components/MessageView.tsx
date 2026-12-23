import type { ReactNode } from 'react';

import { BrowseClubsLink } from './BrowseClubsLink';
import { ScreenHeading } from './ScreenHeading';

type Props = {
  title: string;
  description: string;
  takesFocus: boolean;
  /** 버튼들. 탐색으로 가는 링크는 늘 아래에 있다. */
  children?: ReactNode;
};

/** 추천 화면의 안내 — 로그인 전, 실패, 빈 결과. */
export function MessageView({ title, description, takesFocus, children }: Props) {
  return (
    // ph-no-capture: 어떤 안내에서만 나오는 버튼이 있어, 누른 순번만으로 무슨 안내였는지(종교 문장이라 막힘) 드러난다.
    <section className="ph-no-capture mx-auto grid min-h-[70dvh] max-w-[520px] place-content-center justify-items-center gap-6 px-5 text-center">
      <div className="grid gap-3">
        <ScreenHeading takesFocus={takesFocus}>{title}</ScreenHeading>
        <p className="break-keep text-[15px] leading-relaxed text-charcoal-2">{description}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2.5">{children}</div>
      <BrowseClubsLink />
    </section>
  );
}
