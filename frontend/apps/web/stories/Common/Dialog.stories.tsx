import { expect, fn, screen } from 'storybook/test';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';

import preview from '../../.storybook/preview';
import { mobile } from '../viewports';

const meta = preview.meta({
  component: ConfirmDialog,
  args: {
    open: true,
    title: '가입 요청을 승인할까요?',
    description: '승인하면 바로 동아리원이 됩니다.',
    confirmLabel: '승인',
    confirmVariant: 'primary',
    onConfirm: fn(),
    onCancel: fn(),
  },
});

export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: '승인' }));
    await expect(args.onConfirm).toHaveBeenCalledOnce();
  },
});
export const Danger = meta.story({
  args: {
    title: '모집을 삭제할까요?',
    description: '삭제한 모집은 되돌릴 수 없습니다.',
    confirmLabel: '삭제',
    confirmVariant: 'danger',
  },
});
export const Loading = meta.story({ args: { isPending: true } });
export const Disabled = meta.story({ args: { confirmDisabled: true } });
export const ErrorState = meta.story({
  name: 'Error',
  args: { errorMessage: '승인하지 못했습니다. 잠시 후 다시 시도해 주세요.' },
});
export const Mobile = meta.story({ globals: mobile });
