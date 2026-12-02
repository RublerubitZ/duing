'use client';

import { useEffect, useRef } from 'react';

import { cn } from '@/app/_lib/cn';

import { ADSENSE_CLIENT_ID } from './AdSenseScript';

// 광고 단위 ID(data-ad-slot)는 애드센스 콘솔에서 단위를 만들면 나오는 공개 값이다(시크릿 아님). 위치마다 단위를 따로 둬
// 실적을 가른다. 값이 없으면 그 자리는 그리지 않는다 — 프리뷰·로컬처럼 변수를 넣지 않은 빌드에는 수동 광고가 없다.
// NEXT_PUBLIC_* 는 빌드 때 글자 그대로 치환되므로 process.env[name] 같은 동적 접근으로 바꾸지 않는다.
const AD_SLOTS = {
  noticeDetail: process.env.NEXT_PUBLIC_ADSENSE_SLOT_NOTICE_DETAIL,
  clubDetail: process.env.NEXT_PUBLIC_ADSENSE_SLOT_CLUB_DETAIL,
} as const;

declare global {
  // 라이브러리(애드센스 로더) 전역 보강 — 로더가 오기 전에는 요청을 쌓아 두는 배열이다.
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export type AdPlacement = keyof typeof AD_SLOTS;

type Props = {
  placement: AdPlacement;
  className?: string;
};

/**
 * 수동 광고 단위(반응형 디스플레이) — 본문 아래 한 자리.
 *
 * <p>광고 로더(AdSenseScript)를 실은 문서에서만 쓴다: 상세 page.tsx 가 로더를 싣는 조건과 같은 조건으로 그린다. 로더 없는 문서
 * (인터셉트 모달 상세·동아리 공지 셸)에서 그리면 빈 자리만 남는다.
 *
 * <p>자리 높이는 미리 잡지 않는다 — 반응형 단위는 높이가 폭·소재마다 다르고, 광고 차단·미게재면 빈 상자가 남는다. 본문 맨 아래라
 * 광고가 채워지며 밀리는 것은 그 뒤 여백뿐이다. 미게재(data-ad-status="unfilled")면 여백째 접는다.
 */
export function AdSenseUnit({ placement, className }: Props) {
  const slot = AD_SLOTS[placement];
  // 같은 <ins> 에 push 를 두 번 하면 로더가 TagError 를 던진다 — StrictMode 의 effect 재실행을 막는다(ref 는 재실행에도 남는다).
  const requestedRef = useRef(false);

  useEffect(() => {
    if (!slot || requestedRef.current) return;
    requestedRef.current = true;
    // 로더가 아직 안 왔으면 배열에 쌓였다가 로더가 도착해 처리한다. 차단기가 바꿔 놓은 객체가 던져도 화면은 그대로 둔다.
    try {
      (window.adsbygoogle = window.adsbygoogle ?? []).push({});
    } catch {
      // 광고는 부가 요소다 — 실패해도 본문에 영향을 주지 않는다.
    }
  }, [slot]);

  if (!slot) return null;

  return (
    <div className={cn('has-[ins[data-ad-status=unfilled]]:hidden', className)}>
      <ins
        className="adsbygoogle block"
        data-ad-client={ADSENSE_CLIENT_ID}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
