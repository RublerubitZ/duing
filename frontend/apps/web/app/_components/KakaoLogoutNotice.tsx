'use client';

import { useEffect } from 'react';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { showDeferredKakaoLogoutNotice } from '@/app/_lib/kakaoLogoutNotice';

/** 문서를 새로 여는 로그아웃 뒤의 카카오 안내. 그리는 것은 없고 토스트만 띄운다. */
export function KakaoLogoutNotice() {
  const { addToast } = useToast();
  useEffect(() => showDeferredKakaoLogoutNotice(addToast), [addToast]);
  return null;
}
