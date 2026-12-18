import type { Metadata } from 'next';

import { KakaoCallbackPanel } from './_components/KakaoCallbackPanel';

// 카카오가 돌려보내는 중간 문서 — 검색에 잡힐 이유가 없다.
export const metadata: Metadata = {
  title: '카카오 로그인 | 두잉',
  robots: { index: false, follow: false },
};

export default function KakaoCallbackPage() {
  return (
    <main className="duing flex min-h-dvh items-center justify-center bg-cream px-8">
      <KakaoCallbackPanel />
    </main>
  );
}
