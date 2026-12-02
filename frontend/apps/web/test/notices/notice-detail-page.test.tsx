import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NoticeDetail, NoticeContentFormat } from '@duing/types';

// ExploreNav 는 notices/layout.tsx 소유라 상세 페이지 렌더에 포함되지 않는다(스텁 불필요).
vi.mock('../../app/notices/_components/NoticeContent', () => ({
  NoticeContent: ({ content }: { content: string }) => <div data-testid="notice-content">{content}</div>,
}));

// 광고 단위 탐침 — 실제 단위는 빌드 때 굳는 슬롯 환경변수가 있어야 그려진다(adsense-unit.test.tsx 가 본다).
vi.mock('@/app/_components/AdSenseUnit', () => ({
  AdSenseUnit: ({ placement }: { placement: string }) => <i data-testid="adsense-unit" data-placement={placement} />,
}));

const mockUseNoticeDetailQuery = vi.fn();
const mockUseNoticeListQuery = vi.fn();

vi.mock('@duing/hooks', async (importOriginal) => ({
  // 날짜 유틸(formatDateKst 등) 순수 함수는 실제 구현을 그대로 쓴다.
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useNoticeDetailQuery: (...args: unknown[]) => mockUseNoticeDetailQuery(...args),
  useNoticeListQuery: (...args: unknown[]) => mockUseNoticeListQuery(...args),
}));

const mockRouterReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useParams: () => ({ noticeId: '42' }),
  useRouter: () => ({ replace: mockRouterReplace, back: vi.fn(), push: vi.fn() }),
}));

import { NoticeDetailPage } from '../../app/notices/[noticeId]/_pages/NoticeDetailPage';

import { kstWallClock } from './kst-wall-clock';

const DEFAULT_CONTENT_FORMAT: NoticeContentFormat = 'MARKDOWN';

function makeDetail(overrides: Partial<NoticeDetail> = {}): NoticeDetail {
  return {
    id: 42,
    title: '공지 제목',
    summary: '공지 요약',
    content: '## 본문 내용\n\n상세 텍스트',
    contentFormat: DEFAULT_CONTENT_FORMAT,
    coverImageUrl: 'https://example.com/cover.jpg',
    linkUrl: null,
    category: 'GENERAL',
    tags: [],
    visibility: null,
    clubScopeRole: null,
    targetClubIds: null,
    notifyOnPublish: false,
    pinned: false,
    expiresAt: null,
    createdAt: '2026-05-01T00:00:00Z',
    updatedAt: '2026-05-01T00:00:00Z',
    owningClubId: null,
    clubName: null,
    eventInfo: null,
    ...overrides,
  };
}

function detailSuccess(detail: NoticeDetail) {
  return { data: detail, isLoading: false, isSuccess: true, isError: false, error: null };
}

function listSuccess(content: unknown[] = []) {
  return { data: { content, totalPages: 1, totalElements: content.length }, isLoading: false, isSuccess: true, isError: false, error: null };
}

describe('NoticeDetailPage — 수동 광고 단위는 서버가 넘긴 showAd 와 본문 분기에서만', () => {
  it('showAd 면 본문 아래에 소식 상세 단위를 그린다', () => {
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail()));
    mockUseNoticeListQuery.mockReturnValue(listSuccess());

    render(<NoticeDetailPage showAd />);

    expect(screen.getByTestId('adsense-unit')).toHaveAttribute('data-placement', 'noticeDetail');
    expect(
      screen.getByTestId('notice-content').compareDocumentPosition(screen.getByTestId('adsense-unit')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('showAd 가 없으면(동아리 공지 셸) 그리지 않는다', () => {
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail()));
    mockUseNoticeListQuery.mockReturnValue(listSuccess());

    render(<NoticeDetailPage />);

    expect(screen.queryByTestId('adsense-unit')).toBeNull();
  });

  it('showAd 여도 "볼 수 없음" 화면에는 그리지 않는다 — 시드 뒤 재요청이 404 로 바뀐 경우', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({
      data: makeDetail(),
      isLoading: false,
      isSuccess: false,
      isError: true,
      error: { status: 404 },
    });

    render(<NoticeDetailPage showAd />);

    expect(screen.getByRole('heading', { level: 1, name: '이 소식은 지금 볼 수 없어요' })).toBeInTheDocument();
    expect(screen.queryByTestId('adsense-unit')).toBeNull();
  });
});

