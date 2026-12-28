import type { TaxiPotSort } from '@duing/types';

export const assemblyQueryKeys = {
  all: ['assembly'] as const,
  public: () => [...assemblyQueryKeys.all, 'public'] as const,
  verification: () => [...assemblyQueryKeys.all, 'verification'] as const,
  taxiPots: (sort: TaxiPotSort) => [...assemblyQueryKeys.all, 'taxi-pots', sort] as const,
  myTaxiPot: () => [...assemblyQueryKeys.all, 'my-taxi-pot'] as const,
  sponsoredTaxiPot: () => [...assemblyQueryKeys.all, 'sponsored-taxi-pot'] as const,
};
