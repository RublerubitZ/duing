// kakaoLogin.ts 와 나눠 둔다 — 그 파일은 zod 를 쓰고, 이 판정은 전역 providers 까지 올라가 모든 화면의 첫 로드에 실린다.

export function kakaoRestApiKey(): string | null {
  const restApiKey = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY?.trim();
  return restApiKey ? restApiKey : null;
}

/** 빌드에 REST API 키가 실렸는가. 꺼져 있으면 카카오 관련 화면 요소를 하나도 그리지 않는다. */
export function isKakaoLoginEnabled(): boolean {
  return kakaoRestApiKey() !== null;
}
