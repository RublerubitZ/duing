'use client';

import { useEffect, useRef } from 'react';

import { ADSENSE_CLIENT_ID } from './AdSenseScript';

// 본문 아래 단위의 겉 상자 — 위 여백은 채워졌을 때만 주고(차단·로더 실패는 상태가 붙지 않는다), 미게재면 접는다.
const BELOW_CONTENT_FRAME =
  'has-[ins[data-ad-status=filled]]:mt-10 has-[ins[data-ad-status=unfilled]]:hidden';
// 목록 사이 단위의 겉 상자 — 채워지면 목록 행(ClubListItem)과 같은 둥근 테두리 상자가 된다. 채워지기 전에는 높이 0 이라 보이지 않는다.
// display:none 으로 숨기지 않는다 — 폭 0 인 자리에 요청하면 로더가 오류를 내고 광고를 싣지 못한다.
// 테두리는 border 가 아니라 바깥 ring(그림자)이다 — 로더는 요청 때의 폭으로 소재를 잡으므로, 채워진 뒤 안쪽 폭이 줄면 소재가 잘린다.
// 안쪽(inset) 그림자는 소재(iframe) 아래에 그려져 가려진다. 대가로 행의 테두리보다 좌우 1px 바깥에 그려진다.
const LIST_ROW_FRAME =
  'overflow-hidden has-[ins[data-ad-status=filled]]:rounded-2xl has-[ins[data-ad-status=filled]]:ring-1 has-[ins[data-ad-status=filled]]:ring-line has-[ins[data-ad-status=filled]]:bg-paper has-[ins[data-ad-status=unfilled]]:hidden';

// 광고 단위 — 애드센스 콘솔에서 위치마다 따로 만든 단위다(실적을 위치별로 가른다). ID·레이아웃 키는 공개 값이다(시크릿 아님).
// attributes 는 콘솔이 준 코드의 속성 그대로다: 디스플레이(반응형)와 인피드(fluid + 레이아웃 키)는 형식이 다르다.
const AD_UNITS = {
  noticeDetail: {
    slot: '9333444310',
    frameClassName: BELOW_CONTENT_FRAME,
    attributes: { 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' },
  },
  clubDetail: {
    slot: '3125013209',
    frameClassName: BELOW_CONTENT_FRAME,
    attributes: { 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' },
  },
  clubListFeed: {
    slot: '8346172415',
    frameClassName: LIST_ROW_FRAME,
    attributes: { 'data-ad-format': 'fluid', 'data-ad-layout-key': '-ht+1+6-14+1b' },
  },
} as const;

declare global {
  // 라이브러리(애드센스 로더) 전역 보강 — 로더가 오기 전에는 요청을 쌓아 두는 배열이다.
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export type AdPlacement = keyof typeof AD_UNITS;

type Props = {
  placement: AdPlacement;
};

/**
 * 수동 광고 단위 — 상세 본문 아래(디스플레이)와 목록 사이(인피드).
 *
 * <p>광고 로더(AdSenseScript)를 실은 문서에서만 쓴다: 상세는 서버(page.tsx)가 광고 대상으로 판정한 문서, 목록은 레이아웃 로더의
 * 허용 경로(AdSenseLoader)다. 인터셉트 모달 상세·동아리 공지 셸처럼
 * 서버가 판정하지 않은 화면에는 그리지 않는다 — 앞선 화면의 로더가 문서에 남아 있어, 그리면 판정 없는 화면에 광고가 실제로 나간다.
 *
 * <p>자리 높이는 미리 잡지 않는다 — 반응형 단위는 높이가 폭·소재마다 다르고, 광고 차단·미게재면 빈 상자가 남는다. 대가로 광고가
 * 채워질 때 그 아래(모바일 한 열에서는 옆 카드들·뒤 목록 행)가 밀린다 — 첫 화면에 걸리면 CLS 로 잡힌다.
 *
 * <p>로더가 오기 전에 이 단위가 사라지면(시드 뒤 재요청 404, 로그아웃으로 다시 마운트) 쌓아 둔 요청이 짝 없는 채 남아 로더가
 * 콘솔에 오류를 남길 수 있다 — 화면에는 영향이 없다.
 */
export function AdSenseUnit({ placement }: Props) {
  const unit = AD_UNITS[placement];
  // 같은 <ins> 에 push 를 두 번 하면 로더가 TagError 를 던진다 — StrictMode 의 effect 재실행을 막는다(ref 는 재실행에도 남는다).
  const requestedRef = useRef(false);

  useEffect(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    // 로더가 아직 안 왔으면 배열에 쌓였다가 로더가 도착해 처리한다. 차단기가 바꿔 놓은 객체가 던져도 화면은 그대로 둔다.
    try {
      (window.adsbygoogle = window.adsbygoogle ?? []).push({});
    } catch {
      // 광고는 부가 요소다 — 실패해도 본문에 영향을 주지 않는다.
    }
  }, []);

  return (
    <div className={unit.frameClassName}>
      <ins
        className="adsbygoogle block"
        data-ad-client={ADSENSE_CLIENT_ID}
        data-ad-slot={unit.slot}
        {...unit.attributes}
      />
    </div>
  );
}
