import { act, cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import type { Notification } from '@duing/types';

const mockListQuery = vi.fn();
const mockReadMutate = vi.fn();
const mockReadAllMutate = vi.fn();
const mockPush = vi.fn();

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock('@duing/hooks', async (importOriginal) => ({
  // 날짜 유틸(formatRelativeTime 등) 순수 함수는 실제 구현을 그대로 쓴다.
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useNotificationListQuery: () => mockListQuery(),
  useNotificationSourceAwareReadMutation: () => ({ mutate: mockReadMutate }),
  useNotificationReadAllMutation: () => ({ mutate: mockReadAllMutate }),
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

import { NotificationSheet } from '../../app/_components/NotificationSheet';
import { clearNavigationPending } from '../../app/_lib/backDismiss';
import { useUnsavedChangesGuard } from '../../app/_lib/useUnsavedChangesGuard';

function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    source: 'PERSONAL',
    id: 1,
    type: 'RECRUITMENT_OPENED',
    title: '가입 신청 도착',
    body: '새 가입 신청을 확인하세요',
    linkUrl: '/manage/clubs/1/applicants',
    isRead: false,
    readAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function setList(content: Notification[]) {
  mockListQuery.mockReturnValue({
    data: { pages: [{ content }] },
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  });
}

describe('NotificationSheet — 데스크탑 우측 알림 패널', () => {
  beforeEach(() => {
    mockReadMutate.mockClear();
    mockReadAllMutate.mockClear();
    mockPush.mockClear();
    setList([makeNotification()]);
  });

  it('열리면 제목·안읽음 개수·알림 항목·전체 보기 링크가 보인다', () => {
    render(<NotificationSheet open onOpenChange={vi.fn()} unreadCount={2} />);

    expect(screen.getByRole('heading', { name: '알림' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /가입 신청 도착/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전체 알림 보기' })).toHaveAttribute(
      'href',
      '/notifications',
    );
  });

  it('항목 클릭 시 읽음 처리하고 대상으로 이동하며 패널을 닫는다', () => {
    const onOpenChange = vi.fn();
    render(<NotificationSheet open onOpenChange={onOpenChange} unreadCount={1} />);

    fireEvent.click(screen.getByRole('button', { name: /가입 신청 도착/ }));

    expect(mockReadMutate).toHaveBeenCalledWith({ source: 'PERSONAL', id: 1, type: 'RECRUITMENT_OPENED' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mockPush).toHaveBeenCalledWith('/manage/clubs/1/applicants');
  });

  // 읽음 처리 훅이 종류를 보고 등록 신청 요약을 다시 받게 한다(같은 주소의 현황은 다시 마운트되지 않는다).
  it('등록 신청 결과 알림을 누르면 종류를 함께 넘겨 읽음 처리한다', () => {
    setList([makeNotification({ id: 3, type: 'CLUB_REGISTRATION_APPROVED', title: '동아리 등록이 승인됐어요', linkUrl: '/me/club-registration' })]);
    render(<NotificationSheet open onOpenChange={vi.fn()} unreadCount={1} />);

    fireEvent.click(screen.getByRole('button', { name: /동아리 등록이 승인됐어요/ }));

    expect(mockReadMutate).toHaveBeenCalledWith({ source: 'PERSONAL', id: 3, type: 'CLUB_REGISTRATION_APPROVED' });
    expect(mockPush).toHaveBeenCalledWith('/me/club-registration');
  });

  it('모두 읽음 버튼이 readAll 뮤테이션을 호출한다', () => {
    render(<NotificationSheet open onOpenChange={vi.fn()} unreadCount={1} />);

    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    expect(mockReadAllMutate).toHaveBeenCalledTimes(1);
  });

  // 개인 알림과 전체 알림은 id 를 따로 매기므로 같은 id 가 한 목록에 함께 올 수 있다(#1767).
  it('같은 id 의 개인·전체 알림이 함께 와도 key 가 겹치지 않고 둘 다 보인다', () => {
    setList([
      makeNotification({ source: 'PERSONAL', id: 7, title: '개인 알림' }),
      makeNotification({ source: 'BROADCAST', id: 7, title: '전체 공지 알림' }),
    ]);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<NotificationSheet open onOpenChange={vi.fn()} unreadCount={2} />);

    const errorText = consoleError.mock.calls.flat().map(String).join('\n');
    consoleError.mockRestore();
    expect(errorText).not.toContain('same key');
    expect(screen.getByRole('button', { name: /개인 알림/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /전체 공지 알림/ })).toBeInTheDocument();
  });

  it('알림이 없으면 빈 상태 문구를 보여준다', () => {
    setList([]);
    render(<NotificationSheet open onOpenChange={vi.fn()} unreadCount={0} />);
    expect(screen.getByText('새 알림이 없어요')).toBeInTheDocument();
  });

  it('닫힌 상태(open=false)면 패널 내용이 렌더되지 않는다', () => {
    render(<NotificationSheet open={false} onOpenChange={vi.fn()} unreadCount={1} />);
    expect(screen.queryByRole('heading', { name: '알림' })).not.toBeInTheDocument();
    expect(screen.queryByText('전체 알림 보기')).not.toBeInTheDocument();
  });
});

describe('NotificationSheet — 적던 내용이 있는 화면(이탈 가드)', () => {
  // 시트를 실제로 여닫는 상단바 자리 + 더러운 신청서. 시트·창의 히스토리 엔트리는 실제 backDismiss 가 쌓고 회수한다.
  function DirtyPageWithSheet() {
    const [open, setOpen] = useState(true);
    const { leaveDialog } = useUnsavedChangesGuard(true);
    return (
      <>
        <NotificationSheet open={open} onOpenChange={setOpen} unreadCount={1} />
        {leaveDialog}
      </>
    );
  }

  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
  }

  beforeEach(() => {
    mockReadMutate.mockClear();
    mockPush.mockClear();
    setList([makeNotification()]);
    // 위 묶음의 항목 클릭이 남긴 이동 예약(실 8s 타이머)이 시트 엔트리 회수를 건너뛰게 하지 않도록 비운다.
    clearNavigationPending();
    window.history.replaceState({ marker: 'page' }, '', '/me/club-registration');
  });
  afterEach(async () => {
    cleanup();
    clearNavigationPending();
    await settle();
  });

  it('항목을 누르면 이동하지 않고, 읽음 처리·시트 닫기(엔트리 회수) 뒤 이탈 확인을 연다 — 나가기를 고르면 그때 이동한다', async () => {
    let popCount = 0;
    const countPop = () => {
      popCount += 1;
    };
    window.addEventListener('popstate', countPop);
    const backSpy = vi.spyOn(window.history, 'back');
    render(<DirtyPageWithSheet />);

    fireEvent.click(screen.getByRole('button', { name: /가입 신청 도착/ }));
    expect(mockReadMutate).toHaveBeenCalledWith({ source: 'PERSONAL', id: 1, type: 'RECRUITMENT_OPENED' });
    expect(mockPush).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    window.removeEventListener('popstate', countPop);
    // 시트 엔트리는 회수됐다(이동이 없으니 회수를 건너뛰지 않는다) — 창은 그 뒤 페이지 엔트리 위에 쌓였다.
    expect(screen.queryByRole('dialog', { name: '알림' })).not.toBeInTheDocument();
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(popCount).toBe(1);
    expect(window.history.state).toMatchObject({ marker: 'page', __overlayId: expect.any(Number) });

    fireEvent.click(within(dialog).getByRole('button', { name: '나가기' }));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/manage/clubs/1/applicants');
  });

  it('지금 보고 있는 주소로 가는 알림은 묻지 않고 그대로 이동한다', () => {
    setList([makeNotification({ id: 3, type: 'CLUB_REGISTRATION_APPROVED', title: '동아리 등록이 승인됐어요', linkUrl: '/me/club-registration' })]);
    render(<DirtyPageWithSheet />);

    fireEvent.click(screen.getByRole('button', { name: /동아리 등록이 승인됐어요/ }));

    expect(mockPush).toHaveBeenCalledWith('/me/club-registration');
  });
});
