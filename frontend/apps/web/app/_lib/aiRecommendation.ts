/** AI 동아리 추천을 화면에 내보낼지 — 빌드에 박히므로 바꾼 뒤에는 Vercel 에서 다시 배포한다. 서버(AI_RECOMMENDATION_ENABLED)를 먼저 켠다. */
export function isAiRecommendationEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED === 'true';
}
