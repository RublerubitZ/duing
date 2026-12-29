import { describe, it, expect, beforeAll, afterAll, afterEach, onTestFinished, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { AdminClubMember, ClubDetail } from '@duing/types';
import { collegeDisplayName } from '@/app/_lib/college';

import { AdminClubDetailPage } from '@/app/admin/clubs/[clubId]/_pages/AdminClubDetailPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

// ClubInfoForm 이 이탈 가드(useUnsavedChangesGuard)를 쓰면서 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const CLUB_DETAIL: ClubDetail = {
  id: 1,
  name: '두잉동아리',
  category: 'ACADEMIC',
  division: '1',
  college: null,
  department: null,
  logoUrl: null,
  status: 'ACTIVE',
  tags: ['개발'],
  tagline: '함께 성장',
  centralClub: true,
  description: '기존 소개',
  coverUrl: null,
  snsLinks: [],
  faqs: [],
  leaderId: 10,
  leaderName: '회장',
  photos: [],
  foundedYear: 2018,
  cohortNumber: 10,
  location: '학생회관 405호',
  contactPhone: null,
  contactVisibility: 'PUBLIC',
  activityFrequency: 1,
  activeDays: [],
  membershipFeeAmount: null,
  feeCycle: 'NONE',
  feeNote: null,
  highlights: [],
  projects: [],
  useGeneration: false,
  activeRecruitment: null,
};

const MEMBERS: AdminClubMember[] = Array.from({ length: 25 }, (_, index) => ({
  memberId: index + 1,
  name: index === 0 ? '홍길동' : `회원${index + 1}`,
  studentId: `2023${String(1000 + index).padStart(4, '0')}`,
  major: index === 0 ? '컴퓨터공학과' : '전자공학과',
  college: 'IT_ENGINEERING',
  grade: 'FRESHMAN',
  role: index === 0 ? 'LEADER' : index < 3 ? 'OFFICER' : 'MEMBER',
}));

// 신청 자료 요청 수 — null·404 를 다시 묻지 않는지 본다.
let registrationRequestCount = 0;
const server = setupServer(
  http.get('*/admin/clubs/1', () =>
    HttpResponse.json({ ok: true, data: CLUB_DETAIL, message: null }),
  ),
  http.get('*/admin/clubs/1/members', () =>
    HttpResponse.json({ ok: true, data: MEMBERS, message: null }),
  ),
  // 총동연이 직접 만든 동아리 — 학생 신청이 아니라 200 + null 이다(섹션을 그리지 않는다).
  http.get('*/admin/clubs/1/registration', () => {
    registrationRequestCount += 1;
    return HttpResponse.json({ ok: true, data: null, message: null });
  }),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
  // retryDelay 0 — 신청 자료 훅은 자체 재시도 정책(404 제외 1회)을 쓴다. 기다림 없이 재시도 여부만 보게 한다.
  // (전역 retry: false 는 쿼리별 retry 가 덮는다.)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
      </ApiClientProvider>
    );
  }
  return render(
    <Wrapper>
      <AdminClubDetailPage clubId={1} />
    </Wrapper>,
  );
}

