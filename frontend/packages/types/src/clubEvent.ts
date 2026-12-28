/** 일반 부원에게는 총동연이 내린 행사도 PRIVATE 로 온다. */
export type ClubEventPublicStatus = 'PRIVATE' | 'PUBLIC' | 'HIDDEN';

export type ClubEventCard = {
  id: number;
  title: string;
  startAt: string;
  endAt: string;
  location: string | null;
  /** 동아리 일정 목록에만 온다 — 내 동아리 묶음·총동연 집계(AdminClubEventCard)에는 없다. */
  publicStatus?: ClubEventPublicStatus;
};

/**
 * 총동연 캘린더용 전 동아리 행사 카드. 학생용 {@link ClubEventCard} 에 출처 동아리를 더한 형태다
 * (전 동아리 집계라 어느 동아리 일정인지 표시해야 한다). 상세(설명·작성자)는 노출되지 않는다.
 */
export type AdminClubEventCard = ClubEventCard & {
  clubId: number;
  clubName: string;
};

export type ClubEventCreator = { id: number; name: string };

/** 운영진에게만 오는 공개 설정과 총동연 조치 사유. 조치한 사람은 오지 않는다. */
export type ClubEventManagement = {
  isPublic: boolean;
  hiddenAt: string | null;
  hiddenReason: string | null;
  lastEditedAt: string | null;
  lastEditReason: string | null;
};

export type ClubEventDetail = {
  id: number;
  clubId: number;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string;
  location: string | null;
  createdBy: ClubEventCreator;
  createdAt: string;
  updatedAt: string;
  publicStatus: ClubEventPublicStatus;
  posterImageUrl: string | null;
  linkUrl: string | null;
  management: ClubEventManagement | null;
};

export type CreateClubEventPayload = {
  title: string;
  description?: string;
  startAt: string;
  endAt: string;
  location?: string;
  isPublic?: boolean;
  posterImageUrl?: string;
  linkUrl?: string;
};

export type UpdateClubEventPayload = Partial<CreateClubEventPayload>;

export type ClubEventListParams = {
  from?: string;
  to?: string;
};
