import { getImageProps } from 'next/image';

// 운영 이미지 호스트 — next.config.mjs 의 images.remotePatterns 와 같은 값. 이 밖의 주소(개발 버킷·로컬 저장소·상대 경로)는
// 최적화기가 400 으로 거절하고 개발 서버에서는 next/image 가 던져 화면이 깨지므로 원본 그대로 쓴다.
const RESIZABLE_PHOTO_PREFIX = 'https://files.duings.com/';

/**
 * 로고 256 · 타일(가장 넓어도 약 350px) 640 · 대표 활동 카드와 모바일 배너 1080. 폭을 늘리면 이미지마다 변환이 한 건씩 늘어난다
 * (무료 월 5,000건).
 */
export type PhotoResizeWidth = 256 | 640 | 1080;

/**
 * 업로드 이미지를 지정한 폭으로 줄인 주소. 줄이는 것 말고도 Vercel 서울 엣지에서 나온다 — files.duings.com 은 국내 회선이
 * Cloudflare 로스앤젤레스를 거쳐 한 장에 왕복 약 150ms 가 더 든다. 최적화기가 받지 않는 주소면 원본을 그대로 돌려준다.
 */
export function resizedPhotoUrl(photoUrl: string, resizeWidth: PhotoResizeWidth): string {
  if (!photoUrl.startsWith(RESIZABLE_PHOTO_PREFIX)) return photoUrl;
  // getImageProps 의 src 는 2배 밀도용이라 절반을 넘겨 정확히 resizeWidth 짜리를 받는다. srcset 은 쓰지 않는다 — 기기마다 다른
  // 폭을 골라 변환이 늘고, PC·모바일 레이아웃이 DOM 에 함께 있는 대표 활동이 같은 사진을 두 폭으로 받는다.
  const size = resizeWidth / 2;
  return getImageProps({ src: photoUrl, alt: '', width: size, height: size }).props.src;
}
