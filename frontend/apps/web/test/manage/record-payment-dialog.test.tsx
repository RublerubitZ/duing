import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockRecordMutate = vi.fn();
let mockRecordError: unknown = null;
let mockRecordPending = false;
vi.mock('@duing/hooks', () => ({
  useRecordPaymentMutation: (clubId: number, billId: number) => {
    void clubId;
    void billId;
    return { mutate: mockRecordMutate, isPending: mockRecordPending, error: mockRecordError };
  },
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

// RecordPaymentDialog 의 `error instanceof ApiError` 분기에 쓰는 클래스(import 해소 + 배너 검증용).
const { MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    status: number;
    constructor(status: number, message = 'api error') {
      super(message);
      this.status = status;
      this.name = 'ApiError';
    }
  }
  return { MockApiError };
});
vi.mock('@duing/api', () => ({ ApiError: MockApiError }));

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { RecordPaymentDialog } from '@/app/manage/clubs/[clubId]/fees/_components/RecordPaymentDialog';

const buildBill = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 100,
  clubId: 1,
  userId: 42,
  feePolicyId: 7,
  amount: 10000,
  billingPeriod: '2026-07',
  billingStartDate: '2026-07-01',
  billingEndDate: '2026-07-31',
  dueDate: '2026-07-31',
  status: 'PARTIAL_PAID' as const,
  displayStatus: 'PARTIAL_PAID' as const,
  paidAmount: 4000,
  remainingAmount: 6000,
  ...over,
});

