import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFacilityBookingDetail } from '@duing/types';

/* ── ApiError 스텁 — status/code/payload 를 실 ApiError 와 동일 순서로 보관 ── */
const { MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    status: number;
    payload?: unknown;
    code?: string;
    constructor(status: number, message: string, payload?: unknown, code?: string) {
      super(message);
      this.status = status;
      this.payload = payload;
      this.code = code;
      this.name = 'ApiError';
    }
  }
  return { MockApiError };
});

/* ── 훅 모킹 ─────────────────────────────────────────────────── */
const mockDetailQuery = vi.hoisted(() => ({
  current: { data: undefined as AdminFacilityBookingDetail | undefined, isLoading: false, isError: false },
}));
const mockApproveMutate = vi.hoisted(() => vi.fn());
const mockRejectMutate = vi.hoisted(() => vi.fn());
const mockConfirmMutate = vi.hoisted(() => vi.fn());
const mockMarkConflictMutate = vi.hoisted(() => vi.fn());
const mockCancelMutate = vi.hoisted(() => vi.fn());
const mockAddToast = vi.hoisted(() => vi.fn());

vi.mock('@duing/api', () => ({ ApiError: MockApiError }));
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useAdminFacilityBookingDetailQuery: () => mockDetailQuery.current,
  useApproveFacilityBookingMutation: () => ({ mutate: mockApproveMutate, isPending: false }),
  useRejectFacilityBookingMutation: () => ({ mutate: mockRejectMutate, isPending: false }),
  useConfirmFacilityBookingMutation: () => ({ mutate: mockConfirmMutate, isPending: false }),
  useMarkConflictFacilityBookingMutation: () => ({ mutate: mockMarkConflictMutate, isPending: false }),
  useCancelFacilityBookingAdminMutation: () => ({ mutate: mockCancelMutate, isPending: false }),
}));
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/* ── 대상 ───────────────────────────────────────────────────── */
import { AdminBookingDetailModal } from '@/app/admin/facility-bookings/_components/AdminBookingDetailModal';
import { BookingActionDialog } from '@/app/admin/facility-bookings/_components/BookingActionDialog';
import { describeUnsavedClose, discardConfirm } from '../../shared/describeUnsavedClose';

/* ── 테스트 데이터 ───────────────────────────────────────────── */
function makeDetail(overrides: Partial<AdminFacilityBookingDetail> = {}): AdminFacilityBookingDetail {
  return {
    bookingId: 42,
    clubId: 10,
    clubName: '재즈동아리',
    facilityId: 100,
    roomName: '세미나실',
    date: '2026-07-20',
    startTime: '18:00',
    endTime: '20:00',
    status: 'PENDING',
    purpose: '정기 합주',
    contactPhone: null,
    crawlBasisAt: '2026-07-13T18:00:00',
    stale: false,
    overlaps: [],
    overlappingPendingCount: 0,
    history: [{ previousStatus: null, newStatus: 'PENDING', reason: null, changedAt: '2026-07-13T19:30:00' }],
    ...overrides,
  };
}

beforeEach(() => {
  mockDetailQuery.current = { data: undefined, isLoading: false, isError: false };
  mockApproveMutate.mockReset();
  mockRejectMutate.mockReset();
  mockConfirmMutate.mockReset();
  mockMarkConflictMutate.mockReset();
  mockCancelMutate.mockReset();
  mockAddToast.mockReset();
});

