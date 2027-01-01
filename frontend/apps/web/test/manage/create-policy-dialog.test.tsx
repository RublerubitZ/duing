import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreateMutate = vi.fn();
const mockUpdateMutate = vi.fn();
let mockCreateError: Error | null = null;
let mockCreatePending = false;
vi.mock('@duing/hooks', () => ({
  useCreateFeePolicyMutation: () => ({ mutate: mockCreateMutate, isPending: mockCreatePending, error: mockCreateError }),
  useUpdateFeePolicyMutation: () => ({ mutate: mockUpdateMutate, isPending: false, error: null }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { CreatePolicyDialog } from '@/app/manage/clubs/[clubId]/fees/_components/CreatePolicyDialog';

const yearlyPolicy = {
  id: 5,
  name: '연 회비',
  amount: 50000,
  billingType: 'YEARLY' as const,
  targetType: 'ALL_MEMBERS' as const,
  active: true,
  autoIssue: false,
  issueDay: null,
  dueDay: null,
};

const selectedMembersPolicy = {
  id: 9,
  name: 'MT 참가비',
  amount: 30000,
  billingType: 'ONE_TIME' as const,
  targetType: 'SELECTED_MEMBERS' as const,
  active: true,
  autoIssue: false,
  issueDay: null,
  dueDay: null,
};

describe('CreatePolicyDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateError = null;
    mockCreatePending = false;
  });

  it('생성 실패 문구는 role="alert" 로 노출되어 스크린리더가 읽는다', () => {
    mockCreateError = new Error('정책 생성에 실패했습니다.');
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('정책 생성에 실패했습니다.');
  });

  it('생성 모드에서는 회비 유형 select 를 노출한다', () => {
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    expect(screen.getByRole('combobox', { name: '회비 유형' })).toBeInTheDocument();
  });

  it('수정 모드에서는 billingType 이 읽기 전용이고 금액 불변 안내를 표시한다', () => {
    render(<CreatePolicyDialog clubId={1} policy={yearlyPolicy} onClose={() => {}} />);
    expect(screen.queryByRole('combobox', { name: '회비 유형' })).not.toBeInTheDocument();
    expect(screen.getByText(/유형은 변경할 수 없습니다/)).toBeInTheDocument();
    expect(screen.getByText('기존 발행 청구액은 바뀌지 않습니다.')).toBeInTheDocument();
  });

  it('이름이 비면 검증 에러를 표시하고 제출하지 않는다', async () => {
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    await user.click(screen.getByRole('button', { name: '추가' }));
    expect(await screen.findByText('정책 이름은 필수입니다.')).toBeInTheDocument();
    expect(screen.getByLabelText(/정책 이름/)).toHaveAccessibleDescription('정책 이름은 필수입니다.');
    expect(mockCreateMutate).not.toHaveBeenCalled();
  });

  it('금액이 0원이면 검증 에러를 표시하고 제출하지 않는다', async () => {
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '0');
    await user.click(screen.getByRole('button', { name: '추가' }));
    expect(await screen.findByText('금액은 1원 이상이어야 합니다.')).toBeInTheDocument();
    expect(mockCreateMutate).not.toHaveBeenCalled();
  });

  it('유효한 입력을 제출하면 생성 뮤테이션을 호출하고 성공 시 닫는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    mockCreateMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    render(<CreatePolicyDialog clubId={1} onClose={onClose} />);

    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '10000');
    await user.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it('수정 모드 제출 시 billingType 없이 name·amount 만 전송한다', async () => {
    const user = userEvent.setup();
    mockUpdateMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    render(<CreatePolicyDialog clubId={1} policy={yearlyPolicy} onClose={() => {}} />);

    await user.click(screen.getByRole('button', { name: '수정' }));

    await waitFor(() => expect(mockUpdateMutate).toHaveBeenCalled());
    const [firstArg] = mockUpdateMutate.mock.calls[0] as [
      { policyId: number; payload: Record<string, unknown> },
    ];
    expect(firstArg.policyId).toBe(5);
    expect(firstArg.payload).not.toHaveProperty('billingType');
    // autoIssue=false 이므로 issueDay/dueDay 는 동봉하지 않는다.
    expect(firstArg.payload).toEqual({ name: '연 회비', amount: 50000, autoIssue: false });
  });

  it('버튼을 거치지 않은 제출이 두 번 들어와도 요청은 한 번이다', async () => {
    mockCreateMutate.mockImplementation(() => {}); // 앞 테스트의 onSuccess 구현을 지운다(clearAllMocks 는 구현을 남김)
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '10000');

    const form = screen.getByRole('button', { name: '추가' }).closest('form')!;
    // 같은 태스크의 두 번째 제출 — 버튼을 거치지 않아 disabled 로는 못 막는다
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0)); // 두 handleSubmit 의 비동기 검증이 모두 끝나게
    expect(mockCreateMutate).toHaveBeenCalledTimes(1);
  });

  it('요청이 끝나면(onSettled) 다시 제출할 수 있다', async () => {
    mockCreateMutate.mockImplementation(() => {}); // 앞 테스트의 onSuccess 구현을 지운다(clearAllMocks 는 구현을 남김)
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '10000');

    await user.click(screen.getByRole('button', { name: '추가' }));
    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalledTimes(1));
    const [, callOptions] = mockCreateMutate.mock.calls[0] as [unknown, { onSettled?: () => void }];
    act(() => callOptions.onSettled?.());
    await user.click(screen.getByRole('button', { name: '추가' }));
    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalledTimes(2));
  });

  it('수정 모드에서도 저장이 끝나면(onSettled) 다시 저장할 수 있다', async () => {
    mockUpdateMutate.mockImplementation(() => {});
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} policy={yearlyPolicy} onClose={() => {}} />);

    await user.click(screen.getByRole('button', { name: '수정' }));
    await waitFor(() => expect(mockUpdateMutate).toHaveBeenCalledTimes(1));
    const [, callOptions] = mockUpdateMutate.mock.calls[0] as [unknown, { onSettled?: () => void }];
    act(() => callOptions.onSettled?.());
    await user.click(screen.getByRole('button', { name: '수정' }));
    await waitFor(() => expect(mockUpdateMutate).toHaveBeenCalledTimes(2));
  });

  it('MONTHLY 자동발행을 켜고 발행일·마감일을 입력하면 페이로드에 실려 생성된다', async () => {
    const user = userEvent.setup();
    mockCreateMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '10000');
    await user.click(screen.getByLabelText('매월 자동 발행'));
    await user.type(screen.getByLabelText('발행일(1~28)'), '5');
    await user.type(screen.getByLabelText('마감일(1~28)'), '20');
    await user.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalled());
    expect(mockCreateMutate.mock.calls[0]?.[0]).toMatchObject({
      autoIssue: true,
      issueDay: 5,
      dueDay: 20,
    });
  });

  it('자동발행을 켠 뒤 회비 유형을 비-MONTHLY로 바꾸면 막힘 없이 autoIssue=false 로 제출된다', async () => {
    const user = userEvent.setup();
    mockCreateMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText(/정책 이름/), '회비');
    await user.type(screen.getByLabelText(/금액/), '10000');
    await user.click(screen.getByLabelText('매월 자동 발행'));
    await user.type(screen.getByLabelText('발행일(1~28)'), '5');
    await user.type(screen.getByLabelText('마감일(1~28)'), '20');
    // 유형을 YEARLY로 변경 → 자동발행 필드 리셋되어야 함
    await user.selectOptions(screen.getByLabelText('회비 유형'), 'YEARLY');
    await user.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalled());
    const submitted = mockCreateMutate.mock.calls[0]?.[0];
    expect(submitted).toMatchObject({ billingType: 'YEARLY', autoIssue: false });
    expect(submitted).not.toHaveProperty('issueDay');
    expect(submitted).not.toHaveProperty('dueDay');
  });

  it('마감일이 발행일보다 앞서면 검증 에러를 보여준다', async () => {
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText(/정책 이름/), '월 회비');
    await user.type(screen.getByLabelText(/금액/), '10000');
    await user.click(screen.getByLabelText('매월 자동 발행'));
    await user.type(screen.getByLabelText('발행일(1~28)'), '20');
    await user.type(screen.getByLabelText('마감일(1~28)'), '5');
    await user.click(screen.getByRole('button', { name: '추가' }));

    expect(await screen.findByText('마감일은 발행일과 같거나 이후여야 합니다.')).toBeInTheDocument();
    expect(screen.getByLabelText('마감일(1~28)')).toHaveAccessibleDescription('마감일은 발행일과 같거나 이후여야 합니다.');
    expect(mockCreateMutate).not.toHaveBeenCalled();
  });

  it('생성 모드에서 전체 부원·특정 부원 청구 대상 라디오를 노출한다', () => {
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    expect(screen.getByRole('radio', { name: '전체 부원' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '특정 부원' })).toBeInTheDocument();
  });

  it('특정 부원을 선택하면 자동발행 토글이 사라진다', async () => {
    const user = userEvent.setup();
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);

    // MONTHLY·전체 부원 기본값이라 자동발행 토글이 보인다.
    expect(screen.getByLabelText('매월 자동 발행')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '특정 부원' }));

    expect(screen.queryByLabelText('매월 자동 발행')).not.toBeInTheDocument();
  });

  it('특정 부원 정책을 생성하면 payload 에 targetType=SELECTED_MEMBERS 가 실린다', async () => {
    const user = userEvent.setup();
    mockCreateMutate.mockImplementation((_payload: unknown, options: { onSuccess: () => void }) =>
      options.onSuccess(),
    );
    render(<CreatePolicyDialog clubId={1} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText(/정책 이름/), 'MT 참가비');
    await user.type(screen.getByLabelText(/금액/), '10000');
    await user.click(screen.getByRole('radio', { name: '특정 부원' }));
    await user.click(screen.getByRole('button', { name: '추가' }));

    await waitFor(() => expect(mockCreateMutate).toHaveBeenCalled());
    expect(mockCreateMutate.mock.calls[0]?.[0]).toMatchObject({
      name: 'MT 참가비',
      targetType: 'SELECTED_MEMBERS',
      autoIssue: false,
    });
  });

  it('수정 모드에서 특정 부원 정책은 청구 대상이 읽기 전용으로 표시된다', () => {
    render(<CreatePolicyDialog clubId={1} policy={selectedMembersPolicy} onClose={() => {}} />);
    expect(screen.queryByRole('radio', { name: '전체 부원' })).not.toBeInTheDocument();
    expect(screen.getByText('특정 부원')).toBeInTheDocument();
  });

  // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
  it('저장 요청이 진행 중이면 보조기술에 "회비 정책 저장 중" 상태를 알린다', () => {
    mockCreatePending = true;
    render(<CreatePolicyDialog clubId={1} onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('회비 정책 저장 중');
  });
});
