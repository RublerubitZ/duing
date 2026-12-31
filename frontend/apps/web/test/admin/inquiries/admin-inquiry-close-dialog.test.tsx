import { screen } from '@testing-library/react';
import { describe, vi } from 'vitest';

import { AdminInquiryCloseDialog } from '@/app/admin/inquiries/_components/AdminInquiryCloseDialog';

import { describeUnsavedClose } from '../../shared/describeUnsavedClose';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe('문의 종료 사유', () => {
  describeUnsavedClose({
    renderWindow: ({ isPending, onClose, onDone }) => (
      <AdminInquiryCloseDialog isPending={isPending} errorMessage={null} onConfirm={onDone} onCancel={onClose} />
    ),
    inputName: /종료 사유/,
    closeButtonName: '취소',
    submit: (user) => user.click(screen.getByRole('button', { name: '종료' })),
  });
});