describe('AdminBookingDetailModal', () => {
  it('PENDING: 승인·거절 버튼만 노출하고 신선도 라벨·슬롯 스트립·이력을 렌더한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'PENDING' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: '승인' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '거절' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '수동 확정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '충돌 전환' })).not.toBeInTheDocument();

    expect(screen.getByText(/마지막 수집/)).toBeInTheDocument();
    expect(screen.getByLabelText('검증 컨텍스트 타임라인')).toBeInTheDocument();
    expect(screen.getByText('처리 이력')).toBeInTheDocument();
    expect(screen.getByText(/2026\.07\.13 19:30/)).toBeInTheDocument();
  });

  it('검증 3카드: 겹침이 없으면 전부 "없음", 겹침·대기가 있으면 건수와 안내를 보여준다', () => {
    mockDetailQuery.current.data = makeDetail();
    const { unmount } = render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);
    expect(screen.getAllByText('없음')).toHaveLength(3);
    unmount();

    mockDetailQuery.current.data = makeDetail({
      overlaps: [
        { source: 'SCHOOL', organization: '문화팀', startTime: '18:00', endTime: '19:00' },
        { source: 'INTERNAL', organization: '비호응원단', startTime: '20:00', endTime: '21:00' },
      ],
      overlappingPendingCount: 2,
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByText('학교 일정 겹침')).toBeInTheDocument();
    expect(screen.getByText('내부 승인 예약 겹침')).toBeInTheDocument();
    expect(screen.getByText('같은 시간대 대기')).toBeInTheDocument();
    expect(screen.getAllByText('1건')).toHaveLength(2);
    expect(screen.getByText('2건')).toBeInTheDocument();
    // 겹침이 있는 칸 셋은 숫자만이 아니라 경고 아이콘으로도 구분된다.
    expect(document.body.querySelectorAll('svg.lucide-triangle-alert').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('승인 후 겹치는 대기 신청은 수동으로 거절해주세요.')).toBeInTheDocument();
    // 슬롯 스트립: 신청 구간과 겹친 칸은 '충돌', 신청 밖 점유 칸은 조직명이 표기된다(목업 셀 시맨틱).
    expect(screen.getByText('충돌')).toBeInTheDocument();
    expect(screen.getByText('비호응원단')).toBeInTheDocument();
  });

  it('학교 선반영(OWN): 자기 동아리 이름의 학교 행은 충돌이 아니라 "반영" 칸으로 그리고 승인 안내를 보여준다', () => {
    mockDetailQuery.current.data = makeDetail({
      overlaps: [{ source: 'OWN', organization: '재즈동아리', startTime: '18:00', endTime: '20:00' }],
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getAllByText('없음')).toHaveLength(3);
    expect(screen.queryByText('충돌')).not.toBeInTheDocument();
    expect(screen.getAllByText('반영')).toHaveLength(2); // 18시·19시 칸
    expect(screen.getByText(/학교에 이미 동아리 이름으로 반영된 시간이에요/)).toBeInTheDocument();
  });

  it('학교 선반영(OWN): APPROVED 는 승인 버튼이 없으므로 자동 매칭 대기 안내로 바꿔 보여준다', () => {
    mockDetailQuery.current.data = makeDetail({
      status: 'APPROVED',
      overlaps: [{ source: 'OWN', organization: '재즈동아리', startTime: '18:00', endTime: '20:00' }],
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByText(/다음 자동 매칭 주기\(10분 이내\)에 확정돼요/)).toBeInTheDocument();
    expect(screen.queryByText(/거절하지 말고 승인하세요/)).not.toBeInTheDocument();
  });

  it('학교 선반영(OWN)과 타 단체(SCHOOL) 행이 같은 시각에 겹치면 그 칸은 "반영"이 아니라 "충돌"이다', () => {
    mockDetailQuery.current.data = makeDetail({
      overlaps: [
        { source: 'OWN', organization: '재즈동아리', startTime: '18:00', endTime: '20:00' },
        { source: 'SCHOOL', organization: '문화팀', startTime: '19:00', endTime: '20:00' },
      ],
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByText('반영')).toBeInTheDocument(); // 18시
    expect(screen.getByText('충돌')).toBeInTheDocument(); // 19시
    expect(screen.getByText('1건')).toBeInTheDocument(); // 학교 일정 겹침
  });

  it('학교 선반영(OWN): 확정 건은 안내 없이 "반영" 칸만 그린다', () => {
    mockDetailQuery.current.data = makeDetail({
      status: 'CONFIRMED',
      overlaps: [{ source: 'OWN', organization: '재즈동아리', startTime: '18:00', endTime: '20:00' }],
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getAllByText('반영')).toHaveLength(2);
    expect(screen.queryByText(/학교에 이미 동아리 이름으로 반영된 시간이에요/)).not.toBeInTheDocument();
  });

  it('이전/다음 탐색: 이웃이 없으면 비활성, 있으면 onNavigate 로 이웃 예약을 연다', () => {
    mockDetailQuery.current.data = makeDetail();
    const onNavigate = vi.fn();
    render(
      <AdminBookingDetailModal
        bookingId={42}
        onClose={vi.fn()}
        neighborIds={{ previous: null, next: 43 }}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(onNavigate).toHaveBeenCalledWith(43);
  });

  it('신청 정보: 시설·시간·목적·인원·연락처를 항목별 레이아웃으로 구분해 보여준다', () => {
    mockDetailQuery.current.data = makeDetail({
      roomName: '커뮤니티룸(1)',
      date: '2026-07-23',
      startTime: '12:00',
      endTime: '15:00',
      purpose: '행사 준비',
      attendeeCount: 155,
      contactPhone: '010-6663-9528',
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    // 문장 한 줄이 아니라 각 항목 라벨이 개별로 존재한다.
    for (const label of ['사용 목적', '시설', '사용 인원', '사용 시간', '대표 연락처']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('행사 준비')).toBeInTheDocument();
    expect(screen.getByText('커뮤니티룸(1)')).toBeInTheDocument();
    expect(screen.getByText('155명')).toBeInTheDocument();
    expect(screen.getByText('010-6663-9528')).toBeInTheDocument();
  });

  it('사용 인원: 0명도 실제 값으로 표기하고 "—" 폴백으로 삼지 않는다', () => {
    mockDetailQuery.current.data = makeDetail({ attendeeCount: 0 });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    const attendeeField = screen.getByText('사용 인원').closest('div');
    if (attendeeField === null) throw new Error('사용 인원 항목 컨테이너를 찾지 못했다');
    expect(within(attendeeField).getByText('0명')).toBeInTheDocument();
  });

  it('대표 연락처: 값이 있으면 노출하고, 없으면(null) "—" 로 표기한다(§2.3)', () => {
    mockDetailQuery.current.data = makeDetail({ contactPhone: '010-1234-5678' });
    const { rerender } = render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);
    // 신청 정보 카드의 대표 연락처 항목에 값이 그대로 노출된다.
    expect(screen.getByText('010-1234-5678')).toBeInTheDocument();

    mockDetailQuery.current = { data: makeDetail({ contactPhone: null }), isLoading: false, isError: false };
    rerender(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);
    // 값이 없으면 '—' 로 폴백 — 사용 인원 미기재도 '—' 라 대표 연락처 항목 스코프로 조회한다.
    const contactField = screen.getByText('대표 연락처').closest('div');
    if (contactField === null) throw new Error('대표 연락처 항목 컨테이너를 찾지 못했다');
    expect(within(contactField).getByText('—')).toBeInTheDocument();
  });

  it('APPROVED: 수동 확정·충돌 전환·취소 버튼을 노출한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'APPROVED' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: '수동 확정' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '충돌 전환' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '거절' })).not.toBeInTheDocument();
  });

  it('CONFIRMED: 취소 버튼만 노출한다 — 학교 측 취소·오확정 정정용 복구 경로', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'CONFIRMED' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '수동 확정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '충돌 전환' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '거절' })).not.toBeInTheDocument();
  });

  it('CONFLICT: 재승인·취소 버튼을 노출한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'CONFLICT' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: '재승인' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '수동 확정' })).not.toBeInTheDocument();
  });

  it('CONFLICT 재승인: 확인 다이얼로그 확정 버튼도 트리거와 동일하게 "재승인" 라벨을 공유한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'CONFLICT' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '재승인' }));

    // 트리거(hidden) + 확인 다이얼로그 확정 버튼 = 두 곳 모두 '재승인'
    expect(screen.getAllByRole('button', { name: '재승인', hidden: true })).toHaveLength(2);
    // ACTION_META 고정 '승인' 라벨이 확정 버튼으로 새어나오지 않아야 한다
    expect(screen.queryByRole('button', { name: '승인', hidden: true })).not.toBeInTheDocument();
  });

  it('거절 → 사유 다이얼로그: 빈 사유는 확정 버튼 disabled, 사유 입력 후 mutate 인자를 전달한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'PENDING' });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '거절' }));

    const reasonInput = screen.getByLabelText('거절 사유');
    // 액션 다이얼로그가 열리면 모달(뒤 배경) 은 aria-hidden 처리되므로 hidden:true 로 둘 다 조회한다.
    // '거절' 버튼은 모달 트리거(index 0, hidden) + 액션 다이얼로그 확정(index 1) 두 개다.
    const rejectButtons = screen.getAllByRole('button', { name: '거절', hidden: true });
    expect(rejectButtons).toHaveLength(2);
    const confirmButton = rejectButtons[1];
    if (!confirmButton) throw new Error('확정 버튼을 찾지 못했습니다');
    expect(confirmButton).toBeDisabled();

    fireEvent.change(reasonInput, { target: { value: '중복 신청' } });
    expect(confirmButton).not.toBeDisabled();

    fireEvent.click(confirmButton);
    expect(mockRejectMutate).toHaveBeenCalledWith(
      { bookingId: 42, reason: '중복 신청' },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    );
  });

  it('승인 실패(학교 충돌 409) 시 충돌 패널에 학교 예약 정보를 노출한다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'PENDING' });
    mockApproveMutate.mockImplementation((_vars: unknown, callbacks?: { onError?: (error: unknown) => void }) => {
      callbacks?.onError?.(
        new MockApiError(
          409,
          '학교 예약과 충돌합니다.',
          {
            conflicts: [{ source: 'SCHOOL', organization: '문화팀', start: '18:00', end: '19:00' }],
            crawlBasisAt: '2026-07-13T08:00:00+09:00',
          },
          'FACILITY_BOOKING_SCHOOL_CONFLICT',
        ),
      );
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '승인' }));
    // 승인은 사유 없이 확인만 — 액션 다이얼로그 확정 버튼(index 1)을 누른다.
    const approveButtons = screen.getAllByRole('button', { name: '승인', hidden: true });
    const confirmButton = approveButtons[1];
    if (!confirmButton) throw new Error('확정 버튼을 찾지 못했습니다');
    fireEvent.click(confirmButton);

    expect(screen.getByText('학교 예약과 시간이 충돌하여 승인할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByText('문화팀 · 18:00~19:00')).toBeInTheDocument();
    expect(mockAddToast).not.toHaveBeenCalled();
  });

  it('충돌 패널의 "충돌 사유로 거절"은 충돌 내용을 사유로 프리필한 거절 다이얼로그를 연다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'PENDING' });
    mockApproveMutate.mockImplementation((_vars: unknown, callbacks?: { onError?: (error: unknown) => void }) => {
      callbacks?.onError?.(
        new MockApiError(
          409,
          '학교 예약과 충돌합니다.',
          {
            conflicts: [{ source: 'SCHOOL', organization: '문화팀', start: '18:00', end: '19:00' }],
            crawlBasisAt: '2026-07-13T08:00:00+09:00',
          },
          'FACILITY_BOOKING_SCHOOL_CONFLICT',
        ),
      );
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '승인' }));
    const approveButtons = screen.getAllByRole('button', { name: '승인', hidden: true });
    const approveConfirm = approveButtons[1];
    if (!approveConfirm) throw new Error('확정 버튼을 찾지 못했습니다');
    fireEvent.click(approveConfirm);

    fireEvent.click(screen.getByRole('button', { name: '충돌 사유로 거절' }));

    // 프리필된 사유가 이미 유효하므로 확정 버튼은 바로 활성화된다.
    const reasonInput = screen.getByLabelText('거절 사유');
    expect(reasonInput).toHaveValue('학교 예약(문화팀 18:00~19:00)과 시간이 겹쳐 승인이 어렵습니다.');
    const rejectButtons = screen.getAllByRole('button', { name: '거절', hidden: true });
    const rejectConfirm = rejectButtons[rejectButtons.length - 1];
    if (!rejectConfirm) throw new Error('확정 버튼을 찾지 못했습니다');
    expect(rejectConfirm).not.toBeDisabled();

    fireEvent.click(rejectConfirm);
    expect(mockRejectMutate).toHaveBeenCalledWith(
      { bookingId: 42, reason: '학교 예약(문화팀 18:00~19:00)과 시간이 겹쳐 승인이 어렵습니다.' },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    );
  });

  it('CONFLICT 재승인 409: 거절이 불가능한 상태라 "충돌 사유로 거절" 바로가기는 노출되지 않는다', () => {
    mockDetailQuery.current.data = makeDetail({ status: 'CONFLICT' });
    mockApproveMutate.mockImplementation((_vars: unknown, callbacks?: { onError?: (error: unknown) => void }) => {
      callbacks?.onError?.(
        new MockApiError(
          409,
          '학교 예약과 충돌합니다.',
          {
            conflicts: [{ source: 'SCHOOL', organization: '문화팀', start: '18:00', end: '19:00' }],
            crawlBasisAt: '2026-07-13T08:00:00+09:00',
          },
          'FACILITY_BOOKING_SCHOOL_CONFLICT',
        ),
      );
    });
    render(<AdminBookingDetailModal bookingId={42} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '재승인' }));
    const reapproveButtons = screen.getAllByRole('button', { name: '재승인', hidden: true });
    const reapproveConfirm = reapproveButtons[1];
    if (!reapproveConfirm) throw new Error('확정 버튼을 찾지 못했습니다');
    fireEvent.click(reapproveConfirm);

    expect(screen.getByText('학교 예약과 시간이 충돌하여 승인할 수 없습니다.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '충돌 사유로 거절', hidden: true }),
    ).not.toBeInTheDocument();
  });

  it('거절 사유를 적다가 Esc 를 누르면 묻고, 닫기를 고르면 처리 창만 닫히고 상세는 남는다', () => {
    mockDetailQuery.current = { data: makeDetail(), isLoading: false, isError: false };
    const onClose = vi.fn();
    render(<AdminBookingDetailModal bookingId={42} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '거절' }));
    fireEvent.change(screen.getByRole('textbox', { name: '거절 사유' }), { target: { value: '시간 중복' } });

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(discardConfirm()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));

    expect(screen.queryByRole('textbox', { name: '거절 사유' })).not.toBeInTheDocument();
    expect(screen.getByText('정기 합주')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe.each([
  ['빈 사유로 연 창', ''],
  ['충돌 사유를 미리 채운 창', '학교 예약(축구부 18:00~20:00)과 시간이 겹쳐 승인이 어렵습니다.'],
])('예약 처리 사유 — %s', (_name, seed) => {
  describeUnsavedClose({
    renderWindow: ({ isPending, onClose, onDone }) => (
      <BookingActionDialog
        open
        title="거절"
        description="거절 사유는 신청 동아리에 그대로 표시됩니다."
        reasonLabel="거절 사유"
        initialReason={seed}
        isPending={isPending}
        errorMessage={null}
        destructive
        onConfirm={onDone}
        onClose={onClose}
      />
    ),
    inputName: '거절 사유',
    closeButtonName: '돌아가기',
    seed,
    submit: (user) => user.click(screen.getByRole('button', { name: '거절' })),
  });
});
