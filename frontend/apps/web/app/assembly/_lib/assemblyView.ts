import { formatDateTimeKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks/datetime';
import type {
  AssemblyPost,
  AssemblyQuorum,
  AssemblyRideDirection,
  AssemblySponsorship,
  AssemblyTransport,
} from '@duing/types';

/** 관리자가 아직 입력하지 않은 값의 자리 문구. */
export const TO_BE_ANNOUNCED = '공지 예정';

export type QuorumProgress = {
  current: number;
  target: number;
  /** 달성률(%) — 100 을 넘어도 그대로. 정족수 전에 100% 로 보이지 않게 내림한다. */
  percent: number;
  /** 막대 너비(%) — 100 에서 멈춘다. */
  barPercent: number;
  remaining: number;
};

/** 목표가 없거나 0 이면 null — 화면은 '정족수 공지 예정'. */
export function quorumProgress({ current, target }: AssemblyQuorum): QuorumProgress | null {
  if (target === null || target <= 0) return null;
  const percent = Math.floor((current / target) * 100);
  return {
    current,
    target,
    percent,
    barPercent: Math.min(100, percent),
    remaining: Math.max(0, target - current),
  };
}

const DATE_TIME_FORMATTER = kstDateTimeFormatter({
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `12월 28일 (월) 18:30` — KST 고정. 해석할 수 없는 값은 원문 그대로. */
export function formatAssemblyDateTime(value: string): string {
  const instant = parseKstInstant(value);
  return Number.isNaN(instant.getTime()) ? value : DATE_TIME_FORMATTER.format(instant);
}

export function formatCount(value: number): string {
  return value.toLocaleString('ko-KR');
}

const YOUTUBE_VIDEO_URL =
  /https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:live\/|watch\?v=)|youtu\.be\/)[\w-]+/;

/** 공지 본문에 적힌 유튜브 영상 주소 — 중계 주소가 바뀌면 관리자가 공지만 고치면 된다. 없으면 null. */
export function liveStreamHref(notices: readonly Pick<AssemblyPost, 'body'>[]): string | null {
  for (const { body } of notices) {
    const videoUrl = YOUTUBE_VIDEO_URL.exec(body)?.[0];
    if (videoUrl) return videoUrl;
  }
  return null;
}

/** 관리자 '현황' 탭이 올리는 공지 제목 — 공개 화면은 이 제목으로 충족 시각을 찾는다. */
export const QUORUM_REACHED_NOTICE_TITLE = '개회 정족수 충족';

/** 정족수 충족 공지 본문의 첫 `HH:MM` — 공지를 내리거나 고치면 화면도 따라간다. 없으면 null. */
export function quorumReachedTime(
  notices: readonly Pick<AssemblyPost, 'title' | 'body'>[],
): string | null {
  const notice = notices.find(({ title }) => title === QUORUM_REACHED_NOTICE_TITLE);
  return notice ? (/\d{1,2}:\d{2}/.exec(notice.body)?.[0] ?? null) : null;
}

export function hasSponsorship(sponsorship: AssemblySponsorship): boolean {
  return (
    sponsorship.title !== null ||
    sponsorship.body !== null ||
    sponsorship.currentAmount > 0 ||
    sponsorship.targetAmount !== null ||
    sponsorship.sponsorCount !== null
  );
}

/** 절대시각을 datetime-local 값(`2026-12-28T18:30`, KST 벽시계)으로 — 기기 시간대와 무관하다. */
export function toKstInputValue(instant: Date): string {
  return formatDateTimeKst(instant.toISOString()).replaceAll('.', '-').replace(' ', 'T');
}

export const RIDE_DIRECTION_LABELS: Record<AssemblyRideDirection, string> = {
  TO_SCHOOL: '학교로 가는 길',
  TO_HOME: '집으로 가는 길',
};

export const RIDE_DIRECTIONS = ['TO_SCHOOL', 'TO_HOME'] as const satisfies readonly AssemblyRideDirection[];

/** 고를 수 있는 방향만 담은 라디오 보기. */
export function directionOptions(directions: readonly AssemblyRideDirection[]): Record<string, string> {
  return Object.fromEntries(directions.map((direction) => [direction, RIDE_DIRECTION_LABELS[direction]]));
}

export const TRANSPORT_LABELS: Record<AssemblyTransport, string> = {
  TAXI: '택시',
  TRAIN: '기차',
  BUS: '고속·시외버스',
};