describe('RecordPaymentDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecordError = null;
    mockRecordPending = false;
  });

  it('기본 납부 금액은 남은 미납액으로 채워지고 설명에 회원 이름이 보인다', () => {
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);
    const amountInput = screen.getByLabelText(/납부 금액/);
    expect(amountInput).toHaveValue(6000);
    expect(screen.getByText(/남은 미납액 6,000원/)).toBeInTheDocument();
    // 설명에 `부원 #id` 대신 전달받은 이름이 노출된다.
    expect(screen.getByText(/김민지 · 2026-07 청구에 납부 내역을 기록합니다\./)).toBeInTheDocument();
  });

  it('납부 수단을 선택하고 제출하면 폼 페이로드로 기록 뮤테이션을 호출한다', async () => {
    const user = userEvent.setup();
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    await user.selectOptions(screen.getByLabelText(/납부 수단/), 'TRANSFER');
    await user.click(screen.getByRole('button', { name: '기록' }));

    await waitFor(() => expect(mockRecordMutate).toHaveBeenCalled());
    const [payload] = mockRecordMutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload.amount).toBe(6000);
    expect(payload.method).toBe('TRANSFER');
    expect(payload.paidAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('성공 시 토스트를 띄우고 닫는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    mockRecordMutate.mockImplementation(
      (_payload: unknown, options: { onSuccess: () => void }) => options.onSuccess(),
    );
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: '기록' }));

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('납부를 기록했습니다.'));
    expect(onClose).toHaveBeenCalled();
  });

  it('버튼을 거치지 않은 제출이 두 번 들어와도 요청은 한 번이다', async () => {
    mockRecordMutate.mockImplementation(() => {}); // 앞 테스트의 onSuccess 구현을 지운다(clearAllMocks 는 구현을 남김)
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    const form = screen.getByRole('button', { name: '기록' }).closest('form')!;
    // 같은 태스크의 두 번째 제출 — 버튼을 거치지 않아 disabled 로는 못 막는다
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mockRecordMutate).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0)); // 두 handleSubmit 의 비동기 검증이 모두 끝나게
    expect(mockRecordMutate).toHaveBeenCalledTimes(1);
  });

  it('요청이 끝나면(onSettled) 다시 제출할 수 있다', async () => {
    mockRecordMutate.mockImplementation(() => {}); // 앞 테스트의 onSuccess 구현을 지운다(clearAllMocks 는 구현을 남김)
    const user = userEvent.setup();
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    await user.click(screen.getByRole('button', { name: '기록' }));
    await waitFor(() => expect(mockRecordMutate).toHaveBeenCalledTimes(1));
    const [, callOptions] = mockRecordMutate.mock.calls[0] as [unknown, { onSettled?: () => void }];
    act(() => callOptions.onSettled?.());
    await user.click(screen.getByRole('button', { name: '기록' }));
    await waitFor(() => expect(mockRecordMutate).toHaveBeenCalledTimes(2));
  });

  it('검증에 실패한 뒤 고쳐서 제출하면 요청이 한 번 나간다', async () => {
    mockRecordMutate.mockImplementation(() => {});
    const user = userEvent.setup();
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    const amountInput = screen.getByLabelText(/납부 금액/);
    await user.clear(amountInput);
    await user.type(amountInput, '0');
    await user.click(screen.getByRole('button', { name: '기록' }));
    expect(await screen.findByText('납부 금액은 1원 이상이어야 합니다.')).toBeInTheDocument();

    // 검증 실패는 onSubmit 에 닿지 않아 가드를 세우지 않는다 — 고친 뒤 제출은 그대로 나간다.
    await user.clear(amountInput);
    await user.type(amountInput, '6000');
    await user.click(screen.getByRole('button', { name: '기록' }));
    await waitFor(() => expect(mockRecordMutate).toHaveBeenCalledTimes(1));
  });

  it('ApiError(400) 메시지를 에러 배너로 노출한다', () => {
    mockRecordError = new MockApiError(400, '납부 금액이 남은 미납액을 초과합니다.');
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);
    expect(screen.getByText('납부 금액이 남은 미납액을 초과합니다.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('납부 금액이 남은 미납액을 초과합니다.');
  });

  it('금액이 0/음수면 검증에서 막히고 뮤테이션을 호출하지 않는다', async () => {
    const user = userEvent.setup();
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    const amountInput = screen.getByLabelText(/납부 금액/);
    await user.clear(amountInput);
    await user.type(amountInput, '0');
    await user.click(screen.getByRole('button', { name: '기록' }));

    expect(await screen.findByText('납부 금액은 1원 이상이어야 합니다.')).toBeInTheDocument();
    expect(amountInput).toHaveAccessibleDescription('납부 금액은 1원 이상이어야 합니다.');
    expect(mockRecordMutate).not.toHaveBeenCalled();

    await user.clear(amountInput);
    await user.type(amountInput, '-100');
    await user.click(screen.getByRole('button', { name: '기록' }));

    expect(mockRecordMutate).not.toHaveBeenCalled();
  });

  // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
  // 리전은 상시 마운트해 두고 텍스트만 바꾼다 — 유휴 시에는 비어 있어야 낭독되지 않는다.
  it('유휴 상태에서는 전송 중 통지 리전이 비어 있다', () => {
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="홍길동" onClose={() => {}} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('기록 요청이 진행 중이면 보조기술에 "납부 기록 중" 상태를 알린다', () => {
    mockRecordPending = true;
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="홍길동" onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('납부 기록 중');
  });
});

// 기본 날짜(오늘)는 기기 시간대가 아니라 한국 시간이다 — 백엔드 판정(seoulClock)과 같은 기준(TIMEZONE.md).
describe('RecordPaymentDialog — 기본 납부일은 한국 오늘', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    vi.useRealTimers();
    // undefined 를 대입하면 문자열 "undefined" 가 들어가 UTC 로 동작한다 — 원래 없었으면 지운다.
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('뉴욕 기기(아직 10/31)에서 한국 11/01 00:10 이면 납부일 기본값은 2026-11-01', () => {
    process.env.TZ = 'America/New_York';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:10:00+09:00'));
    render(<RecordPaymentDialog clubId={1} bill={buildBill()} memberName="김민지" onClose={() => {}} />);

    expect(screen.getByLabelText(/납부일/)).toHaveValue('2026-11-01');
  });
});