describe('NoticeDetailPage (재설계)', () => {
  it('제목과 리드(summary)가 렌더링된다', () => {
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ title: '봄 축제 공지', summary: '봄 축제 일정 안내' })));
    mockUseNoticeListQuery.mockReturnValue(listSuccess());

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: /봄 축제 공지/ })).toBeInTheDocument();
    expect(screen.getByText('봄 축제 일정 안내')).toBeInTheDocument();
  });

  it('eventInfo 가 있으면 "한눈에 보기" 카드가, 없으면 "공지 정보" 카드가 보인다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());

    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({
      eventInfo: { startAt: '2026-09-25T10:00:00', endAt: '2026-09-27T18:00:00', location: '중앙광장', host: '학생자치회', audience: '재학생' },
    })));
    const withEvent = render(<NoticeDetailPage />);
    // 모바일 요약(NoticeEventSummary)·데스크탑 카드(NoticeEventCard)가 둘 다 DOM 에 있어(CSS 로만 분기) 2개씩.
    expect(screen.getAllByText('한눈에 보기').length).toBeGreaterThan(0);
    expect(screen.getAllByText('중앙광장').length).toBeGreaterThan(0);
    withEvent.unmount();

    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ eventInfo: null })));
    render(<NoticeDetailPage />);
    expect(screen.getByText('공지 정보')).toBeInTheDocument();
  });

  it('linkUrl 이 있으면 "원문 보기" 링크가 노출된다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ linkUrl: 'https://example.com' })));

    render(<NoticeDetailPage />);

    const link = screen.getByRole('link', { name: /원문 보기/ });
    expect(link).toHaveAttribute('href', 'https://example.com');
  });

  it('관련 공지가 있으면 같은 카테고리 다른 공지가 노출된다', () => {
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ id: 42, category: 'FAIR' })));
    mockUseNoticeListQuery.mockReturnValue(listSuccess([
      { id: 42, title: '자기 자신', category: 'FAIR', createdAt: '2026-05-02T00:00:00Z', summary: '', coverImageUrl: '', linkUrl: null, tags: [], pinned: false, expiresAt: null },
      { id: 99, title: '다른 박람회 공지', category: 'FAIR', createdAt: '2026-05-03T00:00:00Z', summary: '', coverImageUrl: '', linkUrl: null, tags: [], pinned: false, expiresAt: null },
    ]));

    render(<NoticeDetailPage />);

    expect(screen.getByText('다른 박람회 공지')).toBeInTheDocument();
    expect(screen.queryByText('자기 자신')).not.toBeInTheDocument();
  });

  it('expiresAt 이 과거이면 "마감된 공지" 배너가 보인다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    const pastDate = new Date(Date.now() - 86_400_000).toISOString();
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ expiresAt: pastDate })));

    render(<NoticeDetailPage />);

    expect(screen.getByText(/마감된 공지/)).toBeInTheDocument();
  });

  // expiresAt 은 오프셋 없는 KST 벽시계다 — new Date() 로 읽으면 UTC 환경(Vercel 서버·CI)에서 9시간 늦게 읽혀
  // 막 지난 마감을 아직 진행 중으로 본다.
  it('KST 벽시계로 막 지난 마감도 "마감된 공지" 배너를 보인다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ expiresAt: kstWallClock(-2 * 3_600_000) })));

    render(<NoticeDetailPage />);

    expect(screen.getByText(/마감된 공지/)).toBeInTheDocument();
  });

  // 목록으로 자동 리다이렉트하던 것을 제자리 "볼 수 없음" 화면으로 바꿨다 — 주소가 유지돼야
  // 사용자가 무슨 일이 일어났는지 알 수 있고, 뒤로가기가 리다이렉트에 삼켜지지 않는다.
  it('403 에러이면 리다이렉트 없이 "볼 수 없음" 화면을 제자리에 보여준다', () => {
    mockRouterReplace.mockReset();
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: true, error: { status: 403 } });

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: '이 소식은 지금 볼 수 없어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '소식 목록으로' })).toHaveAttribute('href', '/notices');
    expect(mockRouterReplace).not.toHaveBeenCalled();
  });

  // 서버가 "볼 수 없는 공지"를 미존재와 같은 404 로 답하도록 바뀌었다(열거 방지) — 403 과 404 의
  // 화면이 한 글자라도 달라지면 그 차이가 곧 존재 여부를 알려주므로 완전히 같은 화면이어야 한다.
  it('404 에러여도 403 과 똑같은 "볼 수 없음" 화면을 보여준다', () => {
    mockRouterReplace.mockReset();
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: true, error: { status: 404 } });

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: '이 소식은 지금 볼 수 없어요' })).toBeInTheDocument();
    expect(screen.getByText('삭제됐거나 볼 수 없는 소식이에요.')).toBeInTheDocument();
    expect(mockRouterReplace).not.toHaveBeenCalled();
  });

  // 403·404 가 아닌 실패(네트워크·5xx)는 "볼 수 없음" 이 아니라 기존 오류 문구로 남는다.
  it('500 에러는 "볼 수 없음" 이 아니라 오류 문구로 남는다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: true, error: { status: 500 } });

    render(<NoticeDetailPage />);

    expect(screen.getByText('공지를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: '이 소식은 지금 볼 수 없어요' })).not.toBeInTheDocument();
  });

  // ISR 시드(updatedAt 0) 때문에 마운트 재요청이 항상 나가고, 재요청이 실패해도 TanStack Query 는 data 를 남긴 채
  // error 가 된다 — 서버가 그린 본문을 오류 문구로 지우면 백엔드 순단·오프라인 때 이미 보이던 소식이 사라진다.
  it('데이터가 있으면 재요청이 500 으로 실패해도 본문을 그대로 보여준다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: makeDetail({ title: '봄 축제 공지' }), isLoading: false, isSuccess: false, isError: true, error: { status: 500 } });

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: /봄 축제 공지/ })).toBeInTheDocument();
    expect(screen.queryByText(/공지를 불러오지 못했습니다/)).not.toBeInTheDocument();
  });

  // 백엔드는 이 경로에 403 을 주지 않는다(볼 수 없으면 404) — 데이터가 있는데 온 403 은 WAF·엣지 차단 같은 일시 장애다.
  it('데이터가 있으면 재요청 403 은 "볼 수 없음" 으로 바꾸지 않는다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: makeDetail({ title: '봄 축제 공지' }), isLoading: false, isSuccess: false, isError: true, error: { status: 403 } });

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: /봄 축제 공지/ })).toBeInTheDocument();
    expect(screen.queryByText('이 소식은 지금 볼 수 없어요')).not.toBeInTheDocument();
  });

  // 404 는 ISR 시드 뒤 삭제·비공개 전환이다 — 데이터가 있어도 재요청 결과대로 "볼 수 없음" 으로 바뀐다.
  it('데이터가 있어도 재요청 404 면 "볼 수 없음" 화면으로 바꾼다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: makeDetail({ title: '봄 축제 공지' }), isLoading: false, isSuccess: false, isError: true, error: { status: 404 } });

    render(<NoticeDetailPage />);

    expect(screen.getByRole('heading', { level: 1, name: '이 소식은 지금 볼 수 없어요' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: /봄 축제 공지/ })).not.toBeInTheDocument();
  });

  it('startAt 이 null 이어도 크래시 없이 "종료 일시까지" 로 렌더한다(prod 공지 14 재현)', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({
      linkUrl: 'https://forms.example.com/apply',
      eventInfo: { startAt: null, endAt: '2026-09-16T23:59:00', location: null, host: null, audience: null },
    })));

    render(<NoticeDetailPage />);

    // 모바일 요약 + 데스크탑 카드 + 모바일 하단 바가 같은 문구를 쓴다.
    expect(screen.getAllByText('9.16(수) 23:59까지')).toHaveLength(3);
    expect(screen.queryByText(/일시적인 오류/)).not.toBeInTheDocument();
  });

  it('로딩을 거쳐 성공하면 본문에 enter-content 를 걸고, 이미 보이던 상단 바와 하단 고정 링크 바는 그 밖에 둔다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue({ data: undefined, isLoading: true, isSuccess: false, isError: false, error: null });
    const { container, rerender } = render(<NoticeDetailPage />);

    const skeleton = screen.getByRole('status', { name: '공지 불러오는 중' });
    expect(skeleton.parentElement).toHaveClass('delayed-show');
    // 둘 다 animation 축약이라 같은 요소면 delayed-show 가 펄스를 지운다.
    expect(skeleton).not.toHaveClass('delayed-show');

    // 링크 바는 외부 링크가 있는 이벤트 공지에만 렌더된다 — 둘 다 채워 바를 띄운다.
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({
      title: '봄 축제 공지',
      linkUrl: 'https://forms.example.com/apply',
      eventInfo: { startAt: '2026-09-25T10:00:00', endAt: '2026-09-27T18:00:00', location: '중앙광장', host: '학생자치회', audience: '재학생' },
    })));
    rerender(<NoticeDetailPage />);

    // 제목 머리(LCP 요소)는 연출 밖, 본문은 안 — 첫 화면 LCP 가 투명도 0 에 붙잡히지 않게.
    expect(screen.getByRole('heading', { level: 1, name: /봄 축제 공지/ }).closest('.enter-content')).toBeNull();
    expect(screen.getByTestId('notice-content').closest('.enter-content')).not.toBeNull();
    expect(screen.getByRole('button', { name: '뒤로' }).closest('.enter-content')).toBeNull();
    const linkBar = container.querySelector('[data-bottom-bar]');
    expect(linkBar).not.toBeNull();
    expect(linkBar?.closest('.enter-content')).toBeNull();
  });

  it('처음부터 성공이어도(시드·캐시) 앞으로 들어온 마운트면 본문에 enter-content 를 건다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ title: '봄 축제 공지' })));
    render(<NoticeDetailPage />);

    expect(screen.getByTestId('notice-content').closest('.enter-content')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: /봄 축제 공지/ }).closest('.enter-content')).toBeNull();
    expect(screen.getByRole('button', { name: '뒤로' }).closest('.enter-content')).toBeNull();
  });

  it('뒤로·앞으로 가기로 그려지는 마운트(마커)는 enter-content 를 걸지 않는다', () => {
    document.documentElement.setAttribute('data-back-navigation', '');
    try {
      mockUseNoticeListQuery.mockReturnValue(listSuccess());
      mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ title: '봄 축제 공지' })));
      render(<NoticeDetailPage />);

      expect(screen.getByTestId('notice-content').closest('.enter-content')).toBeNull();
    } finally {
      document.documentElement.removeAttribute('data-back-navigation');
    }
  });

  it('표지(포스터)도 연출 밖이고, 옆 카드(aside)는 본문과 함께 떠오른다', () => {
    mockUseNoticeListQuery.mockReturnValue(listSuccess());
    mockUseNoticeDetailQuery.mockReturnValue(detailSuccess(makeDetail({ title: '봄 축제 공지', coverImageUrl: 'https://example.com/cover.jpg' })));
    const { container } = render(<NoticeDetailPage />);

    const poster = container.querySelector('img[src*="cover.jpg"]');
    expect(poster).not.toBeNull();
    expect(poster?.closest('.enter-content')).toBeNull();
    expect(container.querySelector('aside')?.classList.contains('enter-content')).toBe(true);
  });
});
