import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUsePathname = vi.fn();
const mockUseSelectedLayoutSegment = vi.fn<() => string | null>(() => null);
vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
  useSelectedLayoutSegment: () => mockUseSelectedLayoutSegment(),
}));

import { BottomNav } from '../../app/_components/BottomNav';

describe('BottomNav', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockUseSelectedLayoutSegment.mockReturnValue(null);
  });

  it('공개 탭 영역(/clubs)에서 5탭(홈·동아리·일정·시설·소식·MY)이 노출되고 동아리가 활성이다', () => {
    mockUsePathname.mockReturnValue('/clubs');
    render(<BottomNav />);

    expect(screen.getByRole('navigation', { name: '주요 메뉴' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(5);
    expect(screen.getByRole('link', { name: '소식' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '공지' })).not.toBeInTheDocument();
    // 시설은 독립 탭에서 빠지고 '일정·시설' 한 탭으로 묶였다.
    expect(screen.queryByRole('link', { name: '시설' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '일정·시설' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'MY' })).toHaveAttribute('href', '/me');
    expect(screen.getByRole('link', { name: '동아리' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '홈' })).not.toHaveAttribute('aria-current');
  });

  it('시설 목록(/facilities)에서는 일정·시설 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/facilities');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '일정·시설' })).toHaveAttribute('aria-current', 'page');
  });

  it('일정(/calendar)도 같은 일정·시설 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/calendar');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '일정·시설' })).toHaveAttribute('aria-current', 'page');
  });

  it('행사 목록(/events)도 일정·시설 탭이 활성이고, 행사 상세(/events/5)는 탭바를 숨긴다', () => {
    mockUsePathname.mockReturnValue('/events');
    const { unmount } = render(<BottomNav />);
    expect(screen.getByRole('link', { name: '일정·시설' })).toHaveAttribute('aria-current', 'page');
    unmount();

    mockUsePathname.mockReturnValue('/events/5');
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('홈(/)에서는 홈 탭이 정확히 활성이다', () => {
    mockUsePathname.mockReturnValue('/');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '홈' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '동아리' })).not.toHaveAttribute('aria-current');
  });

  // Vercel ISR 재생성 중에는 usePathname 이 공개 경로가 아니라 내부 페이지 경로(/index)를 준다.
  // 정규화가 없으면 matchTabHref 가 null 을 돌려 탭바가 빠진 HTML 이 캐시되고, 브라우저 첫 렌더와
  // 갈려 홈에서 매 로드 React #418 이 났다(2026-08-10 프로덕션 실측).
  it('ISR 재생성 경로(/index)도 홈으로 접혀 탭바가 유지된다', () => {
    mockUsePathname.mockReturnValue('/index');
    render(<BottomNav />);
    expect(screen.getByRole('navigation', { name: '주요 메뉴' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '홈' })).toHaveAttribute('aria-current', 'page');
  });

  it('동아리 상세(/clubs/123)는 자체 하단 지원 바를 쓰므로 탭바를 미노출한다', () => {
    mockUsePathname.mockReturnValue('/clubs/123');
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('상세 단독 경로만 숨기고 하위 경로(/clubs/123/sub)는 동아리가 활성이다', () => {
    mockUsePathname.mockReturnValue('/clubs/123/sub');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '동아리' })).toHaveAttribute('aria-current', 'page');
  });

  it('공지 상세(/notices/123)도 자체 상단 액션바를 쓰므로 탭바를 미노출한다', () => {
    mockUsePathname.mockReturnValue('/notices/123');
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('공지 목록(/notices)에서는 정보 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/notices');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('aria-current', 'page');
  });

  it('마이페이지(/me)에서는 탭바가 노출되고 MY 가 활성이다', () => {
    mockUsePathname.mockReturnValue('/me');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: 'MY' })).toHaveAttribute('aria-current', 'page');
  });

  it('개인영역 하위(/me/fees)에서도 탭바가 노출되고 MY 가 활성이다', () => {
    mockUsePathname.mockReturnValue('/me/fees');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: 'MY' })).toHaveAttribute('aria-current', 'page');
  });

  it('인쇄용 영수증(/me/fees/9/receipt)에는 탭바를 두지 않는다', () => {
    mockUsePathname.mockReturnValue('/me/fees/9/receipt');
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('동아리 등록 신청(/me/club-registration)에는 탭바를 두지 않는다 — 아래 고정 진행 바와 겹친다', () => {
    mockUsePathname.mockReturnValue('/me/club-registration');
    const { container } = render(<BottomNav />);
    expect(container.firstChild).toBeNull();
  });

  it('서비스 소개(/introduce)는 정보 섹션이라 탭바가 노출되고 정보 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/introduce');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('aria-current', 'page');
  });

  it('자주 묻는 질문(/faq)은 정보 섹션이라 탭바가 노출되고 정보 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/faq');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('aria-current', 'page');
  });

  // 종 아이콘으로만 들어오는 화면이라 탭바까지 빠지면 모바일에서 되돌아갈 길이 없다 — 개인영역으로 접는다.
  // /notices 접두 오매칭(소식 활성)을 막는 기존 계약도 함께 지킨다.
  it('알림(/notifications)은 개인영역으로 접혀 5탭이 노출되고 MY 가 활성이다', () => {
    mockUsePathname.mockReturnValue('/notifications');
    render(<BottomNav />);
    expect(screen.getAllByRole('link')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'MY' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '소식' })).not.toHaveAttribute('aria-current');
  });

  it('운영정책(/terms)도 정보 섹션이라 탭바가 노출되고 정보 탭이 활성이다', () => {
    mockUsePathname.mockReturnValue('/terms');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('aria-current', 'page');
  });

  it('정보 탭은 마지막 방문 허브 경로로 이동한다', () => {
    window.localStorage.setItem('duing:info-last-path', '/terms');
    mockUsePathname.mockReturnValue('/clubs');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('href', '/terms');
  });

  it('방문 이력이 없으면 정보 탭은 /notices 로 이동한다', () => {
    mockUsePathname.mockReturnValue('/clubs');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('href', '/notices');
  });

  it('허브 페이지에서 정보 탭은 직전 허브가 아니라 현재 페이지로 이동한다', () => {
    window.localStorage.setItem('duing:info-last-path', '/terms');
    mockUsePathname.mockReturnValue('/faq');
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: '소식' })).toHaveAttribute('href', '/faq');
  });

  // 같은 탭이 활성/비활성에서 서로 다른 아이콘(아웃라인 ↔ 채움)을 그려야 한다.
  // 한쪽 변형만 쓰도록 되돌리면 두 마크업이 같아져 실패한다.
  it('활성 탭은 채움 아이콘을, 비활성 탭은 아웃라인 아이콘을 그린다', () => {
    const homeIconMarkup = () =>
      screen.getByRole('link', { name: '홈' }).querySelector('svg')?.innerHTML;

    mockUsePathname.mockReturnValue('/clubs');
    const { unmount } = render(<BottomNav />);
    const outlineHome = homeIconMarkup();
    unmount();

    mockUsePathname.mockReturnValue('/');
    render(<BottomNav />);
    const filledHome = homeIconMarkup();

    expect(outlineHome).toBeTruthy();
    expect(filledHome).toBeTruthy();
    expect(filledHome).not.toBe(outlineHome);
  });

  it('전역 404 렌더에서는 탭 경로 주소(/me/no-such)여도 탭바를 그리지 않는다 — 서버 프리렌더와 같게', () => {
    mockUsePathname.mockReturnValue('/me/no-such');
    mockUseSelectedLayoutSegment.mockReturnValue('/_not-found');
    const { container } = render(<BottomNav />);
    expect(container).toBeEmptyDOMElement();
  });
});
