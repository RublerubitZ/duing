/** 일정이 열리는 날 수(최소 1). 00:00 에 끝나면 그 날은 세지 않는다 — 18:00 ~ 다음 날 00:00 은 하루다. */
export function spanDays(startAt: string, endAt: string): number {
  const startDay = new Date(startAt.slice(0, 10));
  const endDay = new Date(endAt.slice(0, 10));
  const diffMs = endDay.getTime() - startDay.getTime();
  const lastDayCount = endAt.slice(11, 16) === '00:00' ? 0 : 1;
  return Math.max(1, Math.round(diffMs / 86_400_000) + lastDayCount);
}

export function formatRange(startAt: string, endAt: string): string {
  const startTime = startAt.slice(11, 16);
  const endTime = endAt.slice(11, 16);
  if (startTime === endTime) return startTime;
  return `${startTime}–${endTime}`;
}
