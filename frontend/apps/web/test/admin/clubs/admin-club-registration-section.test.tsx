import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { AdminClubMember, AdminClubRegistration, ClubDetail, ClubRegistrationMemberInput } from '@duing/types';

import { AdminClubDetailPage } from '@/app/admin/clubs/[clubId]/_pages/AdminClubDetailPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

// ClubInfoForm 이 이탈 가드(useUnsavedChangesGuard)로 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const PENDING_CLUB: ClubDetail = {
  id: 1,
  name: '새싹코딩',
  category: 'ACADEMIC',
  division: '학술',
  college: null,
  department: null,
  logoUrl: null,
  status: 'PENDING_APPROVAL',
  tags: [],
  tagline: '함께 코딩해요',
  centralClub: true,
  description: '일반 텍스트 소개',
  coverUrl: null,
  snsLinks: [],
  faqs: [],
  leaderId: 10,
  leaderName: '이신청',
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
  highlights: [],
  projects: [],
  useGeneration: false,
  activeRecruitment: null,
};

const CLUB_MEMBERS: AdminClubMember[] = [
  { memberId: 1, name: '운영회장', studentId: '20239999', major: '경영학과', college: 'IT_ENGINEERING', grade: 'FRESHMAN', role: 'LEADER' },
];

const ROSTER: ClubRegistrationMemberInput[] = Array.from({ length: 25 }, (_, index) => ({
  name: index === 0 ? '이신청' : `명단${index + 1}`,
  studentId: `2024${String(index + 1).padStart(4, '0')}`,
  department: '컴퓨터공학과',
  phone: `010-2000-${String(index + 1).padStart(4, '0')}`,
  officerRole: index === 0 ? 'LEADER' : index === 1 ? 'VICE_LEADER' : index === 2 ? 'TREASURER' : null,
}));

const REGISTRATION: AdminClubRegistration = {
  registrationId: 31,
  clubId: 1,
  requester: { id: 10, name: '이신청', studentId: '20240001' },
  centralClub: true,
  memberCount: 25,
  minMembersRequired: 25,
  members: ROSTER,
  advisor: { name: '김교수', department: '컴퓨터공학과' },
  detailsUnavailable: false,
  purged: false,
  advisorConsentConfirmed: true,
  bylawsText: '제1조 <b>목적</b>\n제2조 회원의 자격',
  bylawsCoversMembership: true,
  bylawsCoversOfficers: true,
  bylawsCoversFinance: false,
  requirementChecks: [
    { key: 'MEMBERS', result: 'MET' },
    { key: 'OFFICERS', result: 'MET' },
    { key: 'ADVISOR', result: 'MET' },
    { key: 'BYLAWS', result: 'NOT_MET' },
  ],
  consentedAt: '2026-12-28T01:00:00Z',
  reviewedAt: null,
  purgedAt: null,
  purgeScheduledAt: null,
};

const clubResponse = (club: ClubDetail) => HttpResponse.json({ ok: true, data: club, message: null });
const registrationResponse = (registration: AdminClubRegistration) =>
  HttpResponse.json({ ok: true, data: registration, message: null });

const server = setupServer(
  http.get('*/admin/clubs/1', () => clubResponse(PENDING_CLUB)),
  http.get('*/admin/clubs/1/members', () => HttpResponse.json({ ok: true, data: CLUB_MEMBERS, message: null })),
  http.get('*/admin/clubs/1/registration', () => registrationResponse(REGISTRATION)),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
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
  // queryClient 도 돌려준다 — 다시 받기가 끝났는지(isFetching) 보거나 테스트에서 무효화할 때 쓴다.
  return {
    ...render(
      <Wrapper>
        <AdminClubDetailPage clubId={1} />
      </Wrapper>,
    ),
    queryClient,
  };
}

const findSection = () => screen.findByRole('region', { name: '신청 자료' });

