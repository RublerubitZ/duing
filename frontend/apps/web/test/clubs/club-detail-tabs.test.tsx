import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { ClubDetail, ClubPhoto, MyClubMembership, ClubHeroActivity } from '@duing/types';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
// ClubDetailTabs 가 소개 탭 안에서 ClubDetailHeroActivities(→ useClubHeroActivitiesQuery)를
// 마운트하므로, TanStack 내부는 건드리지 않고 커스텀 훅만 부분 mock 한다(레포 관례).
const mockUseClubHeroActivitiesQuery = vi.fn();
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useClubHeroActivitiesQuery: (...args: unknown[]) => mockUseClubHeroActivitiesQuery(...args),
}));

import { ClubDetailTabs } from '../../app/clubs/[clubId]/_components/ClubDetailTabs';

// a 가 b 앞에 오면 true (DOCUMENT_POSITION_FOLLOWING = 4).
function isBefore(first: Element, second: Element): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

function makeHero(id: number, displayOrder: number): ClubHeroActivity {
  return {
    id,
    clubPhotoId: id * 10,
    storageKey: `key/${id}.jpg`,
    caption: null,
    width: null,
    height: null,
    title: `히어로${id}`,
    description: `설명${id}`,
    displayOrder,
  };
}

const photo: ClubPhoto = {
  id: 1,
  storageKey: 'photos/1.jpg',
  caption: null,
  width: null,
  height: null,
  displayOrder: 0,
};

const memberMembership: MyClubMembership = {
  role: 'MEMBER',
  joinedAt: '2026-01-01T00:00:00Z',
  permissions: {
    canPostNotice: false,
    canEditNotice: false,
    canDeleteNotice: false,
    canPostEvent: false,
    canEditEvent: false,
    canDeleteEvent: false,
  },
};

const baseClub: ClubDetail = {
  id: 1,
  name: 'X',
  category: 'ACADEMIC',
  division: null,
  college: null,
  department: null,
  logoUrl: null,
  status: 'ACTIVE',
  tags: [],
  centralClub: false,
  description: null,
  coverUrl: null,
  snsLinks: [],
  faqs: [],
  leaderId: null,
  leaderName: null,
  photos: [],
  foundedYear: null,
  cohortNumber: null,
  location: null,
  contactPhone: null,
  contactVisibility: 'PUBLIC',
  activityFrequency: null,
  activeDays: [],
  membershipFeeAmount: null,
  feeCycle: 'NONE',
  feeNote: null,
  tagline: null,
  highlights: [],
  projects: [],
  useGeneration: false,
  activeRecruitment: null,
};

