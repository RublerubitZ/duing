export type EventKind = 'system' | 'deadline' | 'event';
export type EventSource = 'global' | 'recruitment' | 'clubEvent';
/** muted 는 색이 아니라 상태다 — 지난 일정을 회색으로 눕혀 진행 중인 일정과 한눈에 갈라 준다. */
export type AccentKey = 'ink' | 'coral' | 'warm' | 'berry' | 'sage' | 'sky' | 'muted';

export type AccentStyle = {
  dot: string;
  bg: string;
  fg: string;
};

export type CalEvent = {
  id: string;
  date: string;
  kind: EventKind;
  sourceType: EventSource;
  sourceId: number;
  sourceClubId?: number;
  title: string;
  time: string;
  /** 이틀 이상 이어지는 일정에만 있는 전체 기간 표기 — 날마다 펼친 사본은 date 가 그날이라 원래 기간을 여기서만 알 수 있다. */
  period?: string;
  place: string;
  club: string | null;
  accent: AccentKey;
  span?: number;
  description?: string;
  /**
   * 출처가 이미 끝나 더 이상 행동할 수 없는 일정(마감된 모집 등). 일정 자체는 달력에 남기되
   * 상세 모달이 지원 같은 행동 동선 대신 맥락 화면으로 보내도록 하는 근거다.
   */
  sourceClosed?: boolean;
  /** 공개 행사 조회로 받은 일정 — 부원 전용 상세가 아니라 공개 상세(/events/{id})로 보낸다. */
  opensPublicPage?: boolean;
};
