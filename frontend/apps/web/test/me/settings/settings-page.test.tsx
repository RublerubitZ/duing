import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@duing/hooks', () => ({
  useLogout: () => vi.fn(),
  useMeQuery: () => ({
    data: {
      id: 1,
      name: '홍길동',
      studentId: '20240001',
      phone: '010-1234-5678',
      grade: 'FRESHMAN',
      role: 'STUDENT',
      college: 'IT_ENGINEERING',
      major: '컴퓨터정보공학부',
    },
  }),
  useMyApplicationsQuery: () => ({ data: [] }),
  useMyClubsQuery: () => ({ data: [] }),
  useFavoriteListQuery: () => ({ data: { content: [] } }),
  useProfileCheckQuery: () => ({ data: { pending: false }, isFetching: false, isError: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);
vi.mock('@/app/_components/HomeNav', () => ({ HomeNav: () => null }));
vi.mock('@/app/me/_components/MyPageHeader', () => ({ MyPageHeader: () => null }));
vi.mock('@/components/duing/Sparkle', () => ({ SparkleFull: () => null }));
vi.mock('@/app/_components/ProfileEditDialog', () => ({ ProfileEditDialog: () => null }));
vi.mock('@/app/me/settings/_components/PasswordChangeDialog', () => ({ PasswordChangeDialog: () => null }));
vi.mock('@/app/me/settings/_components/PhoneChangeDialog', () => ({ PhoneChangeDialog: () => null }));
vi.mock('@/app/me/settings/_components/WithdrawAccountDialog', () => ({ WithdrawAccountDialog: () => null }));
vi.mock('@/app/me/settings/_components/SessionListCard', () => ({ SessionListCard: () => null }));
vi.mock('@/app/me/settings/_components/KakaoLinkSetting', () => ({
  KakaoLinkSetting: () => <div data-testid="kakao-link-setting" />,
}));

import { SettingsPage } from '@/app/me/settings/_pages/SettingsPage';

function renderPage() {
  return render(
    <ToastProvider>
      <SettingsPage />
    </ToastProvider>,
  );
}

describe('SettingsPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('단과대학·전공 행을 표시한다', () => {
    renderPage();
    expect(screen.getByText('단과대학')).toBeInTheDocument();
    expect(screen.getByText('IT·공과대학')).toBeInTheDocument();
    expect(screen.getByText('전공')).toBeInTheDocument();
    expect(screen.getByText('컴퓨터정보공학부')).toBeInTheDocument();
  });

  it('버전 푸터 문구를 더 이상 표시하지 않는다', () => {
    renderPage();
    expect(screen.queryByText(/두잉 v/)).not.toBeInTheDocument();
    expect(screen.queryByText(/마지막 업데이트/)).not.toBeInTheDocument();
  });

  it('1:1 문의 CTA 카드가 /me/inquiries/new 로 연결된다', () => {
    renderPage();
    const inquiryLink = screen.getByRole('link', { name: /1:1 문의하기/ });
    expect(inquiryLink).toHaveAttribute('href', '/me/inquiries/new');
  });

  it('카카오 로그인이 켜져 있으면 계정 보안에 카카오 로그인 행을 보인다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');

    renderPage();

    expect(screen.getByTestId('kakao-link-setting')).toBeInTheDocument();
  });

  it('카카오 로그인이 꺼져 있으면 카카오 로그인 행이 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');

    renderPage();

    expect(screen.queryByTestId('kakao-link-setting')).not.toBeInTheDocument();
  });
});