describe('AdminClubDetailPage', () => {
  it('회원 행에 단과대·전공을 표시하고 총 회원 수를 보여준다', async () => {
    renderPage();
    expect(await screen.findByText('홍길동')).toBeInTheDocument();
    expect(screen.getByText(/회원 25명/)).toBeInTheDocument();
    expect(screen.getByText(/컴퓨터공학과/)).toBeInTheDocument();
    // 25명 모두 동일 단과대(IT_ENGINEERING) 픽스처라 첫 페이지 20행이 같은 라벨을 공유한다.
    // 단일 매칭을 가정한 getByText 는 다중 매칭으로 던지므로 "라벨이 노출되는지"만 확인한다.
    expect(
      screen.getAllByText(new RegExp(collegeDisplayName('IT_ENGINEERING'))).length,
    ).toBeGreaterThan(0);
  });

  it('가입 링크 화면으로 건너뛰는 링크가 이력 링크 옆에 있다', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: /가입 링크/ })).toHaveAttribute(
      'href',
      '/admin/clubs/1/join-codes',
    );
  });

  it('회장이 있어도 강제 교체 카드가 현재 회장과 함께 노출된다', async () => {
    renderPage();
    expect(await screen.findByText(/회장 강제 교체 — 현재 회장 홍길동/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /강제 교체/ })).toBeInTheDocument();
  });

  it('25명이면 페이지네이션이 나타나고 첫 페이지엔 20명만 보인다', async () => {
    renderPage();
    await screen.findByText('홍길동');
    // 21번째 회원은 2페이지 → 첫 페이지에 없음
    expect(screen.queryByText('회원21')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2' })).toBeInTheDocument();
  });

  it('회원 목록을 넘기면 화면 맨 위가 아니라 회원 섹션의 위로 간다 — 상세 안 섹션이다', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    onTestFinished(() => scrollTo.mockRestore());
    renderPage();
    await screen.findByText('홍길동');
    const memberPager = screen.getByRole('navigation', { name: '회원 목록 페이지' });
    const memberSection = memberPager.closest<HTMLElement>('[data-pagination-anchor]');
    expect(memberSection).not.toBeNull();
    if (memberSection === null) return;
    memberSection.getBoundingClientRect = () => new DOMRect(0, -640, 900, 1200);
    const scrollIntoView = vi.fn();
    memberSection.scrollIntoView = scrollIntoView;

    await userEvent.setup().click(within(memberPager).getByRole('button', { name: '2' }));

    expect(await screen.findByText('회원21')).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('이름·학번·전공으로 검색하면 결과가 필터링된다', async () => {
    renderPage();
    await screen.findByText('홍길동');
    await userEvent.type(screen.getByLabelText('회원 검색'), '홍길');
    await waitFor(() => {
      expect(screen.getByText('홍길동')).toBeInTheDocument();
      expect(screen.queryByText('회원5')).not.toBeInTheDocument();
    });
  });

  it('전공(major)과 학번(studentId)으로도 검색된다', async () => {
    renderPage();
    await screen.findByText('홍길동');

    const searchInput = screen.getByLabelText('회원 검색');
    // 전공 경로: 0번 회원만 컴퓨터공학과
    await userEvent.type(searchInput, '컴퓨터공학');
    await waitFor(() => {
      expect(screen.getByText('홍길동')).toBeInTheDocument();
      expect(screen.queryByText('회원5')).not.toBeInTheDocument();
    });

    // 학번 경로: index 5(=회원6)만 20231005
    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, '20231005');
    await waitFor(() => {
      expect(screen.getByText('회원6')).toBeInTheDocument();
      expect(screen.queryByText('홍길동')).not.toBeInTheDocument();
    });
  });

  it('검색 결과가 없으면 Empty 문구를 보여준다', async () => {
    renderPage();
    await screen.findByText('홍길동');
    await userEvent.type(screen.getByLabelText('회원 검색'), '존재하지않는이름');
    expect(await screen.findByText('검색 결과가 없습니다.')).toBeInTheDocument();
  });

  it('설명이 Tiptap HTML 이면 원시 태그 대신 리치 서식으로 렌더한다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () =>
        HttpResponse.json({
          ok: true,
          data: { ...CLUB_DETAIL, description: '<p>안녕 <strong>리치</strong> 소개</p>' },
          message: null,
        }),
      ),
    );
    renderPage();
    await screen.findByText('홍길동');
    // <strong> 로 파싱돼 렌더된다 — 원시 <p>/<strong> 문자열은 노출되지 않는다.
    expect(screen.getByText('리치').tagName).toBe('STRONG');
    expect(screen.queryByText(/소개에 이미지가 있어/)).toBeNull();
    expect(screen.queryByText((content) => content.includes('<strong>'))).toBeNull();
  });

  it('설명 속 외부 이미지는 그리지 않는다 — 승인 전 학생이 적은 주소로 총동연 브라우저가 요청을 보내지 않게', async () => {
    server.use(
      http.get('*/admin/clubs/1', () =>
        HttpResponse.json({
          ok: true,
          data: { ...CLUB_DETAIL, description: '<p>이미지 앞<img src="https://evil.example.com/x.png" alt="추적">뒤</p>' },
          message: null,
        }),
      ),
    );
    renderPage();
    expect(await screen.findByText('이미지 앞뒤')).toBeInTheDocument();
    expect(document.querySelector('img[src*="evil.example.com"]')).toBeNull();
    expect(screen.getByText(/소개에 이미지가 있어/)).toBeInTheDocument();
  });

  it('예전에 # 를 붙여 저장한 태그도 # 하나로 보여준다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () =>
        HttpResponse.json({ ok: true, data: { ...CLUB_DETAIL, tags: ['#밴드'] }, message: null }),
      ),
    );
    renderPage();
    await screen.findByText('홍길동');
    expect(screen.getByText('#밴드')).toBeInTheDocument();
    expect(screen.queryByText('##밴드')).toBeNull();
  });

  it('설명이 레거시 plain 이면 pre-wrap 텍스트로 그대로 보여준다', async () => {
    renderPage();
    await screen.findByText('홍길동');
    const description = screen.getByText('기존 소개');
    expect(description.tagName).toBe('DIV');
    expect(description).toHaveClass('whitespace-pre-wrap');
  });

  // 총동연(admin)은 잠금 필드(동아리명 등)까지 수정할 수 있다 — mode="admin" 배선 검증.
  it('수정 버튼으로 편집 모드에 진입해 동아리명을 저장하면 변경 payload 로 PATCH 되고 편집 모드가 닫힌다', async () => {
    let patchBody: unknown = null;
    server.use(
      http.patch('*/admin/clubs/1', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          ok: true,
          data: { ...CLUB_DETAIL, name: '두잉 리브랜드' },
          message: null,
        });
      }),
    );
    renderPage();
    await screen.findByText('홍길동');

    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    const nameInput = await screen.findByLabelText('동아리명');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '두잉 리브랜드');
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(patchBody).toEqual({ name: '두잉 리브랜드' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '수정' })).toBeInTheDocument(),
    );
  });

  it('기본 정보를 수정하고 돌아와도 회장 지정 카드에 적던 사유가 남는다', async () => {
    renderPage();
    const reason = await screen.findByPlaceholderText(/사유를 입력하세요/);
    await userEvent.type(reason, '연락이 안 됨');

    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    await screen.findByLabelText('동아리명');
    expect(reason).not.toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByLabelText('동아리명')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(/사유를 입력하세요/)).toHaveValue('연락이 안 됨');
    expect(reason).toBeVisible();
  });

  it('기본 정보를 저장한 뒤 회원 목록을 다시 받지 못해도 회장 지정 카드에 적던 사유가 남는다', async () => {
    server.use(
      http.patch('*/admin/clubs/1', () =>
        HttpResponse.json({ ok: true, data: { ...CLUB_DETAIL, name: '두잉 리브랜드' }, message: null }),
      ),
    );
    renderPage();
    await userEvent.type(await screen.findByPlaceholderText(/사유를 입력하세요/), '연락이 안 됨');
    server.use(
      http.get('*/admin/clubs/1/members', () =>
        HttpResponse.json({ ok: false, data: null, message: '주입한 실패' }, { status: 403 }),
      ),
    );

    await userEvent.click(screen.getByRole('button', { name: '수정' }));
    const nameInput = await screen.findByLabelText('동아리명');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '두잉 리브랜드');
    await userEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('회원 목록을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/사유를 입력하세요/)).toHaveValue('연락이 안 됨');
  });

  it('학생 신청이 아니면(신청 자료 200 + null) 신청 자료 섹션 없이 지금 상세 그대로다', async () => {
    registrationRequestCount = 0;
    renderPage();
    await screen.findByText('홍길동');
    await waitFor(() => expect(registrationRequestCount).toBe(1));

    expect(screen.getByRole('heading', { name: '기본 정보' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '신청 자료' })).not.toBeInTheDocument();
    expect(screen.queryByText('신청 자료를 불러오지 못했습니다.')).not.toBeInTheDocument();
  });

  it('신청 자료가 404(옛 백엔드·삭제된 동아리)여도 섹션·오류 문구 없이 지금 상세 그대로이고, 다시 묻지 않는다', async () => {
    registrationRequestCount = 0;
    server.use(
      http.get('*/admin/clubs/1/registration', () => {
        registrationRequestCount += 1;
        return HttpResponse.json({ ok: false, data: null, message: '동아리를 찾을 수 없습니다.' }, { status: 404 });
      }),
    );
    renderPage();
    await screen.findByText('홍길동');
    await waitFor(() => expect(registrationRequestCount).toBe(1));

    expect(screen.queryByRole('heading', { name: '신청 자료' })).not.toBeInTheDocument();
    expect(screen.queryByText('신청 자료를 불러오지 못했습니다.')).not.toBeInTheDocument();
    expect(registrationRequestCount).toBe(1);
  });
});
