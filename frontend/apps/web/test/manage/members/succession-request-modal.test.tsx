import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LatestLeaderSuccessionRequest } from '@duing/types';

// 이탈 가드(useUnsavedChangesGuard)가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const mockSubmit = vi.fn();
let mockSubmitPending = true;
vi.mock('@duing/hooks', () => ({
  useSubmitSuccessionRequestMutation: () => ({ mutate: mockSubmit, isPending: mockSubmitPending }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { SuccessionRequestModal } from '@/app/manage/clubs/[clubId]/members/_components/SuccessionRequestModal';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { formModalClosers, settleHistory, unsavedConfirm } from '../../shared/formModalClose';

describe('SuccessionRequestModal', () => {
  // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
  it('요청 제출이 진행 중이면 보조기술에 "승계 요청 보내는 중" 상태를 알린다', () => {
    render(
      <ToastProvider>
        <SuccessionRequestModal clubId={1} clubName="두잉" latestRequest={null} onClose={vi.fn()} />
      </ToastProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('승계 요청 보내는 중');
  });
});

describe('SuccessionRequestModal 의 내 최근 요청 카드', () => {
  function latestRequest(overrides: Partial<LatestLeaderSuccessionRequest> = {}): LatestLeaderSuccessionRequest {
    return {
      requestId: 5,
      status: 'REJECTED',
      reason: '회장이 두 달째 연락이 닿지 않습니다.',
      actionNote: '현 회장과 연락이 닿았습니다. 다시 확인해 주세요.',
      // 둘 다 KST 자정 직후 — UTC 날짜를 그대로 쓰면 하루씩 어긋난다.
      createdAt: '2026-10-01T15:10:00Z',
      handledAt: '2026-10-03T15:20:00Z',
      ...overrides,
    };
  }

  function renderModal(latest: LatestLeaderSuccessionRequest | null) {
    return render(
      <ToastProvider>
        <SuccessionRequestModal clubId={1} clubName="두잉" latestRequest={latest} onClose={vi.fn()} />
      </ToastProvider>,
    );
  }

  it('내 최근 요청의 상태·제출일·처리일·요청 사유·처리 메모를 보여 준다', () => {
    renderModal(latestRequest());

    const card = screen.getByRole('region', { name: '내 최근 승계 요청' });
    expect(within(card).getByText('거절됨')).toBeInTheDocument();
    expect(within(card).getByText('제출일').nextElementSibling).toHaveTextContent('2026.10.02');
    expect(within(card).getByText('처리일').nextElementSibling).toHaveTextContent('2026.10.04');
    expect(within(card).getByText('요청 사유').nextElementSibling).toHaveTextContent('회장이 두 달째 연락이 닿지 않습니다.');
    expect(within(card).getByText('처리 메모').nextElementSibling).toHaveTextContent(
      '현 회장과 연락이 닿았습니다. 다시 확인해 주세요.',
    );
  });

  it('처리 메모가 없으면(null) 메모 줄을 그리지 않는다', () => {
    renderModal(latestRequest({ status: 'APPROVED', actionNote: null }));

    const card = screen.getByRole('region', { name: '내 최근 승계 요청' });
    expect(within(card).getByText('승인됨')).toBeInTheDocument();
    expect(within(card).queryByText('처리 메모')).not.toBeInTheDocument();
  });

  it('검토 대기 중이면 처리일 줄 없이 제출일과 사유만 보여 준다', () => {
    renderModal(latestRequest({ status: 'PENDING', actionNote: null, handledAt: null }));

    const card = screen.getByRole('region', { name: '내 최근 승계 요청' });
    expect(within(card).getByText('검토 대기 중')).toBeInTheDocument();
    expect(within(card).getByText('요청 사유')).toBeInTheDocument();
    expect(within(card).queryByText('처리일')).not.toBeInTheDocument();
  });

  // 사유·메모가 각각 최대 1000자라 카드만으로 뷰포트를 넘길 수 있다 — 제출·닫기 버튼에 닿도록 창 안에서 스크롤한다.
  it('창 높이를 뷰포트 85% 로 제한하고 넘치면 안에서 스크롤한다', () => {
    renderModal(latestRequest());

    expect(screen.getByRole('dialog')).toHaveClass('max-h-[85vh]', 'overflow-y-auto');
  });

  it('요청한 적이 없으면 카드를 그리지 않는다', () => {
    renderModal(null);

    expect(screen.queryByRole('region', { name: '내 최근 승계 요청' })).not.toBeInTheDocument();
  });
});

describe('SuccessionRequestModal 닫기 — 쓰던 글 보호', () => {
  const onClose = vi.fn();
  const closers = formModalClosers('닫기', () => document.body);
  // 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
  const reasonInput = () => screen.getByRole('textbox', { name: /요청 사유/, hidden: true });

  function Host() {
    const [open, setOpen] = useState(true);
    return (
      <ToastProvider>
        {open && (
          <SuccessionRequestModal
            clubId={1}
            clubName="두잉"
            latestRequest={null}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
          />
        )}
      </ToastProvider>
    );
  }

  beforeEach(() => {
    onClose.mockReset();
    mockSubmit.mockReset();
    mockSubmitPending = false;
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
    await user.type(reasonInput(), '사유');
    await user.clear(reasonInput());
    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers)('%s — 쓴 글이 있으면 묻고, 계속 쓰기면 글이 남고 닫기면 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(reasonInput(), '연락 두절');

    await close(user);
    expect(unsavedConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(reasonInput()).toHaveValue('연락 두절');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers.filter(([name]) => !name.includes('버튼')))('%s — 보내는 중에는 닫지도 묻지도 않는다', async (_name, close) => {
    const user = userEvent.setup();
    const { rerender } = render(<Host />);
    await user.type(reasonInput(), '연락 두절');
    mockSubmitPending = true;
    rerender(<Host />);

    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(reasonInput()).toHaveValue('연락 두절');
  });

  it('접수에 성공하면 묻지 않고 닫는다', async () => {
    mockSubmit.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) => options.onSuccess());
    const user = userEvent.setup();
    render(<Host />);
    await user.type(reasonInput(), '연락 두절');
    await user.click(screen.getByRole('button', { name: '승계 요청' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(unsavedConfirm()).not.toBeInTheDocument();
  });

  // 공용 Dialog 와 useFormModalClose 가 저마다 뒤로가기를 받으면 엔트리가 두 개 쌓인다.
  it('창을 열면 히스토리 엔트리를 하나만 쌓는다', () => {
    const lengthBefore = window.history.length;
    render(<Host />);
    expect(window.history.length - lengthBefore).toBe(1);
  });
});
