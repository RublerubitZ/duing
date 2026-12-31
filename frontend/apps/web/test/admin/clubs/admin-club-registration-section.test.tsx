import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, adminQueryKeys } from '@duing/hooks';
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
    const roster = inSection.getByRole('table', { name: '회원 명단' });
    expect(within(roster).getAllByRole('row')).toHaveLength(26);
    // 이름 칸이 행 머리글이다 — 스크린리더가 칸마다 누구의 값인지 읽는다.
    const rowHeaders = within(roster).getAllByRole('rowheader');
    expect(rowHeaders).toHaveLength(25);
    expect(rowHeaders[0]).toHaveTextContent('이신청');
    // 표 상자는 세로로 스크롤된다 — 안에 포커스 받을 요소가 없으니 상자 자체가 키보드 포커스를 받고 이름을 가진다.
    const rosterScrollArea = inSection.getByRole('region', { name: '회원 명단 25명' });
    expect(rosterScrollArea).toHaveAttribute('tabindex', '0');
    expect(rosterScrollArea).toContainElement(roster);
    expect(within(roster).getByText('부회장')).toBeInTheDocument();
    expect(inSection.getByText('· 최소 25명')).toBeInTheDocument();
    expect(
      inSection.getByText('명단 복사는 탭으로 나눠 복사해요. 복사한 명단은 심사와 학교 제출에만 쓰고, 끝나면 저장한 파일까지 바로 지워 주세요.'),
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
    expect(within(section).queryByRole('table', { name: '회원 명단' })).not.toBeInTheDocument();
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
    expect(within(section).getByRole('table', { name: '회원 명단' })).toBeInTheDocument();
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
        // 서버는 단과대 신청의 임원·지도교수·회칙을 늘 선택(NOT_REQUIRED)으로 낸다(ClubRegistrationRequirementPolicy).
        { key: 'MEMBERS', result: 'MET' },
        { key: 'OFFICERS', result: 'NOT_REQUIRED' },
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
    const collegeCheckRows = within(within(section).getByRole('list', { name: '요건 점검' })).getAllByRole('listitem');
    expect(collegeCheckRows[1]).toHaveTextContent('회장(신청자)');
    expect(collegeCheckRows[1]).toHaveTextContent(/선택$/);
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

  it('종교 명단 별도 동의를 받은 중앙 신청은 "받음"을 보이고 경고하지 않는다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, division: '종교', category: 'RELIGION' })),
      http.get('*/admin/clubs/1/registration', () => registrationResponse({ ...REGISTRATION, sensitiveConsent: true })),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('종교 명단 별도 동의').parentElement).toHaveTextContent(/받음$/);
    expect(within(section).queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each<{ label: string; club: Pick<ClubDetail, 'division' | 'category'> }>([
    { label: '분과', club: { division: '종교', category: 'ACADEMIC' } },
    { label: '카테고리', club: { division: null, category: 'RELIGION' } },
  ])('별도 동의 없이 접수한 중앙 신청인데 지금 $label 이(가) 종교면 승인 전에 확인하라고 경고한다', async ({ club }) => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, ...club })),
      http.get('*/admin/clubs/1/registration', () => registrationResponse({ ...REGISTRATION, sensitiveConsent: false })),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByRole('alert')).toHaveTextContent(
      '지금 분과·카테고리는 종교인데, 신청할 때 명단의 종교 정보 별도 동의를 받지 않았습니다. 승인하기 전에 신청자가 명단의 모든 분에게 따로 동의를 받았는지 확인해 주세요.',
    );
    expect(within(section).queryByText('종교 명단 별도 동의')).not.toBeInTheDocument();
  });

  it('심사가 끝난 뒤에도 별도 동의가 없었다는 사실은 보이되, 승인 전에 확인하라는 말은 하지 않는다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: 'ACTIVE', division: '종교' })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          sensitiveConsent: false,
          reviewedAt: '2026-12-30T05:00:00Z',
          purgeScheduledAt: '2027-02-13T19:45:00Z',
        }),
      ),
    );
    renderPage();
    const section = await findSection();

    // 접힌 details 안이다 — 역할 대신 글자로 찾는다. 끝난 심사의 사실 문장이라 끼어들어 읽히는 alert 도 아니다.
    const notice = within(section).getByText(/명단의 종교 정보 별도 동의를 받지 않았습니다\./);
    expect(notice).not.toHaveTextContent('승인하기 전에');
    expect(notice).not.toHaveAttribute('role');
  });

  it('명단을 파기한 신청에는 별도 동의가 없었다고 경고하지 않는다 — 확인할 명단이 없다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, division: '종교', category: 'RELIGION' })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({
          ...REGISTRATION,
          members: null,
          advisor: null,
          purged: true,
          purgedAt: '2027-02-13T19:45:00Z',
          sensitiveConsent: false,
        }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('보관 기간이 지나 명단·지도교수 정보를 파기했습니다.')).toBeInTheDocument();
    expect(within(section).queryByText(/별도 동의/)).not.toBeInTheDocument();
  });

  it.each<{ label: string; club: Partial<ClubDetail>; registration: Partial<AdminClubRegistration> }>([
    { label: '종교가 아닌 중앙 신청', club: {}, registration: { sensitiveConsent: false } },
    {
      label: '단과대 신청',
      club: { category: 'RELIGION' },
      registration: { centralClub: false, members: null, sensitiveConsent: false },
    },
    { label: '동의 여부를 주지 않는 옛 백엔드의 응답', club: { division: '종교', category: 'RELIGION' }, registration: {} },
  ])('$label 에는 종교 명단 별도 동의를 말하지 않는다', async ({ club, registration }) => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, ...club })),
      http.get('*/admin/clubs/1/registration', () => registrationResponse({ ...REGISTRATION, ...registration })),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('동의 시각')).toBeInTheDocument();
    expect(within(section).queryByText(/별도 동의/)).not.toBeInTheDocument();
    expect(within(section).queryByRole('alert')).not.toBeInTheDocument();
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

