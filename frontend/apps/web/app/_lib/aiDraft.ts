/** AI 모집 초안을 화면에 내보낼지 — 빌드에 박히므로 바꾼 뒤에는 Vercel 에서 다시 배포한다. 서버(AI_PROVIDER)를 먼저 켠다. */
export function isAiDraftEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AI_DRAFT_ENABLED === 'true';
}
