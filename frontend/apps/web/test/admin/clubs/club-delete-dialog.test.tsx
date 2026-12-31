import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminClubSummary } from '@duing/types';
import { AdminClubDeleteDialog } from '../../../app/admin/clubs/_components/AdminClubDeleteDialog';
import { describeUnsavedClose } from '../../shared/describeUnsavedClose';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

function makeClub(overrides: Partial<AdminClubSummary> = {}): AdminClubSummary {
  return {
    id: 1,
    name: '삭제 동아리',
    category: 'ACADEMIC',
    division: null,
    college: null,
    logoUrl: null,
    status: 'INACTIVE',
    tags: [],
    leaderId: null,
    leaderName: null,
    leaderStudentId: null,
    centralClub: false,
  facilitySecuredTimeTarget: false,
    rejectionReason: null,
    statusChangedAt: null,
    statusChangedByName: null,
    ...overrides,
  };
}

describe('AdminClubDeleteDialog', () => {
  it('동아리명이 일치하지 않으면 삭제 버튼이 비활성이다', () => {
    render(
      <AdminClubDeleteDialog
        club={makeClub()}
        isPending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
  });

  it('동아리명을 정확히 입력하면 삭제 버튼이 활성화된다', () => {
    render(
      <AdminClubDeleteDialog
        club={makeClub({ name: '삭제 동아리' })}
        isPending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('동아리명 입력 확인'), { target: { value: '삭제 동아리' } });
    expect(screen.getByRole('button', { name: '삭제' })).toBeEnabled();
  });

  it('삭제 확정 시 입력한 사유로 onConfirm 이 호출된다', () => {
    const onConfirm = vi.fn();
    render(
      <AdminClubDeleteDialog
        club={makeClub({ name: '삭제 동아리' })}
        isPending={false}
        errorMessage={null}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('동아리명 입력 확인'), { target: { value: '삭제 동아리' } });
    fireEvent.change(screen.getByLabelText('삭제 사유 (선택)'), { target: { value: '  활동 종료  ' } });
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(onConfirm).toHaveBeenCalledWith('활동 종료');
  });

  it('사유 없이 삭제하면 onConfirm 이 undefined 로 호출된다', () => {
    const onConfirm = vi.fn();
    render(
      <AdminClubDeleteDialog
        club={makeClub({ name: '삭제 동아리' })}
        isPending={false}
        errorMessage={null}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('동아리명 입력 확인'), { target: { value: '삭제 동아리' } });
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });

  it('isPending 중에는 동아리명이 일치해도 삭제 버튼이 비활성이다', () => {
    render(
      <AdminClubDeleteDialog
        club={makeClub({ name: '삭제 동아리' })}
        isPending={true}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('동아리명 입력 확인'), { target: { value: '삭제 동아리' } });
    expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
  });

  it('되돌릴 수 없다는 경고에 학생 지원이 어떻게 되는지(불합격 처리·마이페이지에서 숨김) 함께 알린다', () => {
    render(
      <AdminClubDeleteDialog
        club={makeClub()}
        isPending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    // 폐쇄 동아리의 지원은 학생에게 숨긴다(결과 무관) — 총동연이 그 사실을 알고 삭제하도록 학생 영향 두 가지를 한 문단에
    expect(screen.getByText(/결과가 정해지지 않은 지원은 불합격으로 처리됩니다\./)).toHaveTextContent(
      /학생 마이페이지에서도 이 동아리의 지원 내역은 결과와 상관없이 모두 보이지 않게 됩니다\./,
    );
  });

  it('처리 실패 문구는 role="alert" 로 노출되어 스크린리더가 읽는다', () => {
    render(
      <AdminClubDeleteDialog
        club={makeClub()}
        isPending={false}
        errorMessage="삭제에 실패했습니다."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('삭제에 실패했습니다.');
  });
});

describe('삭제 사유', () => {
  describeUnsavedClose({
    renderWindow: ({ isPending, onClose, onDone }) => (
      <AdminClubDeleteDialog
        club={makeClub()}
        isPending={isPending}
        errorMessage={null}
        onConfirm={onDone}
        onCancel={onClose}
      />
    ),
    inputName: '삭제 사유 (선택)',
    closeButtonName: '취소',
    submit: async (user) => {
      await user.type(screen.getByLabelText('동아리명 입력 확인'), '삭제 동아리');
      await user.click(screen.getByRole('button', { name: '삭제' }));
    },
  });

  it('동아리명 확인만 친 상태는 쓴 글이 아니라 묻지 않고 닫힌다', () => {
    const onCancel = vi.fn();
    render(
      <AdminClubDeleteDialog
        club={makeClub()}
        isPending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.change(screen.getByLabelText('동아리명 입력 확인'), { target: { value: '삭제 동아리' } });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
