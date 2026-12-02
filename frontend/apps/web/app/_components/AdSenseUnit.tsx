'use client';

import { useEffect, useRef } from 'react';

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
};

/**
 * 수동 광고 단위(반응형 디스플레이) — 본문 아래 한 자리.
 *
 * <p>서버(page.tsx)가 광고 대상으로 판정해 로더(AdSenseScript)를 실은 문서에서만 쓴다. 인터셉트 모달 상세·동아리 공지 셸처럼
 * 서버가 판정하지 않은 화면에는 그리지 않는다 — 앞선 화면의 로더가 문서에 남아 있어, 그리면 판정 없는 화면에 광고가 실제로 나간다.
 *
 * <p>자리 높이는 미리 잡지 않는다 — 반응형 단위는 높이가 폭·소재마다 다르고, 광고 차단·미게재면 빈 상자가 남는다. 대가로 광고가
 * 채워질 때 그 아래(모바일 한 열에서는 옆 카드들)가 밀린다 — 본문이 짧아 첫 화면에 걸리면 CLS 로 잡힌다. 위 여백은 채워졌을 때만
 * 주고(차단·로더 실패는 상태가 붙지 않는다), 미게재(data-ad-status="unfilled")면 접는다.
 *
 * <p>로더가 오기 전에 이 단위가 사라지면(시드 뒤 재요청 404, 로그아웃으로 다시 마운트) 쌓아 둔 요청이 짝 없는 채 남아 로더가
 * 콘솔에 오류를 남길 수 있다 — 화면에는 영향이 없다.
 */
export function AdSenseUnit({ placement }: Props) {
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
    <div className="has-[ins[data-ad-status=filled]]:mt-10 has-[ins[data-ad-status=unfilled]]:hidden">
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
