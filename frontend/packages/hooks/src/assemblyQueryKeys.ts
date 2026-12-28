import type { TaxiPotSort } from '@duing/types';

export const assemblyQueryKeys = {
  all: ['assembly'] as const,
  public: () => [...assemblyQueryKeys.all, 'public'] as const,
  verifications: () => [...assemblyQueryKeys.all, 'verification'] as const,
  taxiPots: (sort: TaxiPotSort) => [...assemblyQueryKeys.all, 'taxi-pots', sort] as const,
  myTaxiPots: () => [...assemblyQueryKeys.all, 'my-taxi-pot'] as const,
  sponsoredTaxiPots: () => [...assemblyQueryKeys.all, 'sponsored-taxi-pot'] as const,
  sponsorIntent: () => [...assemblyQueryKeys.all, 'sponsor-intent'] as const,
};
