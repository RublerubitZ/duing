import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ConsoleMobileHeader,
  type ConsoleHeaderTab,
  type ConsoleMobileHeaderProps,
} from '@/app/_components/ConsoleMobileHeader';
import { toRoute } from '@/app/_lib/route';

vi.mock('@/app/_components/NotificationBell', () => ({
  NotificationBell: ({ onDark }: { onDark?: boolean }) => <button type="button">{onDark ? '진한 알림' : '밝은 알림'}</button>,
}));

// jsdom 에는 IntersectionObserver 가 없다 — 지금 관찰 중인 요소와 콜백을 직접 다룬다.
let observed: { target: Element; notify: (visible: boolean) => void }[] = [];

beforeEach(() => {
  observed = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private readonly onChange: (entries: { isIntersecting: boolean }[]) => void) {}
      observe(target: Element) {
        observed.push({ target, notify: (visible) => this.onChange([{ isIntersecting: !visible }, { isIntersecting: visible }]) });
      }
      disconnect() {
        observed = [];
      }
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

const TABS: ConsoleHeaderTab[] = [
  { href: toRoute('/manage/clubs/1/members'), label: '부원', active: true },
  { href: toRoute('/manage/clubs/1/fees'), label: '회비', active: false, count: 3 },
];

const baseProps: ConsoleMobileHeaderProps = {
  tone: 'operator',
  logo: '두',
  owner: '두잉 동아리',
  title: '부원 관리',
  menuLabel: '메뉴 열기',
  onOpenMenu: () => undefined,
};

const bar = () => {
  const row = screen.getByRole('button', { name: '메뉴 열기' }).parentElement;
  if (!row) throw new Error('한 줄이 없다');
  return within(row);
};

describe('ConsoleMobileHeader', () => {
  it('메뉴 화면은 큰 제목을 아래에 두고, 그 제목이 가려지는 동안만 한 줄에 화면 이름을 보인다', () => {
    render(<ConsoleMobileHeader {...baseProps} expanded />);
    expect(bar().getByText('두잉 동아리')).toBeInTheDocument();
    expect(bar().queryByText('부원 관리')).not.toBeInTheDocument();
    expect(screen.getAllByText('부원 관리')).toHaveLength(1);

    act(() => observed[0]?.notify(false));
    // 바로 아래에 같은 이름이 있으므로 한 줄 쪽은 읽지 않는다.
    expect(bar().getByText('부원 관리')).toHaveAttribute('aria-hidden', 'true');

    act(() => observed[0]?.notify(true));
    expect(bar().queryByText('부원 관리')).not.toBeInTheDocument();
  });

  it('상세 화면은 처음부터 한 줄에 화면 이름과 뒤로가 있고 큰 제목은 없다', () => {
    render(<ConsoleMobileHeader {...baseProps} title="모집 상세" backHref={toRoute('/manage/clubs/1/recruitments')} />);
    expect(bar().getByText('모집 상세')).not.toHaveAttribute('aria-hidden');
    expect(bar().getByRole('link', { name: '뒤로' })).toHaveAttribute('href', '/manage/clubs/1/recruitments');
    expect(screen.getAllByText('모집 상세')).toHaveLength(1);
    expect(observed).toHaveLength(0);
  });

  it('상세에서 메뉴 화면으로 옮긴 뒤에도 접히고, 돌아가면 처음 상태로 되돌린다', () => {
    const { rerender } = render(<ConsoleMobileHeader {...baseProps} title="모집 상세" />);
    rerender(<ConsoleMobileHeader {...baseProps} expanded />);
    expect(bar().queryByText('부원 관리')).not.toBeInTheDocument();
    act(() => observed[0]?.notify(false));
    expect(bar().getByText('부원 관리')).toBeInTheDocument();

    rerender(<ConsoleMobileHeader {...baseProps} title="모집 상세" />);
    rerender(<ConsoleMobileHeader {...baseProps} title="회비 관리" expanded />);
    expect(bar().queryByText('회비 관리')).not.toBeInTheDocument();
  });

  it('이동 탭은 지금 화면과 처리 대기 건수를 알린다', () => {
    render(<ConsoleMobileHeader {...baseProps} expanded tabs={TABS} tabsLabel="운영" />);
    const tabs = within(screen.getByRole('navigation', { name: '운영 화면 이동' }));
    expect(tabs.getByRole('link', { name: '부원' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: /^회비\s*3\s*건 처리 대기$/ })).not.toHaveAttribute('aria-current');
  });

  it('건수가 늦게 붙어 탭이 밀려도 지금 탭을 다시 보이는 자리로 당긴다', () => {
    const offsetLeft = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(100);
    const withoutCount = TABS.map((tab) => ({ ...tab, count: undefined }));
    const { rerender } = render(<ConsoleMobileHeader {...baseProps} expanded tabs={withoutCount} tabsLabel="운영" />);
    const strip = screen.getByRole('navigation', { name: '운영 화면 이동' });
    expect(strip.scrollLeft).toBe(100);

    offsetLeft.mockReturnValue(130);
    rerender(<ConsoleMobileHeader {...baseProps} expanded tabs={TABS} tabsLabel="운영" />);
    expect(strip.scrollLeft).toBe(130);
    offsetLeft.mockRestore();
  });

  it('탭이 하나뿐이거나 큰 제목이 없는 화면이면 탭 줄을 두지 않는다', () => {
    const { rerender } = render(<ConsoleMobileHeader {...baseProps} expanded tabs={TABS.slice(0, 1)} tabsLabel="설정" />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    rerender(<ConsoleMobileHeader {...baseProps} tabs={TABS} tabsLabel="운영" />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('경로 표에 없는 화면은 소속만 보이고 뒤로는 없다', () => {
    render(<ConsoleMobileHeader {...baseProps} title={undefined} />);
    expect(bar().getByText('두잉 동아리')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '뒤로' })).not.toBeInTheDocument();
  });

  it('한 줄과 펼친 영역은 형제이고 둘 다 모바일 화면에서만 보인다', () => {
    const { container } = render(<ConsoleMobileHeader {...baseProps} expanded tabs={TABS} tabsLabel="운영" />);
    // 상자 하나로 묶이면 sticky 한 줄이 함께 올라간다.
    expect(container.children).toHaveLength(2);
    for (const block of container.children) expect(block).toHaveClass('no-print', 'md:hidden');
    expect(container.children[0]).toHaveClass('sticky', 'top-0');
  });

  it('메뉴 버튼을 누르면 메뉴를 연다', async () => {
    const onOpenMenu = vi.fn();
    render(<ConsoleMobileHeader {...baseProps} onOpenMenu={onOpenMenu} />);
    await userEvent.click(screen.getByRole('button', { name: '메뉴 열기' }));
    expect(onOpenMenu).toHaveBeenCalledOnce();
  });

  it('알림은 운영진의 진한 바탕에서만 밝은 색으로 바꾼다', () => {
    const { rerender } = render(<ConsoleMobileHeader {...baseProps} />);
    expect(screen.getByRole('button', { name: '진한 알림' })).toBeInTheDocument();
    rerender(<ConsoleMobileHeader {...baseProps} tone="admin" />);
    expect(screen.getByRole('button', { name: '밝은 알림' })).toBeInTheDocument();
  });
});
