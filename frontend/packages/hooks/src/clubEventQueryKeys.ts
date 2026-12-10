import type { ClubEventListParams } from '@duing/types';

export const clubEventKeys = {
  all: ['club', 'events'] as const,
  byClub: (clubId: number) => [...clubEventKeys.all, clubId] as const,
  list: (clubId: number, params: ClubEventListParams) =>
    [...clubEventKeys.byClub(clubId), 'list', params] as const,
  detail: (clubId: number, eventId: number) =>
    [...clubEventKeys.byClub(clubId), 'detail', eventId] as const,
  // 내 동아리 묶음 조회 — byClub(clubId) 는 숫자 세그먼트라 'mine' 과 접두사가 겹치지 않는다.
  mineAll: () => [...clubEventKeys.all, 'mine'] as const,
  mine: (params: ClubEventListParams) => [...clubEventKeys.mineAll(), params] as const,
};
