import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 이탈 가드(useUnsavedChangesGuard)가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const mockSubmitReportMutate = vi.fn();
let mockSubmitReportPending = false;
vi.mock('@duing/hooks', () => ({
  useSubmitReportMutation: () => ({
    mutate: mockSubmitReportMutate,
    isPending: mockSubmitReportPending,
    isError: false,
  }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: vi.fn() }),
}));

import { ReportModal } from '@/components/report/ReportModal';
import { formModalClosers, settleHistory, unsavedConfirm } from '../shared/formModalClose';

describe('ReportModal', () => {
  // zodResolver 가 스키마에 단 한국어 문구를 필드 오류로 넘기는지 본다 — 문구가 무시되면 영어 기본 문구가 뜬다.
  it('신고 사유를 고르지 않고 접수하면 "신고 사유를 선택해주세요." 를 띄우고 접수하지 않는다', async () => {
    const user = userEvent.setup();
    render(<ReportModal targetType="CLUB" targetId={1} targetLabel="두잉" onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '신고 접수' }));

    expect(await screen.findByText('신고 사유를 선택해주세요.')).toBeInTheDocument();
    expect(mockSubmitReportMutate).not.toHaveBeenCalled();
  });
});

describe('ReportModal 닫기 — 쓰던 글 보호', () => {
  const onClose = vi.fn();
  const reportDialog = () => screen.getByRole('dialog', { name: '신고 제출' });
  const closers = formModalClosers('닫기', reportDialog);
  // 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
  const detailInput = () => screen.getByRole('textbox', { name: /상세 내용/, hidden: true });

  function Host() {
    const [open, setOpen] = useState(true);
    if (!open) return null;
    return (
      <ReportModal
        targetType="CLUB"
        targetId={1}
        targetLabel="두잉"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      />
    );
  }

  beforeEach(() => {
    onClose.mockReset();
    mockSubmitReportMutate.mockReset();
    mockSubmitReportPending = false;
    window.history.replaceState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    await settleHistory();
  });

  it.each(closers)('%s — 쓴 글이 없으면(썼다 지워도) 바로 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(detailInput(), '내용');
    await user.clear(detailInput());
    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers)('%s — 쓴 글이 있으면 묻고, 계속 쓰기면 글이 남고 닫기면 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(detailInput(), '허위 모집');

    await close(user);
    expect(unsavedConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(detailInput()).toHaveValue('허위 모집');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('신고 사유만 골라도 묻는다', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('radio', { name: '사칭' }));
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(unsavedConfirm()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(closers)('%s — 보내는 중에는 닫지도 묻지도 않는다', async (_name, close) => {
    const user = userEvent.setup();
    const { rerender } = render(<Host />);
    await user.type(detailInput(), '허위 모집');
    mockSubmitReportPending = true;
    rerender(<Host />);

    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(detailInput()).toHaveValue('허위 모집');
  });

  it('접수에 성공하면 묻지 않고 닫는다', async () => {
    mockSubmitReportMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('radio', { name: '사칭' }));
    await user.type(detailInput(), '허위 모집');
    await user.click(screen.getByRole('button', { name: '신고 접수' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(unsavedConfirm()).not.toBeInTheDocument();
  });
});
