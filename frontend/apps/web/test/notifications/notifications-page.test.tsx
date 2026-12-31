import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useAuthStore } from '@duing/stores';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockListQuery = vi.fn();
const mockReadMutate = vi.fn();

// 페이지가 공통 상단바를 품는다 — 상단바는 hooks 를 쓰므로 이 파일의 hooks mock 과 함께 걸어야 한다.
vi.mock('@/app/_components/HomeNav', () => ({ HomeNav: () => <nav data-testid="home-nav" /> }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useNotificationListQuery: (unreadOnly: boolean, enabled: boolean) =>
    mockListQuery(unreadOnly, enabled),
  useNotificationSourceAwareReadMutation: () => ({ mutate: mockReadMutate }),
  useNotificationReadAllMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

// jsdom 은 IntersectionObserver 를 제공하지 않으므로 무한 스크롤 옵서버를 무력화한다.
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import NotificationsPage from '@/app/notifications/page';

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  mockReplace.mockClear();
  mockPush.mockClear();
  mockReadMutate.mockClear();
  mockListQuery.mockReset();
  mockListQuery.mockReturnValue({
    data: { pages: [{ content: [] }] },
    isLoading: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  });
});

describe('NotificationsPage — 렌더는 status, 이동은 확정 신호', () => {
  // 로컬 이력만 지워졌을 뿐 세션은 살아 있는 사용자를 시드만 보고 내보내면 로그인 화면에
  // 방치된다(로그인 페이지에는 되돌려 보내는 장치가 없다) — 확정 전에는 이동하지 않는다.
  // 그렇다고 대기 화면만 두면, 갱신이 401 이 아닌 이유로 실패해 확정이 영영 서지 않는 익명
  // 방문자가 무한 스피너에 갇힌다 — 로그인 진입점은 즉시 준다(fail-open).
  it('시드된 미인증(검증 전)에서는 이동하지 않고 로그인 안내를 렌더한다', () => {
    render(<NotificationsPage />);

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
      'href',
      '/login?next=/notifications',
    );
    expect(screen.queryByRole('heading', { name: '알림' })).not.toBeInTheDocument();
    // 미인증 판단에서 목록 조회가 켜지면 첫 렌더마다 401 이 나간다.
    expect(mockListQuery).toHaveBeenCalledWith(false, false);
  });

  it('세션 종료가 확정되면 그때 로그인으로 보낸다', () => {
    render(<NotificationsPage />);
    expect(mockReplace).not.toHaveBeenCalled();

    act(() => useAuthStore.setState({ status: 'unauthenticated', isVerified: true, user: null }));

    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/login?next=/notifications');
  });

  it('시드된 인증이면 서버 확인 전에도 목록을 조회하고 화면을 그린다', () => {
    useAuthStore.getState().seedSession('authenticated');

    render(<NotificationsPage />);

    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: '알림' })).toBeInTheDocument();
    expect(mockListQuery).toHaveBeenCalledWith(false, true);
  });

  // 개인 알림과 전체 알림은 id 를 따로 매기므로 같은 id 가 한 그룹에 함께 올 수 있다(#1767).
  it('같은 id 의 개인·전체 알림이 함께 와도 key 가 겹치지 않고 둘 다 보인다', () => {
    useAuthStore.getState().seedSession('authenticated');
    const createdAt = new Date().toISOString();
    const base = {
      id: 7,
      type: 'RECRUITMENT_OPENED',
      body: '본문',
      linkUrl: null,
      isRead: false,
      readAt: null,
      createdAt,
    } as const;
    mockListQuery.mockReturnValue({
      data: {
        pages: [
          {
            content: [
              { ...base, source: 'PERSONAL', title: '개인 알림' },
              { ...base, source: 'BROADCAST', title: '전체 공지 알림' },
            ],
          },
        ],
      },
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<NotificationsPage />);

    const errorText = consoleError.mock.calls.flat().map(String).join('\n');
    consoleError.mockRestore();
    expect(errorText).not.toContain('same key');
    expect(screen.getByRole('button', { name: /개인 알림/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /전체 공지 알림/ })).toBeInTheDocument();
  });

  // 읽음 처리 훅이 종류를 보고 등록 신청 요약을 다시 받게 한다(같은 주소의 현황은 다시 마운트되지 않는다).
  it('알림을 누르면 종류를 함께 넘겨 읽음 처리하고 링크로 이동한다', () => {
    useAuthStore.getState().seedSession('authenticated');
    mockListQuery.mockReturnValue({
      data: {
        pages: [
          {
            content: [
              {
                source: 'PERSONAL',
                id: 12,
                type: 'CLUB_REGISTRATION_APPROVED',
                title: '동아리 등록이 승인됐어요',
                body: '본문',
                linkUrl: '/me/club-registration',
                isRead: false,
                readAt: null,
                createdAt: new Date().toISOString(),
              },
            ],
          },
        ],
      },
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    });

    render(<NotificationsPage />);
    fireEvent.click(screen.getByRole('button', { name: /동아리 등록이 승인됐어요/ }));

    expect(mockReadMutate).toHaveBeenCalledWith({ source: 'PERSONAL', id: 12, type: 'CLUB_REGISTRATION_APPROVED' });
    expect(mockPush).toHaveBeenCalledWith('/me/club-registration');
  });

  // 새 백엔드가 이 화면이 모르는 종류를 보내도(옛 프론트) 줄을 숨기거나 깨지지 않고 기본 '알림' 배지로 그린다.
  it('모르는 알림 종류는 기본 "알림" 배지로 그리고, 눌러서 링크로 이동한다', () => {
    useAuthStore.getState().seedSession('authenticated');
    mockListQuery.mockReturnValue({
      data: {
        pages: [
          {
            content: [
              {
                source: 'PERSONAL',
                id: 11,
                type: 'FUTURE_TYPE',
                title: '앞으로 생길 알림',
                body: '본문',
                linkUrl: '/me/club-registration',
                isRead: false,
                readAt: null,
                createdAt: new Date().toISOString(),
              },
            ],
          },
        ],
      },
      isLoading: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    });

    render(<NotificationsPage />);

    const futureRow = screen.getByRole('button', { name: /앞으로 생길 알림/ });
    expect(within(futureRow).getByText('알림')).toHaveClass('bg-sage-mist', 'text-ink-deep');
    fireEvent.click(futureRow);
    expect(mockPush).toHaveBeenCalledWith('/me/club-registration');
  });

  it('로그인 여부와 무관하게 공통 상단바를 렌더한다', () => {
    const { unmount } = render(<NotificationsPage />);
    expect(screen.getByTestId('home-nav')).toBeInTheDocument();
    unmount();

    useAuthStore.getState().seedSession('authenticated');
    render(<NotificationsPage />);
    expect(screen.getByTestId('home-nav')).toBeInTheDocument();
  });

  // 정적 HTML·하이드레이션 프레임은 스토어 초기값(미인증)이라, 거기서 안내를 그리면 로그인한 사용자도 JS 가 오기 전까지
  // "로그인 후 확인"을 본다(#1500). 하이드레이션 뒤 미인증이면 위 테스트처럼 안내가 바로 나온다(fail-open 유지).
  it('서버 렌더(정적 HTML)는 로그인 안내 대신 목록 자리만 그린다', () => {
    const html = renderToString(<NotificationsPage />);
    expect(html).not.toContain('로그인 후 확인');
    expect(html).not.toContain('로그인하기');
    expect(html).toContain('알림 목록 불러오는 중');
  });
});
