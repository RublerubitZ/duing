import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BatchBulkCreateDialog } from '@/app/admin/facility-bookings/submission/_components/BatchBulkCreateDialog';

import { describeUnsavedClose, discardConfirm } from '../../shared/describeUnsavedClose';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const groups = [
  { clubId: 1, clubName: '밴드부', bookingIds: [1, 3] },
  { clubId: 2, clubName: '축구부', bookingIds: [2] },
];
const setNow = (instant: string) => vi.setSystemTime(new Date(instant));

describe('제출 목록 메모', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setNow('2026-08-07T23:50:00+09:00');
  });
  afterEach(() => vi.useRealTimers());

  describeUnsavedClose({
    renderWindow: ({ isPending, onClose, onDone }) => (
      <BatchBulkCreateDialog groups={groups} isPending={isPending} onClose={onClose} onConfirm={onDone} />
    ),
    inputName: '축구부 메모',
    closeButtonName: '취소',
    seed: '8월 1주차 · 축구부',
    submit: (user) => user.click(screen.getByRole('button', { name: '목록 만들기' })),
  });

  it('창을 연 채 주차가 넘어가도 미리 채운 메모는 적은 것이 아니다', async () => {
    const onClose = vi.fn();
    render(<BatchBulkCreateDialog groups={groups} isPending={false} onClose={onClose} onConfirm={vi.fn()} />);
    setNow('2026-08-08T00:10:00+09:00');
    const memo = screen.getByLabelText('밴드부 메모');
    fireEvent.change(memo, { target: { value: '' } });
    fireEvent.change(memo, { target: { value: '8월 1주차 · 밴드부' } });

    await userEvent.setup().keyboard('{Escape}');
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
