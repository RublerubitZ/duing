import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ClubHeroActivity } from '@duing/types';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
// TanStack 내부는 건드리지 않고 커스텀 훅만 부분 mock(레포 관례) — importOriginal 로 나머지 export 유지.
const mockUseClubHeroActivitiesQuery = vi.fn();
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useClubHeroActivitiesQuery: (...args: unknown[]) => mockUseClubHeroActivitiesQuery(...args),
}));

/* ── 테스트 대상 ───────────────────────────────────────────── */
import { ClubDetailHeroActivities } from '@/app/clubs/[clubId]/_components/ClubDetailHeroActivities';

type HeroQueryState = {
  data: ClubHeroActivity[] | undefined;
  isLoading: boolean;
  isError: boolean;
  dataUpdatedAt: number;
};

function mockHeroQuery(state: HeroQueryState) {
  mockUseClubHeroActivitiesQuery.mockReturnValue(state);
}

const make = (id: number, order: number): ClubHeroActivity => ({
  id,
  clubPhotoId: id,
  storageKey: `k${id}.jpg`,
  caption: null,
  width: null,
  height: null,
  title: `활동${id}`,
  description: `설명${id}`,
  displayOrder: order,
});

describe('ClubDetailHeroActivities', () => {
  beforeEach(() => {
    mockUseClubHeroActivitiesQuery.mockReset();
  });

  it('로딩 중에는 섹션 자리에 스켈레톤만 보인다(delayed-show)', () => {
    mockHeroQuery({ data: undefined, isLoading: true, isError: false, dataUpdatedAt: 0 });
    render(<ClubDetailHeroActivities clubId={1} />);
    const skeleton = screen.getByRole('status', { name: '대표 활동 불러오는 중' });
    expect(skeleton.parentElement).toHaveClass('delayed-show');
    // 둘 다 animation 축약이라 같은 요소면 delayed-show 가 펄스를 지운다(#1463).
    expect(skeleton).toHaveClass('animate-pulse');
    expect(skeleton).not.toHaveClass('delayed-show');
    expect(screen.queryByText('대표 활동')).not.toBeInTheDocument();
  });

  it('0개면 섹션을 렌더하지 않는다', () => {
    mockHeroQuery({ data: [], isLoading: false, isError: false, dataUpdatedAt: 0 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('에러면 조용히 미렌더(랜딩 강등)', () => {
    mockHeroQuery({ data: undefined, isLoading: false, isError: true, dataUpdatedAt: 0 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('데이터가 있으면 헤더 고정 문구 + 벤토·스와이프 래퍼를 렌더하고, 카드 클릭 시 라이트박스에 제목·설명이 뜬다', () => {
    mockHeroQuery({ data: [make(1, 1), make(2, 2)], isLoading: false, isError: false, dataUpdatedAt: 1_000 });
    render(<ClubDetailHeroActivities clubId={1} />);
    expect(screen.getByText('대표 활동')).toBeInTheDocument();
    expect(screen.getByText('동아리의 다양한 활동과 분위기를 만나보세요.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: '활동1 자세히 보기' })[0]!);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('활동1')).toBeInTheDocument();
    expect(within(dialog).getByText('설명1')).toBeInTheDocument();
  });

  it('카드는 줄인 사진으로, 크게 보기는 원본으로 받는다 — PC·모바일 카드가 같은 주소라 한 번만 내려받는다', () => {
    const storageKey = 'https://files.duings.com/photos/a.jpg';
    const resizedUrl = `/_next/image?url=${encodeURIComponent(storageKey)}&w=1080&q=75`;
    mockHeroQuery({ data: [{ ...make(1, 1), storageKey }], isLoading: false, isError: false, dataUpdatedAt: 1_000 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    expect([...container.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual([resizedUrl, resizedUrl]);

    fireEvent.click(screen.getAllByRole('button', { name: '활동1 자세히 보기' })[0]!);

    const largePhoto = within(screen.getByRole('dialog')).getByRole('img');
    expect(largePhoto).toHaveAttribute('src', storageKey);
    expect(largePhoto.style.backgroundImage).toContain(resizedUrl);
  });

  it('로딩을 거쳐 데이터가 오면 섹션에 enter-content 를 건다', () => {
    mockHeroQuery({ data: undefined, isLoading: true, isError: false, dataUpdatedAt: 0 });
    const { rerender } = render(<ClubDetailHeroActivities clubId={1} />);

    mockHeroQuery({ data: [make(1, 1), make(2, 2)], isLoading: false, isError: false, dataUpdatedAt: 1_000 });
    rerender(<ClubDetailHeroActivities clubId={1} />);

    expect(screen.getByRole('heading', { name: '대표 활동' }).closest('section')).toHaveClass('enter-content');
  });

  it('처음부터 데이터가 있으면(캐시 재방문) enter-content 를 걸지 않는다', () => {
    mockHeroQuery({ data: [make(1, 1), make(2, 2)], isLoading: false, isError: false, dataUpdatedAt: 1_000 });
    render(<ClubDetailHeroActivities clubId={1} />);

    expect(screen.getByRole('heading', { name: '대표 활동' }).closest('section')).not.toHaveClass('enter-content');
  });

  it('시드(dataUpdatedAt 0)로 그리는 동안은 카드 틀·제목만 있고 이미지는 받지 않는다', () => {
    mockHeroQuery({ data: [make(1, 1), make(2, 2)], isLoading: false, isError: false, dataUpdatedAt: 0 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    expect(screen.getAllByText('활동1').length).toBeGreaterThan(0);
    expect(container.querySelector('img')).toBeNull();
  });

  it('재요청이 끝나 신선해지면(dataUpdatedAt > 0) 이미지를 붙인다', () => {
    mockHeroQuery({ data: [make(1, 1)], isLoading: false, isError: false, dataUpdatedAt: 1_000 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    // 2장 = 카드 1개 × 두 레이아웃: 벤토(PC)와 스와이프(모바일)는 CSS(md:)로만 갈려 둘 다 DOM 에 있다.
    expect(container.querySelectorAll('img[src="k1.jpg"]')).toHaveLength(2);
  });

  it('시드 뒤 재요청이 실패하면(isError) 시드 URL 로 이미지를 붙인다', () => {
    mockHeroQuery({ data: [make(1, 1)], isLoading: false, isError: true, dataUpdatedAt: 0 });
    const { container } = render(<ClubDetailHeroActivities clubId={1} />);
    expect(container.querySelectorAll('img[src="k1.jpg"]')).toHaveLength(2);
  });
});
