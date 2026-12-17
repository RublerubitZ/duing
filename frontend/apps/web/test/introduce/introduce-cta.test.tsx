import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// 스크롤 등장 모션은 이 검증과 무관하다(jsdom 에는 IntersectionObserver 가 없다) — 그대로 감싸기만 한다.
vi.mock('@/app/introduce/_components/motion/Reveal', () => ({
  Reveal: ({ children, className }: { children: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { Cta } from '@/app/introduce/_components/sections/Cta';

describe('서비스 소개 마무리 CTA', () => {
  it('버튼 줄 아래에 동아리 등록 신청 텍스트 링크가 있고, 기존 두 버튼은 그대로다', () => {
    render(<Cta />);

    expect(screen.getByRole('link', { name: '우리 동아리 등록 신청' })).toHaveAttribute('href', '/me/club-registration');
    expect(screen.getByRole('link', { name: /지금 시작하기/ })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: '동아리 둘러보기' })).toHaveAttribute('href', '/clubs');
  });
});
