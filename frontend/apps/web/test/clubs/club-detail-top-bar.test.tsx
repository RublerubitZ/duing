import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ClubDetailTopBar } from '../../app/clubs/[clubId]/_components/ClubDetailTopBar';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
// 찜 버튼은 useSeededAuthStatus 로 스토어를 직접 구독한다(useSyncExternalStore) — 셀렉터 호출만
// 흉내 내면 subscribe/getState 가 없어 렌더가 터진다.
vi.mock('@duing/stores', () => {
  const state = { status: 'unauthenticated' };
  return {
    useAuthStore: Object.assign((selector: (s: typeof state) => unknown) => selector(state), {
      subscribe: () => () => {},
      getState: () => state,
      getInitialState: () => state,
    }),
  };
});
vi.mock('@duing/hooks', () => ({
  useFavoriteIdsQuery: () => ({ data: [] }),
  useFavoriteToggleMutation: () => ({ mutate: vi.fn(), isPending: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

describe('ClubDetailTopBar — 모바일 상단 액션바', () => {
  it('뒤로 · 찜 · 공유 버튼을 노출한다', () => {
    render(<ClubDetailTopBar clubId={1} />);
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '찜 추가' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '공유' })).toBeInTheDocument();
  });

  // jsdom 은 크기를 재지 못한다 — 보이는 36px 은 그대로 두고 가상 요소로 사방 4px 넓힌 클래스를 잠근다(36+4×2=44).
  it.each(['뒤로', '찜 추가', '공유'])('%s 버튼은 보이는 크기 36px 을 유지한 채 누르는 영역만 44px 로 넓힌다', (name) => {
    render(<ClubDetailTopBar clubId={1} />);
    const button = screen.getByRole('button', { name });
    expect(button).toHaveClass('h-9', 'w-9', 'rounded-full');
    expect(button).toHaveClass('relative', 'before:absolute', 'before:-inset-1', "before:content-['']");
  });

  it('찜·공유 사이 간격은 8px 이다 — 양쪽으로 4px 씩 넓힌 영역이 겹치지 않는 최소값', () => {
    render(<ClubDetailTopBar clubId={1} />);
    expect(screen.getByRole('button', { name: '공유' }).parentElement).toHaveClass('gap-2');
  });
});
