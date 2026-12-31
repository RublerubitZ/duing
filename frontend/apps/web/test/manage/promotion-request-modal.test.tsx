import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import type { LatestPromotionRequest } from '@duing/types';

const mockImageUploaderCalls: Array<{
  value: string;
  purpose: string;
  aspectRatio?: string;
}> = [];

let mockUploadingChange: ((isUploading: boolean) => void) | undefined;
vi.mock('@/app/_components/ImageUploader', () => ({
  ImageUploader: (props: {
    value: string;
    onChange: (url: string) => void;
    purpose: string;
    aspectRatio?: string;
    onUploadingChange?: (isUploading: boolean) => void;
  }) => {
    mockUploadingChange = props.onUploadingChange;
    mockImageUploaderCalls.push({
      value: props.value,
      purpose: props.purpose,
      aspectRatio: props.aspectRatio,
    });
    return (
      <input
        data-testid="banner-uploader"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    );
  },
}));

// 이탈 가드(useUnsavedChangesGuard)가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const mockSubmit = vi.fn();
let mockSubmitPending = false;
vi.mock('@duing/hooks', () => ({
  useSubmitPromotionRequestMutation: () => ({
    mutate: mockSubmit,
    isPending: mockSubmitPending,
  }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { PromotionRequestModal } from '../../app/manage/clubs/[clubId]/_components/PromotionRequestModal';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { formModalClosers, settleHistory, unsavedConfirm } from '../shared/formModalClose';

describe('PromotionRequestModal 의 배너 이미지 입력', () => {
  beforeEach(() => {
    mockImageUploaderCalls.length = 0;
    mockSubmit.mockReset();
    mockSubmitPending = false;
  });

  it('배너 이미지 영역에 ImageUploader 가 purpose=PROMOTION_REQUEST_BANNER + aspectRatio=16/9 로 렌더된다', () => {
    render(
      <ToastProvider>
        <PromotionRequestModal clubId={1} clubName="두잉" latestRequest={null} onClose={vi.fn()} />
      </ToastProvider>,
    );
    expect(screen.getByTestId('banner-uploader')).toBeInTheDocument();
    const lastCall = mockImageUploaderCalls.at(-1);
    expect(lastCall?.purpose).toBe('PROMOTION_REQUEST_BANNER');
    expect(lastCall?.aspectRatio).toBe('16/9');
    expect(lastCall?.value).toBe('');
  });

  it('promo-banner-url id 의 URL input 이 더 이상 존재하지 않는다', () => {
    const { container } = render(
      <ToastProvider>
        <PromotionRequestModal clubId={1} clubName="두잉" latestRequest={null} onClose={vi.fn()} />
      </ToastProvider>,
    );
    expect(container.querySelector('#promo-banner-url')).toBeNull();
  });

  it('배너가 올라가는 동안에는 보낼 수 없고, 끝나면 다시 보낼 수 있다', () => {
    render(
      <ToastProvider>
        <PromotionRequestModal clubId={1} clubName="두잉" latestRequest={null} onClose={vi.fn()} />
      </ToastProvider>,
    );
    const submitButton = screen.getByRole('button', { name: '홍보 요청 제출' });
    act(() => mockUploadingChange?.(true));
    expect(submitButton).toBeDisabled();
    act(() => mockUploadingChange?.(false));
    expect(submitButton).toBeEnabled();
  });

  it('접수 완료 안내는 모달을 닫은 뒤에도 토스트로 남는다', async () => {
    // 안내는 onClose 직후에 뜬다 — 모달 안에 그렸다면 언마운트와 함께 사라진다.
    // ToastProvider 가 라우트 트리보다 위에 있어야 성립하는 동작을 실제 닫힘으로 고정한다.
    mockSubmit.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) => {
      options.onSuccess();
    });

    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <ToastProvider>
          {open && (
            <PromotionRequestModal
              clubId={1}
              clubName="두잉"
              latestRequest={null}
              onClose={() => setOpen(false)}
            />
          )}
        </ToastProvider>
      );
    }

    render(<Harness />);

    await userEvent.type(screen.getByPlaceholderText('홍보 배너에 표시될 제목'), '홍보 요청 제목');
    await userEvent.type(
      screen.getByPlaceholderText('동아리 소개 및 홍보 내용을 구체적으로 작성해주세요.'),
      '홍보 요청 설명입니다.',
    );
    await userEvent.click(screen.getByRole('button', { name: '홍보 요청 제출' }));

    // 모달이 사라진 뒤에도 안내가 남아 있어야 한다.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent(
      '홍보 요청이 접수되었습니다. 총동연 검토 후 처리됩니다.',
    );
  });

  // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
  it('요청 제출이 진행 중이면 보조기술에 "홍보 요청 보내는 중" 상태를 알린다', () => {
    mockSubmitPending = true;
    render(
      <ToastProvider>
        <PromotionRequestModal clubId={1} clubName="두잉" latestRequest={null} onClose={vi.fn()} />
      </ToastProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('홍보 요청 보내는 중');
  });
});

