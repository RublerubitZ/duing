import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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
vi.mock('@/components/duing/BrandMark', () => ({ BrandMark: () => <span>두잉</span> }));

import { HomeFooter } from '../../app/_components/HomeFooter';

describe('HomeFooter — 모바일 간소 푸터', () => {
  it('모바일(md:hidden) 푸터에 서비스 소개·이용약관 링크가 노출된다', () => {
    render(<HomeFooter />);

    // 모바일 간소 푸터(md:hidden)와 데스크탑 풀 푸터(md:block)가 함께 마운트되므로,
    // md:hidden 푸터 안쪽의 링크만 골라 모바일 동선을 검증한다.
    const mobileFooter = screen
      .getAllByRole('contentinfo')
      .find((footer) => footer.classList.contains('md:hidden'));
    expect(mobileFooter).toBeDefined();
    if (!mobileFooter) return;

    const introLink = within(mobileFooter).getByRole('link', { name: '서비스 소개' });
    expect(introLink).toHaveAttribute('href', '/introduce');
    expect(
      within(mobileFooter).getByRole('link', { name: '이용약관 및 개인정보 처리방침' }),
    ).toHaveAttribute('href', '/terms');
  });

  it('모바일 푸터 링크 7개는 누르는 높이 44px(min-h-11)를 갖고, 순서는 소개 → 가이드 → 약관 → FAQ → 문의 → 카카오 → 메일이다', () => {
    render(<HomeFooter />);
    const mobileFooter = screen
      .getAllByRole('contentinfo')
      .find((footer) => footer.classList.contains('md:hidden'));
    if (!mobileFooter) throw new Error('모바일 푸터가 없다');

    const links = within(mobileFooter).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      '서비스 소개',
      '이용 가이드',
      '이용약관 및 개인정보 처리방침',
      '자주 묻는 질문',
      '1:1 문의',
      '두잉팀 카카오 문의',
      'duing.official@gmail.com',
    ]);
    links.forEach((link) => expect(link).toHaveClass('min-h-11'));
  });

  it('모바일 푸터에도 FAQ·1:1 문의·카카오 문의 링크가 있다', () => {
    render(<HomeFooter />);

    const mobileFooter = screen
      .getAllByRole('contentinfo')
      .find((footer) => footer.classList.contains('md:hidden'));
    expect(mobileFooter).toBeDefined();
    if (!mobileFooter) return;

    expect(within(mobileFooter).getByRole('link', { name: '자주 묻는 질문' })).toHaveAttribute(
      'href',
      '/faq',
    );
    expect(within(mobileFooter).getByRole('link', { name: '1:1 문의' })).toHaveAttribute(
      'href',
      '/me/inquiries/new',
    );
    expect(within(mobileFooter).getByRole('link', { name: '두잉팀 카카오 문의' })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(within(mobileFooter).getByRole('link', { name: '두잉팀 카카오 문의' })).toHaveAttribute(
      'href',
      'https://open.kakao.com/o/s6JruOzi',
    );
    expect(within(mobileFooter).getByRole('link', { name: 'duing.official@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:duing.official@gmail.com',
    );
  });
});

describe('HomeFooter — 데스크탑 풀 푸터', () => {
  function desktopFooter() {
    const footer = screen
      .getAllByRole('contentinfo')
      .find((el) => el.classList.contains('md:block'));
    expect(footer).toBeDefined();
    return footer as HTMLElement;
  }

  it('서비스 컬럼은 상단바·하단 탭과 같은 목록(동아리·시설·일정·소식)을 갖는다', () => {
    render(<HomeFooter />);
    const footer = desktopFooter();

    expect(within(footer).getByRole('link', { name: '동아리 탐색' })).toHaveAttribute('href', '/clubs');
    expect(within(footer).getByRole('link', { name: '시설' })).toHaveAttribute('href', '/facilities');
    expect(within(footer).getByRole('link', { name: '일정' })).toHaveAttribute('href', '/calendar');
    expect(within(footer).getByRole('link', { name: '소식' })).toHaveAttribute('href', '/notices');
  });

  it('"우리 동아리도 신청하고 싶어요" 는 동아리 등록 신청 화면으로 가는 링크다(예전 안내 토스트 버튼 아님)', () => {
    render(<HomeFooter />);
    const footer = desktopFooter();

    expect(within(footer).getByRole('link', { name: '우리 동아리도 신청하고 싶어요' })).toHaveAttribute(
      'href',
      '/me/club-registration',
    );
    expect(within(footer).queryByRole('button', { name: '우리 동아리도 신청하고 싶어요' })).not.toBeInTheDocument();
  });
});

describe('HomeFooter — 이용 가이드', () => {
  it('모바일·데스크탑 푸터 모두 이용 가이드 첫 글로 가는 링크가 있다', () => {
    render(<HomeFooter />);

    const footers = screen.getAllByRole('contentinfo');
    expect(footers).toHaveLength(2);
    footers.forEach((footer) => {
      expect(within(footer).getByRole('link', { name: '이용 가이드' })).toHaveAttribute('href', '/notices/23');
      // 자리: '서비스 소개' 바로 다음 링크다.
      const linkNames = within(footer)
        .getAllByRole('link')
        .map((link) => link.textContent?.trim() ?? '');
      expect(linkNames[linkNames.indexOf('서비스 소개') + 1]).toBe('이용 가이드');
    });
  });
});
