import type { PublicEventListParams } from '@duing/types';

export const publicEventKeys = {
  all: ['public-events'] as const,
  list: (params: PublicEventListParams) => [...publicEventKeys.all, 'list', params] as const,
  detail: (eventId: number) => [...publicEventKeys.all, 'detail', eventId] as const,
};
