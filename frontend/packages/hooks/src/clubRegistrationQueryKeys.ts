export const clubRegistrationQueryKeys = {
  all: ['club-registrations'] as const,
  /** 최근 신청 요약 — 마이페이지 카드·신청 화면 분기. */
  mine: ['club-registrations', 'mine'] as const,
  /** 같은 1건의 제출 내용(명단 복호화) — 반려 현황의 '다시 신청'만 쓴다. mine 의 하위 키가 아니라 요약만 무효화할 때 함께 다시 나가지 않는다. */
  details: ['club-registrations', 'details'] as const,
  nameCheck: (name: string) => ['club-registrations', 'name-check', name] as const,
};