describe('ClubDetailTabs', () => {
  beforeEach(() => {
    mockUseClubHeroActivitiesQuery.mockReset();
    // 기본은 hero 0개 — 대부분 케이스는 대표 활동 섹션이 조용히 미렌더된다.
    mockUseClubHeroActivitiesQuery.mockReturnValue({ data: [], isLoading: false, isError: false });
  });

  it('데이터가 하나도 없으면 컨테이너 자체를 렌더링하지 않는다 (null 반환)', () => {
    const { container } = render(<ClubDetailTabs club={baseClub} photos={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('tags·tagline 만 있으면 소개 탭이 노출되지 않는다 (태그는 히어로 담당, 한줄 소개는 탐색 전용)', () => {
    const { container } = render(
      <ClubDetailTabs
        club={{ ...baseClub, tags: ['AI'], tagline: '한줄 소개' }}
        photos={[]}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('description 만 있으면 소개 탭 1개만 노출', () => {
    render(
      <ClubDetailTabs
        club={{ ...baseClub, description: '본문' }}
        photos={[]}
      />,
    );
    expect(screen.getByRole('tab', { name: '소개' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '활동' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Q&A' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '동아리 상세정보' })).toBeNull();
  });

  it('faqs 만 있으면 Q&A 탭이 첫 활성 탭이 되고 콘텐츠가 보인다', () => {
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          faqs: [{ question: '회비?', answer: '학기당 3만원', order: 0 }],
        }}
        photos={[]}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Q&A' })).toBeInTheDocument();
    expect(screen.getByText(/Q\. 회비/)).toBeInTheDocument();
  });

  it('탭 4개가 모두 있으면 4개 모두 노출', () => {
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          description: '본문',
          activityFrequency: 2,
          activeDays: ['WEDNESDAY'],
          faqs: [{ question: 'q', answer: 'a', order: 0 }],
          foundedYear: 2020,
        }}
        photos={[]}
      />,
    );
    expect(screen.getByRole('tab', { name: '소개' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '활동' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Q&A' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '동아리 상세정보' })).toBeInTheDocument();

    // 첫 탭(소개)이 기본 활성이고, 활성 패널 1개만 노출된다
    expect(screen.getByRole('tab', { name: '소개' })).toHaveAttribute('data-state', 'active');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('다른 상세정보가 없어도 회비 안내문이 있으면 동아리 상세정보 탭이 노출된다', () => {
    render(<ClubDetailTabs club={{ ...baseClub, feeNote: '신규회원 안내' }} photos={[]} />);
    expect(screen.getByRole('tab', { name: '동아리 상세정보' })).toBeInTheDocument();
  });

  it('membership 이 없으면 소식 탭을 노출하지 않는다', () => {
    render(<ClubDetailTabs club={{ ...baseClub, description: '본문' }} photos={[]} />);
    expect(screen.getByRole('tab', { name: '소개' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '동아리 소식' })).toBeNull();
    // 옛 공지/일정 탭은 소식으로 통합되어 더 이상 존재하지 않는다
    expect(screen.queryByRole('tab', { name: '공지' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '일정' })).toBeNull();
  });

  it('projects 만 있어도 소개 탭이 노출되고 그 안에 "이런 활동을 해요"가 렌더된다', () => {
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          description: null,
          highlights: [],
          projects: [{ icon: 'CODE', title: '해커톤', subtitle: null }],
          faqs: [{ question: 'q', answer: 'a', order: 0 }],
        }}
        photos={[]}
        membership={null}
      />,
    );
    // 주요 프로젝트(랜딩 섹션)를 소개 탭 안으로 되돌렸다 — projects 만 있어도 소개 탭이 첫 활성 탭.
    expect(screen.getByRole('tab', { name: '소개' })).toHaveAttribute('data-state', 'active');
    const introPanel = screen.getByRole('tabpanel');
    expect(within(introPanel).getByRole('heading', { name: '이런 활동을 해요' })).toBeInTheDocument();
    expect(within(introPanel).getByText('해커톤')).toBeInTheDocument();
  });

  it('소개 탭에 옛 About 의 "주요 프로젝트" 섹션 문자열은 렌더되지 않는다', () => {
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          description: '본문',
          projects: [{ icon: 'CODE', title: '해커톤', subtitle: '2박 3일' }],
        }}
        photos={[]}
      />,
    );
    expect(screen.getByRole('tab', { name: '소개' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('본문')).toBeInTheDocument();
    // projects 는 "이런 활동을 해요" 카드로 노출 — 옛 About 의 "주요 프로젝트" 섹션 헤딩은 부재.
    expect(screen.queryByText('주요 프로젝트')).not.toBeInTheDocument();
  });

  it('소개 탭 안 순서: 대표 활동 → 이런 활동을 해요 → 소개글', () => {
    mockUseClubHeroActivitiesQuery.mockReturnValue({
      data: [makeHero(1, 1)],
      isLoading: false,
      isError: false,
      dataUpdatedAt: 1_000,
    });
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          description: '소개 본문',
          projects: [{ icon: 'CODE', title: '해커톤', subtitle: null }],
        }}
        photos={[]}
      />,
    );
    const introPanel = screen.getByRole('tabpanel');
    const heroHeading = within(introPanel).getByRole('heading', { name: '대표 활동' });
    const introHeading = within(introPanel).getByRole('heading', { name: '이런 활동을 해요' });
    const aboutText = within(introPanel).getByText('소개 본문');

    expect(isBefore(heroHeading, introHeading)).toBe(true);
    expect(isBefore(introHeading, aboutText)).toBe(true);
  });

  it('활성 트리거 안에만 인디케이터가 1개 있고, 탭을 바꾸면 따라 이동한다', async () => {
    render(
      <ClubDetailTabs
        club={{
          ...baseClub,
          description: '본문',
          faqs: [{ question: 'q', answer: 'a', order: 0 }],
        }}
        photos={[]}
      />,
    );
    const introTab = screen.getByRole('tab', { name: '소개' });
    const qnaTab = screen.getByRole('tab', { name: 'Q&A' });

    // 스트립 전체에 인디케이터는 항상 1개 — 활성 트리거 안에만 렌더된다.
    expect(document.querySelectorAll('[data-tab-indicator]')).toHaveLength(1);
    expect(introTab.querySelector('[data-tab-indicator]')).not.toBeNull();
    expect(qnaTab.querySelector('[data-tab-indicator]')).toBeNull();

    // controlled 전환 회귀 가드 — 클릭으로 활성 탭과 인디케이터가 함께 옮겨간다.
    await userEvent.click(qnaTab);
    expect(qnaTab).toHaveAttribute('data-state', 'active');
    expect(document.querySelectorAll('[data-tab-indicator]')).toHaveLength(1);
    expect(qnaTab.querySelector('[data-tab-indicator]')).not.toBeNull();
    expect(introTab.querySelector('[data-tab-indicator]')).toBeNull();
  });

  // jsdom 은 크기를 재지 못한다 — 26px 폭 탭을 간격(20px) 안에서 좌우 10px 씩 넓힌 클래스를 잠근다(26+10×2=46).
  it('모바일에서 탭의 누르는 영역만 좌우로 넓히고, 양 끝 탭의 넓힌 영역이 스크롤 래퍼에 잘리지 않는다', () => {
    render(
      <ClubDetailTabs
        club={{ ...baseClub, description: '본문', faqs: [{ question: 'q', answer: 'a', order: 0 }] }}
        photos={[]}
      />,
    );
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab).toHaveClass('px-0', 'max-md:before:absolute', 'max-md:before:inset-y-0', 'max-md:before:-inset-x-2.5', "max-md:before:content-['']");
    }
    const tabList = screen.getByRole('tablist');
    expect(tabList).toHaveClass('gap-5', 'md:gap-8');
    expect(tabList.parentElement).toHaveClass('overflow-x-auto', 'max-md:-mx-2.5', 'max-md:px-2.5');
  });

  it('탭을 누르면 그 탭을 스크롤 영역 안으로 들이고, 첫 렌더에서는 스크롤하지 않는다', async () => {
    // jsdom 에는 scrollIntoView 가 없다 — 테스트 동안만 두고 원래대로 되돌린다.
    const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
    const scrollIntoView = vi.fn((_options?: boolean | ScrollIntoViewOptions) => {});
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      render(
        <ClubDetailTabs
          club={{ ...baseClub, description: '본문', faqs: [{ question: 'q', answer: 'a', order: 0 }] }}
          photos={[]}
        />,
      );
      expect(scrollIntoView).not.toHaveBeenCalled();

      const qnaTab = screen.getByRole('tab', { name: 'Q&A' });
      await userEvent.click(qnaTab);

      expect(qnaTab).toHaveAttribute('data-state', 'active');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      expect(scrollIntoView.mock.contexts[0]).toBe(qnaTab);
    } finally {
      if (originalScrollIntoView === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
      else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
    }
  });

  it('탭이 뒤늦게 생겨도(사진 도착) 활성 탭과 패널이 비지 않는다', () => {
    // controlled 전환 회귀 가드 — 첫 렌더에 탭이 하나도 없던 동아리에 활동 탭만 늦게 붙는 경우,
    // 저장된 선택값('intro')이 목록에 없으면 활성 트리거도 패널도 없는 빈 화면이 된다.
    const { rerender } = render(<ClubDetailTabs club={baseClub} photos={[]} />);

    rerender(<ClubDetailTabs club={baseClub} photos={[photo]} />);
    const activityTab = screen.getByRole('tab', { name: '활동' });
    expect(activityTab).toHaveAttribute('data-state', 'active');
    expect(activityTab.querySelector('[data-tab-indicator]')).not.toBeNull();
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('가입한 멤버에게는 소식 탭을 추가로 노출한다', () => {
    render(
      <ClubDetailTabs
        club={{ ...baseClub, description: '본문' }}
        photos={[]}
        membership={memberMembership}
      />,
    );
    // 기본 활성 탭은 여전히 소개 — 소식은 트리거만 노출(비활성 콘텐츠는 마운트되지 않음)
    expect(screen.getByRole('tab', { name: '소개' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '동아리 소식' })).toBeInTheDocument();
    // 공지·일정은 소식 하나로 통합됐다
    expect(screen.queryByRole('tab', { name: '공지' })).toBeNull();
    expect(screen.queryByRole('tab', { name: '일정' })).toBeNull();
  });

  it('introFooter 는 소개 탭에서만 보이고, 다른 탭으로 가도 다시 마운트되지 않는다(광고를 새로 요청하지 않게)', async () => {
    render(
      <ClubDetailTabs
        club={{ ...baseClub, description: '본문', faqs: [{ question: '질문', answer: '답', order: 0 }] }}
        photos={[]}
        introFooter={<p data-testid="intro-footer">광고 자리</p>}
      />,
    );
    const footer = screen.getByTestId('intro-footer');
    expect(footer).toBeVisible();

    await userEvent.click(screen.getByRole('tab', { name: 'Q&A' }));

    expect(screen.getByTestId('intro-footer')).toBe(footer);
    expect(footer).not.toBeVisible();
  });
});
