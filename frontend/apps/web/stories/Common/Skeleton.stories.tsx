import { LoadingGate } from '@/components/loading/LoadingGate';
import { ListRowsSkeleton, Skeleton, TextLinesSkeleton } from '@/components/loading/Skeleton';

import preview from '../../.storybook/preview';

const meta = preview.meta({ component: Skeleton, args: { className: 'h-10 w-40' } });

export const Default = meta.story({});
export const ListRows = meta.story({ render: () => <ListRowsSkeleton rows={4} /> });
export const TextLines = meta.story({ render: () => <TextLinesSkeleton /> });
export const Gate = meta.story({ render: () => <LoadingGate immediate /> });
