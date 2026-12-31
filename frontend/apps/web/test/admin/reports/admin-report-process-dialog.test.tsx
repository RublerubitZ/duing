import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { AdminReportDetail } from '@duing/types';

import { AdminReportProcessDialog } from '@/app/admin/reports/_components/AdminReportProcessDialog';

import { describeUnsavedClose, discardConfirm } from '../../shared/describeUnsavedClose';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const report: AdminReportDetail = {
  id: 2,
  targetType: 'CLUB',
  targetId: 12,
  targetLabel: '코드브루',
  reasonCode: 'FRAUD',
  status: 'PENDING',
  createdAt: '2026-06-06T00:30:00Z',
  reporter: { id: 31, name: '오지훈' },
  detail: '전수조사 부탁드립니다.',
  actionNote: null,
  handledBy: null,
  handledAt: null,
};

describe('신고 처리 메모', () => {
  describeUnsavedClose({
    renderWindow: ({ isPending, onClose, onDone }) => (
      <AdminReportProcessDialog
        report={report}
        isPending={isPending}
        errorMessage={null}
        onConfirm={onDone}
        onCancel={onClose}
      />
    ),
    inputName: /처리 메모/,
    closeButtonName: '취소',
    submit: (user) => user.click(screen.getByRole('button', { name: '해결로 처리' })),
  });

  it('처리 결과만 바꾼 것은 쓴 글이 아니라 묻지 않고 닫힌다', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(
      <AdminReportProcessDialog
        report={report}
        isPending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );
    await user.click(screen.getByRole('radio', { name: '기각' }));
    await user.keyboard('{Escape}');
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
