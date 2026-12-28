import { LoadingGate } from '@/components/loading/LoadingGate';
import { ListRowsSkeleton, Skeleton, TextLinesSkeleton } from '@/components/loading/Skeleton';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

const meta = preview.meta({ component: Skeleton, args: { className: 'h-10 w-40' } });

export const Default = meta.story({});
export const ListRows = meta.story({ parameters: noControls, render: () => <ListRowsSkeleton rows={4} /> });
export const TextLines = meta.story({ parameters: noControls, render: () => <TextLinesSkeleton /> });
export const Gate = meta.story({ parameters: noControls, render: () => <LoadingGate immediate /> });
