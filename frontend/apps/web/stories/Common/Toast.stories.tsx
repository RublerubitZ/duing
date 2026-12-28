import { expect, screen, waitFor } from 'storybook/test';

import { useToast } from '@/app/_components/toast/ToastProvider';

import preview from '../../.storybook/preview';

type Props = { message: string; variant?: 'info' | 'error'; actionLabel?: string };

function ToastTrigger({ message, variant, actionLabel }: Props) {
  const { addToast } = useToast();
  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={() =>
        addToast(message, {
          variant,
          durationMs: 0,
          action: actionLabel ? { label: actionLabel, onClick: () => undefined } : undefined,
        })
      }
    >
      알림 띄우기
    </button>
  );
}

const meta = preview.meta({
  component: ToastTrigger,
  args: { message: '저장했습니다.' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '알림 띄우기' }));
    // 등장 애니메이션이 끝나야 보인다.
    await waitFor(() => expect(screen.getByText(args.message)).toBeVisible());
  },
});

export const Default = meta.story({});
export const ErrorState = meta.story({
  name: 'Error',
  args: { message: '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', variant: 'error' },
});
export const WithAction = meta.story({ args: { message: '찜 목록에 담았어요.', actionLabel: '보기' } });
