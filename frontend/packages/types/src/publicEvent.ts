/** 로그인 없이 보는 동아리 공개 행사. 작성자 정보는 서버가 주지 않는다. 장소·포스터는 공개 규칙이라 항상 있다. */
export type PublicClubEventCard = {
  id: number;
  clubId: number;
  clubName: string;
  clubLogoUrl: string | null;
  clubLogoThumbnailUrl: string | null;
  title: string;
  startAt: string;
  endAt: string;
  location: string;
  posterImageUrl: string;
};

export type PublicClubEventDetail = PublicClubEventCard & {
  description: string;
  linkUrl: string | null;
};

/** 둘 다 'YYYY-MM-DD'. 창과 겹치는 행사를 준다(최대 400일). 빼면 오늘 -180일 ~ +180일. */
export type PublicEventListParams = {
  from?: string;
  to?: string;
};

export type AdminPublicEventStatus = 'PUBLIC' | 'ENDED' | 'HIDDEN' | 'CLUB_INACTIVE';

export type AdminPublicEvent = {
  id: number;
  clubId: number;
  clubName: string;
  /** false 면 운영 중단된 동아리라 운영진에게 알림이 가지 않는다. */
  clubActive: boolean;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  location: string;
  posterImageUrl: string;
  linkUrl: string | null;
  status: AdminPublicEventStatus;
  hiddenAt: string | null;
  hiddenReason: string | null;
};

export type AdminPublicEventSearchParams = {
  status?: AdminPublicEventStatus;
  clubName?: string;
  page: number;
  size: number;
};

/** 빠진 필드는 그대로 두고, 빈 문자열은 비운다. */
export type EditPublicEventPayload = {
  title?: string;
  description?: string;
  startAt?: string;
  endAt?: string;
  location?: string;
  posterImageUrl?: string;
  linkUrl?: string;
  reason: string;
};

export type ChangePublicEventHiddenPayload = { hidden: true; reason: string } | { hidden: false };