describe('AdminClubDetailPage — 학생 등록 신청 자료(읽기)', () => {
  it('심사 중 학생 신청은 기본 정보 위에 신청 한 줄·요건 점검 행·임원·지도교수 상자·카드 미리보기·명단 표를 펼쳐 보인다', async () => {
    renderPage();
    const section = await findSection();
    const inSection = within(section);

    // 페이지 제목 옆 '학생 신청' 배지와, 섹션 제목 줄의 구분 · 신청 일시 · 신청자 한 줄.
    expect(screen.getByText('학생 신청')).toBeInTheDocument();
    expect(inSection.getByText('중앙동아리로 신청 · 2026.12.28 10:00 · 이신청(20240001)')).toBeInTheDocument();
    // 요건 점검 — 행 4개(왼쪽 요건·신청 값, 오른쪽 결과).
    const checkRows = within(inSection.getByRole('list', { name: '요건 점검' })).getAllByRole('listitem');
    expect(checkRows).toHaveLength(4);
    expect(checkRows[0]).toHaveTextContent('회원 25명 이상 · 25명');
    expect(checkRows[0]).toHaveTextContent(/✓ 충족$/);
    expect(checkRows[1]).toHaveTextContent('회장 · 부회장 · 총무 각 1명');
    expect(checkRows[2]).toHaveTextContent('지도교수 승낙');
    expect(checkRows[3]).toHaveTextContent('회칙 필수 3항목');
    expect(checkRows[3]).toHaveTextContent(/미충족$/);
    // 임원·지도교수 4칸 상자.
    const officers = inSection.getByRole('group', { name: '임원·지도교수' });
    expect(within(officers).getByText('이신청')).toBeInTheDocument();
    expect(within(officers).getByText('명단2')).toBeInTheDocument();
    expect(within(officers).getByText('명단3')).toBeInTheDocument();
    expect(within(officers).getByText('김교수')).toBeInTheDocument();
    expect(within(officers).getByText('컴퓨터공학과 · 승낙 확인')).toBeInTheDocument();
    // 동의 시각·처리 시각 — 심사 전에는 처리 시각이 아직 없다.
    expect(inSection.getByText('2026.12.28 10:00')).toBeInTheDocument();
    expect(inSection.getByText('심사 전')).toBeInTheDocument();
    // 카드 미리보기 — 탐색 카드 모양이지만 링크·찜 버튼이 없다(FE-1 preview).
    expect(inSection.getByText('승인되면 탐색 화면에 이렇게 보여요')).toBeInTheDocument();
    expect(section.querySelector('a[href="/clubs/1"]')).toBeNull();
    // 명단 표 — 머리글 1줄 + 25명.
    const roster = inSection.getByRole('table', { name: '신청 명단' });
    expect(within(roster).getAllByRole('row')).toHaveLength(26);
    // 표 상자는 세로로 스크롤된다 — 안에 포커스 받을 요소가 없으니 상자 자체가 키보드 포커스를 받고 이름을 가진다.
    const rosterScrollArea = inSection.getByRole('region', { name: '신청 명단 25명' });
    expect(rosterScrollArea).toHaveAttribute('tabindex', '0');
    expect(rosterScrollArea).toContainElement(roster);
    expect(within(roster).getByText('부회장')).toBeInTheDocument();
    expect(inSection.getByText('· 최소 25명')).toBeInTheDocument();
    expect(
      inSection.getByText('명단 복사는 탭으로 나눠 복사해요 — 스프레드시트에 바로 붙일 수 있어요.'),
    ).toBeInTheDocument();
    // 맨 위 — 기본 정보 섹션보다 앞에 있다.
    const basicInfoHeading = screen.getByRole('heading', { name: '기본 정보' });
    expect(section.compareDocumentPosition(basicInfoHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('명단 복사는 탭으로 나눈 머리글·회원 줄을 클립보드에 쓴다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage();
    const section = await findSection();

    fireEvent.click(within(section).getByRole('button', { name: '명단 복사' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copiedLines = String(writeText.mock.calls[0]?.[0]).split('\n');
    expect(copiedLines[0]).toBe('번호\t이름\t학번\t학과\t전화번호\t임원');
    expect(copiedLines[1]).toBe('1\t이신청\t20240001\t컴퓨터공학과\t010-2000-0001\t회장');
    expect(copiedLines).toHaveLength(26);
  });

  it('회칙 본문은 HTML 로 해석하지 않고 줄바꿈을 살린 글자 그대로 보이며, 짧으면 자르지 않고 "전체 보기"도 없다', async () => {
    renderPage();
    const section = await findSection();

    const bylaws = within(section).getByText(/제1조 <b>목적<\/b>/);
    expect(bylaws).toHaveClass('whitespace-pre-wrap');
    expect(bylaws.querySelector('b')).toBeNull();
    expect(bylaws).not.toHaveClass('line-clamp-5');
    expect(within(section).queryByRole('button', { name: '회칙 전체 보기' })).not.toBeInTheDocument();
    // 3항목을 다 체크하지 않았으면 머리 줄이 사실대로 적고, 어느 항목이 빠졌는지도 남긴다.
    expect(within(section).getByText('· 24자 · 필수 3항목 중 2개 포함 체크')).toBeInTheDocument();
    expect(within(section).getByText('동아리 재정 및 회계 관리: 확인 안 함')).toBeInTheDocument();
  });

  it('600자를 넘는 회칙 본문은 앞부분만 보이고 "전체 보기"로 편다', async () => {
    const longBylaws = '가'.repeat(2184);
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, bylawsText: longBylaws, bylawsCoversFinance: true }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('· 2,184자 · 필수 3항목 포함 체크')).toBeInTheDocument();
    // 3항목을 다 체크했으면 항목 목록은 두지 않는다(시안).
    expect(within(section).queryByText(/포함 확인|확인 안 함/)).not.toBeInTheDocument();
    const bylaws = within(section).getByText(longBylaws);
    const toggle = within(section).getByRole('button', { name: '회칙 전체 보기' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(bylaws).toHaveClass('line-clamp-5');

    fireEvent.click(toggle);

    expect(within(section).getByRole('button', { name: '회칙 접기' })).toHaveAttribute('aria-expanded', 'true');
    expect(bylaws).not.toHaveClass('line-clamp-5');
  });

  it('심사 중에 복호화에 실패하면 명단 자리에 안내(승인·거절 버튼은 그대로)만 두고, 임원·지도교수 점검은 "확인 불가"로 요건 점검·회칙은 그대로 보인다', async () => {
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          members: null,
          advisor: null,
          detailsUnavailable: true,
          requirementChecks: [
            { key: 'MEMBERS', result: 'MET' },
            { key: 'OFFICERS', result: 'UNAVAILABLE' },
            { key: 'ADVISOR', result: 'UNAVAILABLE' },
            { key: 'BYLAWS', result: 'NOT_MET' },
          ],
        }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByRole('alert')).toHaveTextContent(
      '명단을 불러오지 못했습니다. 요건 점검·회칙과 승인·거절 버튼은 그대로 씁니다. 운영팀에 알려 주세요.',
    );
    expect(within(section).queryByRole('table', { name: '신청 명단' })).not.toBeInTheDocument();
    const checks = within(section).getByRole('list', { name: '요건 점검' });
    // 임원·지도교수 두 행이 확인 불가다 — 미충족 색(coral)이 아니라 파기됨과 같은 중립 톤이다.
    const unavailableResults = within(checks).getAllByText('확인 불가');
    expect(unavailableResults).toHaveLength(2);
    expect(unavailableResults[0]).toHaveClass('bg-line', 'text-charcoal');
    expect(unavailableResults[0]).not.toHaveClass('text-coral-deep');
    // 임원·지도교수 상자는 네 칸 모두 알 수 없음(—)이다.
    expect(within(within(section).getByRole('group', { name: '임원·지도교수' })).getAllByText('—')).toHaveLength(4);
    expect(within(section).getByText(/제1조 <b>목적<\/b>/)).toBeInTheDocument();
  });

  it('심사가 끝난 뒤(운영 중단) 복호화에 실패하면 명단 안내가 승인·거절 버튼을 말하지 않고, 미리보기 라벨은 재활성 기준이다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: 'INACTIVE' })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          members: null,
          advisor: null,
          detailsUnavailable: true,
          reviewedAt: '2026-12-30T05:00:00Z',
        }),
      ),
    );
    renderPage();
    const section = await findSection();

    // 접힌 details 안이다 — 역할 대신 글자로 찾는다. 운영 중단도 처리 결과는 승인이다.
    expect(within(section).getByText('2026.12.30 승인')).toBeInTheDocument();
    expect(
      within(section).getByText('명단을 불러오지 못했습니다. 요건 점검·회칙은 그대로 볼 수 있습니다. 운영팀에 알려 주세요.'),
    ).toBeInTheDocument();
    // 심사가 끝나 버튼이 없다 — 안내도 버튼을 말하지 않는다.
    expect(within(section).queryByText(/승인·거절 버튼/)).not.toBeInTheDocument();
    expect(within(section).getByText('재활성하면 탐색 화면에 이렇게 보여요')).toBeInTheDocument();
  });

  it('신청자가 탈퇴했으면(requester null) 제목 줄의 신청자를 "탈퇴한 회원"으로 그리고 나머지는 그대로 보인다', async () => {
    server.use(
      http.get('*/admin/clubs/1/registration', () => registrationResponse({ ...REGISTRATION, requester: null })),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('중앙동아리로 신청 · 2026.12.28 10:00 · 탈퇴한 회원')).toBeInTheDocument();
    expect(within(section).queryByText(/이신청\(20240001\)/)).not.toBeInTheDocument();
    expect(within(section).getByRole('table', { name: '신청 명단' })).toBeInTheDocument();
  });

  it('파기된 신청이 재심사로 다시 승인 대기면 명단 자리에 파기 안내를, 요건 점검에 "파기됨"을 보인다', async () => {
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          members: null,
          advisor: null,
          purged: true,
          purgedAt: '2027-02-13T19:45:01Z',
          requirementChecks: [
            { key: 'MEMBERS', result: 'MET' },
            { key: 'OFFICERS', result: 'PURGED' },
            { key: 'ADVISOR', result: 'PURGED' },
            { key: 'BYLAWS', result: 'MET' },
          ],
        }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('보관 기간이 지나 명단·지도교수 정보를 파기했습니다.')).toBeInTheDocument();
    expect(within(section).getAllByText('파기됨')).toHaveLength(2);
    expect(within(section).getByText('회원 25명 이상 · 25명')).toBeInTheDocument();
  });

  it('단과대 신청은 명단이 없으니 복호화 실패·파기 안내가 지도교수만 말한다', async () => {
    const collegeRegistration: AdminClubRegistration = {
      ...REGISTRATION,
      centralClub: false,
      memberCount: 6,
      minMembersRequired: 1,
      members: null,
      advisor: null,
      requirementChecks: [
        { key: 'MEMBERS', result: 'MET' },
        { key: 'OFFICERS', result: 'MET' },
        { key: 'ADVISOR', result: 'NOT_REQUIRED' },
        { key: 'BYLAWS', result: 'NOT_REQUIRED' },
      ],
    };
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...collegeRegistration, detailsUnavailable: true }),
      ),
    );
    const { unmount } = renderPage();
    let section = await findSection();

    expect(within(section).getByRole('alert')).toHaveTextContent('지도교수 정보를 불러오지 못했습니다.');
    expect(within(section).queryByText(/명단을 불러오지 못했습니다/)).not.toBeInTheDocument();
    expect(within(section).getByText('단과대 동아리는 명단 없이 회원 수만 받습니다.')).toBeInTheDocument();
    // 단과대는 제목 줄·임원 요건·임원 칸이 회장(신청자) 기준이다.
    expect(within(section).getByText('단과대 동아리로 신청 · 2026.12.28 10:00 · 이신청(20240001)')).toBeInTheDocument();
    expect(within(section).getByText('회장(신청자)')).toBeInTheDocument();
    expect(within(within(section).getByRole('group', { name: '임원·지도교수' })).getByText('이신청(신청자)')).toBeInTheDocument();
    unmount();

    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...collegeRegistration, purged: true, purgedAt: '2027-02-13T19:45:01Z' }),
      ),
    );
    renderPage();
    section = await findSection();

    expect(within(section).getByText('보관 기간이 지나 지도교수 정보를 파기했습니다.')).toBeInTheDocument();
    expect(within(section).queryByText(/명단·지도교수 정보를 파기했습니다/)).not.toBeInTheDocument();
  });

  it('승인된 학생 신청은 접힌 채 처리일·결과·파기 예정일을, 파기 뒤에는 파기 사실·회원 수·처리일을 요약 줄에 보인다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: 'ACTIVE' })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' }),
      ),
    );
    const { unmount } = renderPage();
    const section = await findSection();

    const summary = within(section).getByText('2026.12.30 승인 · 명단은 2027.02.14 파기 예정');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    // 승인 뒤에는 제목 옆 '학생 신청' 배지가 없다(목록과 같은 규칙).
    expect(screen.queryByText('학생 신청')).not.toBeInTheDocument();
    // 펼친 본문에는 처리 시각(reviewedAt, KST)을 보인다.
    expect(within(section).getByText('2026.12.30 14:00')).toBeInTheDocument();
    // 운영 중이면 미리보기 라벨에 '승인되면'이 붙지 않는다.
    expect(within(section).getByText('탐색 화면에 이렇게 보여요')).toBeInTheDocument();
    unmount();

    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          members: null,
          advisor: null,
          purged: true,
          reviewedAt: '2026-12-30T05:00:00Z',
          purgedAt: '2027-02-13T19:45:01Z',
        }),
      ),
    );
    renderPage();
    expect(
      await screen.findByText('보관 기간이 지나 명단·지도교수 정보를 파기했습니다 (회원 25명 · 2026.12.30 처리)'),
    ).toBeInTheDocument();
  });

  it('404 가 아닌 오류로 실패하면 다시 시도를 보이고, 다시 받으면 섹션을 그린다', async () => {
    let recovered = false;
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        recovered
          ? registrationResponse(REGISTRATION)
          : HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }),
      ),
    );
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('신청 자료를 불러오지 못했습니다.');
    recovered = true;
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));

    expect(await screen.findByRole('list', { name: '요건 점검' })).toBeInTheDocument();
  });
});