describe('PromotionRequestModal 의 최근 요청 카드', () => {
  beforeEach(() => {
    mockSubmit.mockReset();
    mockSubmitPending = false;
  });

  function latestRequest(overrides: Partial<LatestPromotionRequest> = {}): LatestPromotionRequest {
    return {
      requestId: 3,
      status: 'ACCEPTED',
      title: '가을 정기 공연 홍보',
      actionNote: '다음 주 월요일부터 게시합니다.',
      // 둘 다 KST 자정 직후 — UTC 날짜를 그대로 쓰면 하루씩 어긋난다.
      createdAt: '2026-10-01T15:10:00Z',
      handledAt: '2026-10-03T15:20:00Z',
      ...overrides,
    };
  }

  function renderModal(latest: LatestPromotionRequest | null) {
    return render(
      <ToastProvider>
        <PromotionRequestModal clubId={1} clubName="두잉" latestRequest={latest} onClose={vi.fn()} />
      </ToastProvider>,
    );
  }

  it('최근 요청의 상태·제목·제출일·처리일·처리 메모를 보여 준다', () => {
    renderModal(latestRequest());

    const card = screen.getByRole('region', { name: '최근 홍보 요청' });
    expect(within(card).getByText('수락됨')).toBeInTheDocument();
    expect(within(card).getByText('가을 정기 공연 홍보')).toBeInTheDocument();
    expect(within(card).getByText('제출일').nextElementSibling).toHaveTextContent('2026.10.02');
    expect(within(card).getByText('처리일').nextElementSibling).toHaveTextContent('2026.10.04');
    expect(within(card).getByText('처리 메모').nextElementSibling).toHaveTextContent('다음 주 월요일부터 게시합니다.');
  });

  it('처리 메모가 없으면(null) 메모 줄을 그리지 않는다', () => {
    renderModal(latestRequest({ status: 'REJECTED', actionNote: null }));

    const card = screen.getByRole('region', { name: '최근 홍보 요청' });
    expect(within(card).getByText('거절됨')).toBeInTheDocument();
    expect(within(card).queryByText('처리 메모')).not.toBeInTheDocument();
  });

  it('검토 대기 중이면 처리일 줄 없이 제출일만 보여 준다', () => {
    renderModal(latestRequest({ status: 'PENDING', actionNote: null, handledAt: null }));

    const card = screen.getByRole('region', { name: '최근 홍보 요청' });
    expect(within(card).getByText('검토 대기 중')).toBeInTheDocument();
    expect(within(card).getByText('제출일')).toBeInTheDocument();
    expect(within(card).queryByText('처리일')).not.toBeInTheDocument();
  });

  // 폼이 길어 390 폭에서도 뷰포트를 넘고(최근 요청 카드로 더 길어진다) 위쪽이 화면 밖으로 잘렸다 — 창 안에서 스크롤한다.
  it('창 높이를 뷰포트 85% 로 제한하고 넘치면 안에서 스크롤한다', () => {
    renderModal(latestRequest());

    expect(screen.getByRole('dialog')).toHaveClass('max-h-[85vh]', 'overflow-y-auto');
  });

  it('요청한 적이 없으면 카드를 그리지 않는다', () => {
    renderModal(null);

    expect(screen.queryByRole('region', { name: '최근 홍보 요청' })).not.toBeInTheDocument();
  });
});

describe('PromotionRequestModal 닫기 — 쓰던 글 보호', () => {
  const onClose = vi.fn();
  const closers = formModalClosers('닫기', () => document.body);
  // 확인 창이 떠 있는 동안 아래 창은 aria-hidden 이라 hidden 까지 찾는다.
  const titleInput = () => screen.getByRole('textbox', { name: /제목/, hidden: true });

  function Host() {
    const [open, setOpen] = useState(true);
    return (
      <ToastProvider>
        {open && (
          <PromotionRequestModal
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

  it.each(closers)('%s — 쓴 글이 없으면 바로 닫는다', async (_name, close) => {
    render(<Host />);
    await close(userEvent.setup());
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers)('%s — 쓴 글이 있으면 묻고, 계속 쓰기면 글이 남고 닫기면 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(titleInput(), '가을 공연');

    await close(user);
    expect(unsavedConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(titleInput()).toHaveValue('가을 공연');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('설명·배너·링크를 바꾸거나 배너를 올리는 중이어도 묻고, 원래대로 지우면 묻지 않는다', async () => {
    const user = userEvent.setup();
    render(<Host />);
    const expectAsked = async () => {
      await user.click(screen.getByRole('button', { name: '취소' }));
      expect(unsavedConfirm()).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
      await settleHistory();
    };

    for (const input of [
      screen.getByRole('textbox', { name: /설명/ }),
      screen.getByTestId('banner-uploader'),
      screen.getByRole('textbox', { name: /희망 링크 URL/ }),
    ]) {
      await user.type(input, '값');
      await expectAsked();
      await user.clear(input);
    }
    act(() => mockUploadingChange?.(true));
    await expectAsked();
    act(() => mockUploadingChange?.(false));

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closers.filter(([name]) => !name.includes('버튼')))('%s — 보내는 중에는 닫지도 묻지도 않는다', async (_name, close) => {
    const user = userEvent.setup();
    const { rerender } = render(<Host />);
    await user.type(titleInput(), '가을 공연');
    mockSubmitPending = true;
    rerender(<Host />);

    await close(user);
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(titleInput()).toHaveValue('가을 공연');
  });

  it('접수에 성공하면 묻지 않고 닫는다', async () => {
    mockSubmit.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) => options.onSuccess());
    const user = userEvent.setup();
    render(<Host />);
    await user.type(titleInput(), '가을 공연');
    await user.type(screen.getByRole('textbox', { name: /설명/ }), '공연 소개');
    await user.click(screen.getByRole('button', { name: '홍보 요청 제출' }));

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
