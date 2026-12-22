import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ApiError } from '@duing/api';
import type { ClubMember, FeeAccount } from '@duing/types';

let feeAccountResult: { data: FeeAccount | undefined; error: Error | null };
vi.mock('@duing/hooks', () => ({
  useClubFeeAccountQuery: () => feeAccountResult,
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { TransferLeaderDialog } from '@/app/manage/clubs/[clubId]/members/_components/TransferLeaderDialog';

const target: ClubMember = {
  memberId: 2,
  userId: 12,
  name: '김철수',
  studentId: '20200002',
  role: 'OFFICER',
  joinedAt: '2024-01-10',
  major: '경영학과',
  grade: 'JUNIOR',
  phoneMasked: null,
  generation: 3,
  feeStatus: 'PAID',
};

const noop = () => {};

beforeEach(() => {
  feeAccountResult = { data: undefined, error: null };
});

function renderDialog() {
  return render(
    <TransferLeaderDialog
      target={target}
      clubId={1}
      clubName="두잉 코딩"
      isPending={false}
      onConfirm={noop}
      onCancel={noop}
    />,
  );
}

describe('TransferLeaderDialog — 역할 표기', () => {
  it('대상 역할과 인계 후 본인 역할을 한글 라벨로 보여준다(enum 원문 노출 금지)', () => {
    renderDialog();

    expect(screen.getByText(/학번 20200002 · 임원/)).toBeInTheDocument();
    expect(screen.getByText(/본인은 임원이 됩니다/)).toBeInTheDocument();
    expect(screen.queryByText(/OFFICER/)).not.toBeInTheDocument();
  });
});

describe('TransferLeaderDialog — 회비 계좌 안내', () => {
  it('등록된 계좌가 있으면 예금주와 계좌 화면 링크를 보여주고, 계좌번호는 보여주지 않는다', () => {
    feeAccountResult = { data: { bank: 'KB', accountNumber: '123-45-678901', accountHolder: '이전회장' }, error: null };
    renderDialog();

    expect(screen.getByText('이전회장')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '회비 계좌 확인하기' })).toHaveAttribute(
      'href',
      '/manage/clubs/1/fees?tab=account',
    );
    expect(screen.queryByText(/123-45/)).not.toBeInTheDocument();
  });

  it('등록된 계좌가 없거나(404) 아직 불러오는 중이면 안내하지 않는다', () => {
    feeAccountResult = { data: undefined, error: new ApiError(404, '회비 계좌가 없습니다.') };
    const { unmount } = renderDialog();
    expect(screen.queryByText(/회비 계좌/)).not.toBeInTheDocument();
    unmount();

    feeAccountResult = { data: undefined, error: null };
    renderDialog();
    expect(screen.queryByText(/회비 계좌/)).not.toBeInTheDocument();
  });

  it('계좌를 지운 뒤 캐시에 옛 계좌가 남아 있어도(데이터와 404 가 함께) 안내하지 않는다', () => {
    feeAccountResult = {
      data: { bank: 'KB', accountNumber: '123-45-678901', accountHolder: '이전회장' },
      error: new ApiError(404, '회비 계좌가 없습니다.'),
    };
    renderDialog();
    expect(screen.queryByText('이전회장')).not.toBeInTheDocument();
    expect(screen.queryByText(/회비 계좌/)).not.toBeInTheDocument();
  });

  it('계좌를 불러오지 못했으면 예금주 없이 확인만 권하고, 인계는 막지 않는다', () => {
    feeAccountResult = { data: undefined, error: new ApiError(500, 'x') };
    renderDialog();
    expect(screen.queryByText(/예금주/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '회비 계좌 확인하기' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음' })).toBeEnabled();
  });
});
