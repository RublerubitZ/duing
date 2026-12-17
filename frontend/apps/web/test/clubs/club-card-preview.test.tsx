import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Club } from '../../app/clubs/_lib/clubs';
import { ClubCard } from '../../app/clubs/_components/ClubCard';

// next-view-transitions 의 Link 는 test/setup.ts 에서 전역 모킹된다(→ anchor).
const previewClub: Club = {
  id: 0,
  name: '두잉 코딩',
  tagline: '코드로 함께 성장해요',
  cat: '학술',
  scope: '중앙',
  division: '학술',
  department: null,
  college: null,
  color: '#1F4A36',
  logoUrl: null,
  activeRecruitment: null,
};

describe('ClubCard — 미리보기 모드(preview)', () => {
  it('링크·버튼 없이 카드 내용만 그린다 — 누를 곳·프리페치할 링크가 없다', () => {
    const { container } = render(<ClubCard club={previewClub} preview />);
    expect(container.querySelector('a')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('heading', { name: '두잉 코딩' })).toBeInTheDocument();
    expect(screen.getByText('코드로 함께 성장해요')).toBeInTheDocument();
    expect(screen.getByText('학술분과')).toBeInTheDocument();
    expect(screen.getByText('모집 없음')).toBeInTheDocument();
  });

  it('카드 래퍼는 같은 모양이지만 누를 수 있어 보이는 커서·hover 그림자를 빼고 둔다', () => {
    const { container } = render(<ClubCard club={previewClub} preview />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.tagName).toBe('DIV');
    expect(wrapper).toHaveClass('rounded-[18px]', 'bg-paper', 'p-[18px]');
    expect(wrapper).not.toHaveClass('cursor-pointer');
    expect(wrapper).not.toHaveClass('hover:shadow-2');
  });

  it('하트는 보조기술에서 숨긴 장식으로만 남는다', () => {
    const { container } = render(<ClubCard club={previewClub} preview />);
    const heartIcon = container.querySelector('svg path[d^="M20.84"]');
    expect(heartIcon?.closest('span[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByLabelText('찜 추가')).toBeNull();
  });

  it('로고에 공유요소 전환 이름을 달지 않는다 — 신청서의 id 0 이 다른 화면 전환과 겹치지 않게', () => {
    render(<ClubCard club={previewClub} preview />);
    const logoBox = screen.getByLabelText('두잉 코딩 로고');
    expect(logoBox.style.getPropertyValue('view-transition-name')).toBe('');
  });

  it('preview 를 넘기지 않으면 지금처럼 상세 링크와 찜 버튼을 그린다', () => {
    render(<ClubCard club={{ ...previewClub, id: 7 }} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/clubs/7');
    expect(screen.getByRole('button', { name: '찜 추가' })).toBeInTheDocument();
  });
});
