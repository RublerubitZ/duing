'use client';

import { useState, type ComponentProps } from 'react';

import { resizedPhotoUrl, type PhotoResizeWidth } from '@/app/_lib/resizedPhotoUrl';

type Props = Omit<ComponentProps<'img'>, 'src' | 'srcSet' | 'alt'> & {
  photoUrl: string;
  alt: string;
  /** 받을 폭(px). 생략하면 원본을 그대로 받는다. */
  resizeWidth?: PhotoResizeWidth;
};

/**
 * 업로드 사진 `<img>` — 원본(수 MB) 대신 표시 크기에 맞게 줄인 사진을 받는다. 줄인 사진이 실패하면(무료 한도 초과 402·5xx)
 * 원본으로 한 번 되돌아가고, onError 는 원본까지 실패했을 때만 부른다.
 */
export function ResizedPhoto({ photoUrl, alt, resizeWidth, onError, ...imageProps }: Props) {
  // 실패한 주소만 기억한다 — 사진이 바뀌면 옛 실패는 새 주소와 어긋나 저절로 풀린다(ClubLogo 와 같은 방식).
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const resizedUrl = resizeWidth === undefined ? photoUrl : resizedPhotoUrl(photoUrl, resizeWidth);
  const isResized = resizedUrl !== photoUrl && resizedUrl !== failedUrl;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 한 폭만 받고 실패하면 원본으로 되돌리려고 next/image 대신 주소만 만들어 쓴다.
    <img
      // 하이드레이션 전에 이미 깨진 서버 HTML 사진 — React 는 그 error 를 다시 알리지 않는다. 호출처가 ref 를 주면 그쪽이
      // 이기므로, ref 를 쓰는 곳(HeroActivityImage)은 서버 HTML 에 사진을 싣지 않아야 한다.
      ref={(image) => {
        if (isResized && image?.complete && image.naturalWidth === 0) setFailedUrl(resizedUrl);
      }}
      {...imageProps}
      src={isResized ? resizedUrl : photoUrl}
      alt={alt}
      onError={(event) => {
        if (isResized) setFailedUrl(resizedUrl);
        else onError?.(event);
      }}
    />
  );
}