describe('AdminClubDetailPage — 학생 등록 신청 승인·거절', () => {
  it('심사 중이면 승인 버튼으로 상태를 ACTIVE 로 바꾸고, 신청 자료를 다시 받아 접는다', async () => {
    let approved = false;
    let registrationRequestCount = 0;
    let patchBody: unknown = null;
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: approved ? 'ACTIVE' : 'PENDING_APPROVAL' })),
      http.get('*/admin/clubs/1/registration', () => {
        registrationRequestCount += 1;
        return registrationResponse(
          approved
            ? { ...REGISTRATION, reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' }
            : REGISTRATION,
        );
      }),
      http.patch('*/admin/clubs/1/status', async ({ request }) => {
        patchBody = await request.json();
        approved = true;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    // 구분선 아래 왼쪽에 안내, 오른쪽에 버튼 — 순서는 시안대로 거절 → 승인이다.
    expect(
      within(section).getByText('승인하면 바로 탐색 화면에 공개되고, 이신청 님이 운영진 콘솔을 쓸 수 있어요.'),
    ).toBeInTheDocument();
    const reviewButtons = within(section).getAllByRole('button', { name: /^(승인|거절)$/ });
    expect(reviewButtons.map((reviewButton) => reviewButton.textContent)).toEqual(['거절', '승인']);

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const dialog = await screen.findByRole('dialog');
    // 창 설명은 학생 신청에 맞춘 문구다(목록의 '동아리장은 정보를 보완해 재심사…'가 아니다).
    expect(within(dialog).getByText('승인하면 바로 탐색 화면에 공개되고 신청자가 운영진 콘솔을 씁니다.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '승인' }));

    await waitFor(() => expect(patchBody).toEqual({ status: 'ACTIVE' }));
    expect(await screen.findByText('2026.12.30 승인 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();
    expect(registrationRequestCount).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const reviewedSection = screen.getByRole('region', { name: '신청 자료' });
    expect(within(reviewedSection).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    // 누른 버튼이 사라지므로 포커스는 섹션 제목으로, 결과는 상태 알림으로 알린다.
    await waitFor(() => expect(within(reviewedSection).getByRole('heading', { name: '신청 자료' })).toHaveFocus());
    expect(within(reviewedSection).getByRole('status')).toHaveTextContent('승인했습니다');
  });

  it('거절은 사유를 적어야 확정할 수 있고(공백만은 안 됨), 사유와 함께 REJECTED 로 보낸다', async () => {
    let patchBody: unknown = null;
    server.use(
      http.patch('*/admin/clubs/1/status', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '거절' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('거절 사유는 신청자에게 그대로 보이고 계속 보관됩니다. 사람 이름은 적지 말고, 명단에 든 분은 명단 번호로 적어 주세요. 신청자는 내용을 고쳐 다시 신청할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/동아리장은 정보를 보완해/)).not.toBeInTheDocument();
    const confirmButton = within(dialog).getByRole('button', { name: '거절' });
    expect(confirmButton).toBeDisabled();
    await user.type(within(dialog).getByLabelText('거절 사유'), '   ');
    expect(confirmButton).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('거절 사유'));
    await user.type(within(dialog).getByLabelText('거절 사유'), '회칙에 재정 항목이 없습니다');
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);

    await waitFor(() =>
      expect(patchBody).toEqual({ status: 'REJECTED', rejectionReason: '회칙에 재정 항목이 없습니다' }),
    );
    await waitFor(() => expect(screen.getByRole('heading', { name: '신청 자료' })).toHaveFocus());
    expect(within(screen.getByRole('region', { name: '신청 자료' })).getByRole('status')).toHaveTextContent(
      '거절했습니다',
    );
  });

  it('404 가 아닌 실패(500)면 창을 닫지 않고 창 안에 서버 문구를 보인다', async () => {
    server.use(
      http.patch('*/admin/clubs/1/status', () =>
        HttpResponse.json({ ok: false, data: null, message: '잠시 후 다시 시도해 주세요.' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '승인' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('잠시 후 다시 시도해 주세요.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('다른 관리자가 먼저 처리해 400(전이 거절)이 오면 다시 받아 섹션을 접고, 섹션 상태 알림으로 "이미 처리된 신청입니다"를 알린다', async () => {
    let handledElsewhere = false;
    server.use(
      http.get('*/admin/clubs/1', () =>
        clubResponse({ ...PENDING_CLUB, status: handledElsewhere ? 'ACTIVE' : 'PENDING_APPROVAL' }),
      ),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse(
          handledElsewhere
            ? { ...REGISTRATION, reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' }
            : REGISTRATION,
        ),
      ),
      // 다른 관리자가 먼저 승인했다 — 서버가 상태 전이를 거절한다. 409 가 아니라 400 이다
      // (Club.changeStatus → InvalidClubStatusTransitionException, BAD_REQUEST. 문구도 실제 서버 문구).
      http.patch('*/admin/clubs/1/status', () => {
        handledElsewhere = true;
        return HttpResponse.json(
          { ok: false, data: null, message: '허용되지 않는 상태 전이입니다: ACTIVE → ACTIVE' },
          { status: 400 },
        );
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '승인' }));

    // 섹션이 400 에 clubsAll 을 무효화한다 — 다시 받은 상태가 승인 대기가 아니라 섹션이 접히고, 심사 중 분기에 있던 창도 함께 빠진다.
    // 창 안 서버 문구는 창과 함께 사라지므로, 결과는 섹션 상태 알림에 남긴다(상태 코드가 아니라 다시 받은 club.status 로 판정).
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('2026.12.30 승인 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();
    const handledSection = screen.getByRole('region', { name: '신청 자료' });
    // 문구는 섹션이 접힌 커밋의 effect 가 켜서 한 렌더 늦게 든다 — 기다려서 본다.
    await waitFor(() =>
      expect(within(handledSection).getByRole('status')).toHaveTextContent('이미 처리된 신청입니다'),
    );
    expect(within(handledSection).getByRole('status')).not.toHaveClass('sr-only');
    expect(within(handledSection).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(handledSection).getByRole('heading', { name: '신청 자료' })).toHaveFocus());
  });

  it('409(잠금 실패)는 처리된 것이 없다 — 창과 적던 거절 사유를 둔 채 서버 문구를 보이고, 다시 받아도 섹션은 심사 중 그대로다', async () => {
    let clubRequestCount = 0;
    let registrationRequestCount = 0;
    server.use(
      http.get('*/admin/clubs/1', () => {
        clubRequestCount += 1;
        return clubResponse(PENDING_CLUB);
      }),
      http.get('*/admin/clubs/1/registration', () => {
        registrationRequestCount += 1;
        return registrationResponse(REGISTRATION);
      }),
      // 비관적 잠금 획득 실패(GlobalExceptionHandler) — 상태는 바뀌지 않았다.
      http.patch('*/admin/clubs/1/status', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요.' },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '거절' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('거절 사유'), '회칙에 재정 항목이 없습니다');
    await user.click(within(dialog).getByRole('button', { name: '거절' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요.',
    );
    // 화면이 낡았을 수 있어 다시 받는다 — 상태가 그대로면 창도, 적던 사유도 남는다.
    // 요청이 나간 것만이 아니라 응답이 화면에 든 뒤에 본다(동아리·신청 자료 둘 다 다시 받고, 받는 중인 쿼리가 없을 때까지).
    await waitFor(() => expect(clubRequestCount).toBe(2));
    await waitFor(() => expect(registrationRequestCount).toBe(2));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText('거절 사유')).toHaveValue('회칙에 재정 항목이 없습니다');
    // 창이 열린 동안 뒤 화면은 aria-hidden 이라 역할로는 잡히지 않는다 — 글자로 찾는다(창의 확정 버튼은 '거절'이다).
    expect(screen.getByText('승인', { selector: 'button' })).toBeInTheDocument();
    expect(screen.queryByText('이미 처리된 신청입니다')).not.toBeInTheDocument();
  });

  it('"이미 처리된 신청입니다"가 켜진 뒤 재심사로 다시 승인 대기가 되면 문구를 숨기고, 창도 저절로 다시 뜨지 않는다', async () => {
    let rejectedElsewhere = false;
    server.use(
      http.get('*/admin/clubs/1', () =>
        clubResponse({ ...PENDING_CLUB, status: rejectedElsewhere ? 'REJECTED' : 'PENDING_APPROVAL' }),
      ),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse(
          rejectedElsewhere
            ? { ...REGISTRATION, reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' }
            : REGISTRATION,
        ),
      ),
      // 다른 관리자가 먼저 반려했다 — REJECTED → ACTIVE 는 허용되지 않는 전이라 400 이다.
      http.patch('*/admin/clubs/1/status', () => {
        rejectedElsewhere = true;
        return HttpResponse.json(
          { ok: false, data: null, message: '허용되지 않는 상태 전이입니다: REJECTED → ACTIVE' },
          { status: 400 },
        );
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '승인' }));
    expect(await screen.findByText('이미 처리된 신청입니다')).toBeInTheDocument();

    // 다른 관리자가 재심사로 되돌렸고(REJECTED → PENDING_APPROVAL), 이 화면이 다시 받는다.
    rejectedElsewhere = false;
    void queryClient.invalidateQueries();

    // 다시 심사 중이다 — 승인·거절 버튼이 돌아오고, 지난 안내는 남지 않으며, 닫힘 없이 빠졌던 창이 다시 뜨지 않는다.
    expect(await screen.findByRole('button', { name: '승인' })).toBeInTheDocument();
    expect(screen.queryByText('이미 처리된 신청입니다')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 창을 열지 않은 채 다른 관리자가 다시 반려했다 — 지난 안내는 가려 둔 것이 아니라 지운 것이라 되살아나지 않는다.
    rejectedElsewhere = true;
    void queryClient.invalidateQueries();
    expect(await screen.findByText('2026.12.30 거절 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();
    expect(screen.queryByText('이미 처리된 신청입니다')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '신청 자료' })).getByRole('status')).toBeEmptyDOMElement();
  });

  it('학생이 먼저 취소해 404 가 오면 창을 닫고 다시 받아 섹션(명단·승인 버튼)을 접으며, 서버 문구는 섹션 밖 상태 알림으로 보인다', async () => {
    let cancelledByStudent = false;
    let clubRequestCount = 0;
    let registrationRequestCount = 0;
    const notFound = () =>
      HttpResponse.json({ ok: false, data: null, message: '동아리를 찾을 수 없습니다.' }, { status: 404 });
    server.use(
      http.get('*/admin/clubs/1', () => {
        clubRequestCount += 1;
        return cancelledByStudent ? notFound() : clubResponse(PENDING_CLUB);
      }),
      http.get('*/admin/clubs/1/registration', () => {
        registrationRequestCount += 1;
        return cancelledByStudent ? notFound() : registrationResponse(REGISTRATION);
      }),
      // 학생 취소로 동아리가 soft delete 돼 총동연 상태 변경의 잠금 조회가 비었다(스펙 §4 경합 결과).
      http.patch('*/admin/clubs/1/status', () => {
        cancelledByStudent = true;
        return notFound();
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();
    expect(clubRequestCount).toBe(1);

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '승인' }));

    // 상태 변경 훅은 실패에 무효화하지 않는다 — 섹션이 404(·400·409)에 clubsAll 을 무효화해 상세·신청 자료를 다시 받는다.
    await waitFor(() => expect(clubRequestCount).toBe(2));
    await waitFor(() => expect(registrationRequestCount).toBe(2));
    expect(await screen.findByText('동아리 정보를 불러오지 못했습니다.')).toBeInTheDocument();
    // 다시 받기가 404 로 실패해도 쿼리에는 직전 성공 data 가 남는다 — 섹션은 404 를 먼저 보고 접혀야 한다.
    // 취소된 신청의 명단과 승인·거절 버튼이 화면에 남으면 안 된다.
    await waitFor(() => expect(screen.queryByRole('region', { name: '신청 자료' })).not.toBeInTheDocument());
    expect(screen.queryByRole('table', { name: '회원 명단' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '거절' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // 창이 섹션과 함께 빠지므로 서버 문구는 섹션 밖 상태 알림에 남긴다.
    expect(screen.getByText('동아리를 찾을 수 없습니다.')).toHaveAttribute('role', 'status');
  });

  it('복호화에 실패해도, 파기된 신청이 다시 승인 대기여도 승인·거절 버튼은 그대로다', async () => {
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, members: null, advisor: null, detailsUnavailable: true }),
      ),
    );
    const { unmount } = renderPage();
    let section = await findSection();
    expect(within(section).getByRole('button', { name: '승인' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '거절' })).toBeInTheDocument();
    unmount();

    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, members: null, advisor: null, purged: true }),
      ),
    );
    renderPage();
    section = await findSection();
    expect(within(section).getByRole('button', { name: '승인' })).toBeInTheDocument();
  });

  it('반려된 학생 신청(심사 중 아님)은 접힌 요약만 있고 승인·거절 버튼이 없다', async () => {
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: 'REJECTED' })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText('2026.12.30 거절 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();
    // 거절 상태는 탐색에 보이지 않는다 — 미리보기 라벨은 재심사 뒤 승인을 전제로 적는다.
    expect(within(section).getByText('승인되면 탐색 화면에 이렇게 보여요')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: '거절' })).not.toBeInTheDocument();
  });
});

describe('AdminClubDetailPage — 학생 등록 신청 승인·거절 경합과 경계', () => {
  const REVIEWED_REGISTRATION: AdminClubRegistration = {
    ...REGISTRATION,
    reviewedAt: '2026-12-30T05:00:00Z',
    purgeScheduledAt: '2027-02-13T19:45:00Z',
  };
  const okResponse = () => HttpResponse.json({ ok: true, data: null, message: null });

  it('내 승인이 성공한 뒤 다시 받기가 닿기 전에는 승인·거절 버튼을 누를 수 없고, 닿은 뒤에도 "승인했습니다"가 남는다', async () => {
    let approved = false;
    let releaseClubRefetch: () => void = () => undefined;
    const clubRefetchHeld = new Promise<void>((resolve) => {
      releaseClubRefetch = resolve;
    });
    server.use(
      // 승인 뒤 동아리 다시 받기를 붙잡아 둔다 — 그동안 화면은 아직 승인 대기다.
      http.get('*/admin/clubs/1', async () => {
        if (approved) await clubRefetchHeld;
        return clubResponse({ ...PENDING_CLUB, status: approved ? 'ACTIVE' : 'PENDING_APPROVAL' });
      }),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse(approved ? REVIEWED_REGISTRATION : REGISTRATION),
      ),
      http.patch('*/admin/clubs/1/status', () => {
        approved = true;
        return okResponse();
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const approveButton = screen.getByRole('button', { name: '승인' });
    expect(approveButton).toBeDisabled();
    expect(screen.getByRole('button', { name: '거절' })).toBeDisabled();
    await user.click(approveButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    releaseClubRefetch();
    expect(await screen.findByText('2026.12.30 승인 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '신청 자료' })).getByRole('status')).toHaveTextContent('승인했습니다');
    expect(screen.queryByText('이미 처리된 신청입니다')).not.toBeInTheDocument();
  });

  it('거절 뒤 재심사로 다시 승인 대기가 되면 승인·거절 버튼을 다시 누를 수 있다', async () => {
    let clubStatus: ClubDetail['status'] = 'PENDING_APPROVAL';
    server.use(
      http.get('*/admin/clubs/1', () => clubResponse({ ...PENDING_CLUB, status: clubStatus })),
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse(clubStatus === 'REJECTED' ? REVIEWED_REGISTRATION : REGISTRATION),
      ),
      http.patch('*/admin/clubs/1/status', () => {
        clubStatus = 'REJECTED';
        return okResponse();
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '거절' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('거절 사유'), '회칙에 재정 항목이 없습니다');
    await user.click(within(dialog).getByRole('button', { name: '거절' }));
    expect(await screen.findByText('2026.12.30 거절 · 명단은 2027.02.14 파기 예정')).toBeInTheDocument();

    // 다른 관리자가 재심사 대기로 되돌렸고, 이 화면이 다시 받는다.
    clubStatus = 'PENDING_APPROVAL';
    void queryClient.invalidateQueries();

    expect(await screen.findByRole('button', { name: '승인' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '거절' })).toBeEnabled();
  });

  it.each([400, 409, 404])('상태 변경이 %i 로 실패하면 사이드바 승인 대기 수도 다시 받는다', async (failureStatus) => {
    let pendingCountsRequestCount = 0;
    server.use(
      http.get('*/admin/pending-counts', () => {
        pendingCountsRequestCount += 1;
        return HttpResponse.json({ ok: true, data: {}, message: null });
      }),
      http.patch('*/admin/clubs/1/status', () =>
        HttpResponse.json({ ok: false, data: null, message: '처리하지 못했습니다.' }, { status: failureStatus }),
      ),
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    // 사이드바가 보고 있는 승인 대기 수 — 켜진 조회만 무효화 때 다시 받는다.
    const pendingCountsObserver = new QueryObserver(queryClient, {
      queryKey: adminQueryKeys.pendingCounts(),
      queryFn: () => apiClient.admin.pendingCounts(),
    });
    onTestFinished(pendingCountsObserver.subscribe(() => undefined));
    await waitFor(() => expect(pendingCountsRequestCount).toBe(1));
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '승인' }));

    await waitFor(() => expect(pendingCountsRequestCount).toBe(2));
  });

  it('회칙이 정확히 600자면 자르지 않고 "전체 보기"도 없다', async () => {
    const bylawsAtThreshold = '가'.repeat(600);
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, bylawsText: bylawsAtThreshold, bylawsCoversFinance: true }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText(bylawsAtThreshold)).not.toHaveClass('line-clamp-5');
    expect(within(section).queryByRole('button', { name: '회칙 전체 보기' })).not.toBeInTheDocument();
  });

  it('회칙이 601자면 앞부분만 보이고 "전체 보기"로 편다', async () => {
    const bylawsOverThreshold = '가'.repeat(601);
    server.use(
      http.get('*/admin/clubs/1/registration', () =>
        registrationResponse({ ...REGISTRATION, bylawsText: bylawsOverThreshold, bylawsCoversFinance: true }),
      ),
    );
    renderPage();
    const section = await findSection();

    expect(within(section).getByText(bylawsOverThreshold)).toHaveClass('line-clamp-5');
    expect(within(section).getByRole('button', { name: '회칙 전체 보기' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('창의 확정 버튼을 같은 순간 두 번 눌러도 상태 변경 요청은 한 번만 나간다', async () => {
    let patchRequestCount = 0;
    server.use(
      http.patch('*/admin/clubs/1/status', () => {
        patchRequestCount += 1;
        return okResponse();
      }),
    );
    const user = userEvent.setup();
    renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    const confirmButton = within(await screen.findByRole('dialog')).getByRole('button', { name: '승인' });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patchRequestCount).toBe(1);
  });

  it('창을 연 채 다시 받은 신청 자료가 404 면 창과 섹션이 빠지고 섹션 밖 안내는 남으며, 신청 자료가 다시 와도 창이 저절로 뜨지 않는다', async () => {
    let cancelledByStudent = false;
    const notFound = () =>
      HttpResponse.json({ ok: false, data: null, message: '동아리를 찾을 수 없습니다.' }, { status: 404 });
    server.use(
      http.get('*/admin/clubs/1', () => (cancelledByStudent ? notFound() : clubResponse(PENDING_CLUB))),
      http.get('*/admin/clubs/1/registration', () =>
        cancelledByStudent ? notFound() : registrationResponse(REGISTRATION),
      ),
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    const section = await findSection();

    await user.click(within(section).getByRole('button', { name: '승인' }));
    await screen.findByRole('dialog');

    // 창을 연 채 학생이 취소했고, 이 화면이 다시 받는다(승인·거절 요청은 보내지 않았다).
    cancelledByStudent = true;
    void queryClient.invalidateQueries();

    // 창이 열린 동안 뒤 화면은 aria-hidden 이라 섹션을 역할로 찾지 못한다 — 창이 빠진 것을 먼저 기다린다.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('region', { name: '신청 자료' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '회원 명단' })).not.toBeInTheDocument();
    expect(await screen.findByText('동아리 정보를 불러오지 못했습니다.')).toBeInTheDocument();

    // 다시 받은 신청 자료가 돌아와도 닫힌 창은 저절로 다시 뜨지 않는다.
    cancelledByStudent = false;
    void queryClient.invalidateQueries();
    expect(await findSection()).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
