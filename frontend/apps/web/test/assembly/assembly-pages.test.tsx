import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, assemblyQueryKeys } from '@duing/hooks';
import type { AssemblyDonation, AssemblyPublic, AssemblySponsorIntent, AssemblyVerification, MyTaxiPot, TaxiPot } from '@duing/types';

const { compressPhotoMock } = vi.hoisted(() => ({ compressPhotoMock: vi.fn() }));
vi.mock('@/app/assembly/_lib/compressPhoto', () => ({ compressPhoto: compressPhotoMock }));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { AssemblyPage } from '@/app/assembly/_pages/AssemblyPage';
import { SponsorsPage } from '@/app/assembly/_pages/SponsorsPage';
import { TaxiPage } from '@/app/assembly/_pages/TaxiPage';
import { VerifyPage } from '@/app/assembly/_pages/VerifyPage';

const ok = <T,>(data: T, status = 200) => HttpResponse.json({ ok: true, data, message: null }, { status });
const fail = (status: number, message: string) =>
  HttpResponse.json({ ok: false, data: null, message }, { status });

const EMPTY_ASSEMBLY: AssemblyPublic = {
  info: {
    slogan: null, message: null, startsAt: null, entryStartsAt: null,
    place: null, eligibility: null, agenda: [], entryGuide: null,
  },
  quorum: { current: 0, target: null, updatedAt: null },
  sponsorship: {
    title: null, body: null, currentAmount: 0, targetAmount: null, sponsorCount: null, updatedAt: null,
  },
  prepaids: [],
  notices: [],
  faqs: [],
  donations: [],
};
const DONATION: AssemblyDonation = {
  id: 1, title: '커피 후원', donor: '대구대학교 졸업생', categories: ['DRINK'], content: '아메리카노 100잔',
  period: null, pickupPlace: '정문 카페', pickupTime: '오늘 16시부터', pickupMethod: null, caution: '한 사람에 한 잔',
  story: '<b>후배님들 응원해요</b>', status: 'ONGOING', sourceUrl: null, inquiryUrl: null, updatedAt: '2026-12-28T15:00:00',
};
const TAXI_POT: TaxiPot = {
  id: 3, origin: '정문', destination: '반월당역', direction: 'TO_HOME', transport: 'TAXI', departAt: '2026-12-28T19:00:00', fare: 12300, note: null,
  status: 'OPEN', currentMembers: 1, maxMembers: 2, createdAt: '2026-12-28T19:00:00',
};

const CREATED_TAXI_POT: MyTaxiPot = {
  ...TAXI_POT, id: 8, role: 'CREATOR', openChatUrl: 'https://open.kakao.com/o/abc', sponsorName: null,
};

let assembly: AssemblyPublic;
let verifications: AssemblyVerification[];
let taxiPots: TaxiPot[];
let myTaxiPots: MyTaxiPot[];
let sponsoredTaxiPots: MyTaxiPot[];
let sponsorIntent: AssemblySponsorIntent;
let listRequestCount: number;

const server = setupServer(
  http.get('*/assembly', () => ok(assembly)),
  http.get('*/assembly/verification/me', () => ok(verifications)),
  http.get('*/assembly/taxi-pots', () => {
    listRequestCount += 1;
    return ok(taxiPots);
  }),
  http.get('*/assembly/taxi-pots/mine', () => ok(myTaxiPots)),
  http.get('*/assembly/taxi-pots/sponsored', () => ok(sponsoredTaxiPots)),
  http.get('*/assembly/sponsor-intent', () => ok(sponsorIntent)),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T20:00:00+09:00') });
  assembly = EMPTY_ASSEMBLY;
  verifications = [];
  taxiPots = [TAXI_POT];
  myTaxiPots = [];
  sponsoredTaxiPots = [];
  sponsorIntent = { count: 0, mine: false };
  listRequestCount = 0;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
  compressPhotoMock.mockReset();
});
afterAll(() => server.close());

function renderPage(page: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1', authTransport: 'cookie' })}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{page}</ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return queryClient;
}

describe('/assembly', () => {
  it('입력 전이면 지어내지 않고 공지 예정으로 두고, 빈 구역은 숨긴다', async () => {
    renderPage(<AssemblyPage />);

    expect(screen.getByRole('heading', { level: 1, name: '대구대학교 학생총회' })).toBeInTheDocument();
    expect(await screen.findByText('정족수 공지 예정')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    for (const hiddenSection of ['선결제', '후원', '공지', '자주 묻는 질문']) {
      expect(screen.queryByRole('heading', { name: hiddenSection })).not.toBeInTheDocument();
    }
  });

  it('정족수를 넘기면 막대는 100 에서 멈추고 숫자는 그대로, 다 쓴 선결제는 소진이다', async () => {
    assembly = {
      ...EMPTY_ASSEMBLY,
      quorum: { current: 1250, target: 1000, updatedAt: '2026-12-28T18:12:00' },
      prepaids: [
        { id: 1, store: '카페', item: '아메리카노', totalQuantity: 100, remainingQuantity: 0, usageGuide: null, updatedAt: '2026-12-28T18:00:00' },
      ],
    };
    renderPage(<AssemblyPage />);

    const progressbar = await screen.findByRole('progressbar', { name: '개회 정족수 달성률' });
    expect(progressbar).toHaveAttribute('aria-valuenow', '100');
    expect(progressbar).toHaveAttribute('aria-valuetext', '목표 1,000명 중 1,250명, 125%');
    expect(screen.getByText('정족수를 채웠어요. 개회를 기다리고 있어요.')).toBeInTheDocument();
    expect(screen.getByText('개회 대기')).toBeInTheDocument();
    expect(screen.getByText('소진')).toBeInTheDocument();
  });

  it('목표만 넣고 인원이 0명이면 세기 전이라고 알리고 업데이트 시각은 숨긴다', async () => {
    assembly = { ...EMPTY_ASSEMBLY, quorum: { current: 0, target: 1463, updatedAt: '2026-12-28T15:43:44' } };
    renderPage(<AssemblyPage />);

    expect(await screen.findByText('1,463명이 모이면 총회가 열려요. 아직 세기 전이에요.')).toBeInTheDocument();
    expect(screen.queryByText(/업데이트$/)).not.toBeInTheDocument();
  });

  it('본문은 HTML 로 그리지 않는다', async () => {
    assembly = {
      ...EMPTY_ASSEMBLY,
      notices: [{ id: 1, title: '안내', body: '<b>굵게</b>\n둘째 줄', createdAt: '2026-12-28T10:00:00', updatedAt: '2026-12-28T10:00:00' }],
    };
    renderPage(<AssemblyPage />);

    expect(await screen.findByText(/<b>굵게<\/b>/)).toHaveClass('whitespace-pre-wrap');
  });

  it('공지에 유튜브 주소가 있으면 생중계 보기 버튼을 새 창 링크로 둔다', async () => {
    assembly = {
      ...EMPTY_ASSEMBLY,
      notices: [{ id: 2, title: '중계 링크 안내', body: 'https://www.youtube.com/live/J9AVJeaHp58', createdAt: '2026-12-28T17:48:46', updatedAt: '2026-12-28T17:48:46' }],
    };
    renderPage(<AssemblyPage />);

    const liveLink = await screen.findByRole('link', { name: /생중계 보기/ });
    expect(liveLink).toHaveAttribute('href', 'https://www.youtube.com/live/J9AVJeaHp58');
    expect(liveLink).toHaveAttribute('target', '_blank');
  });

  it('표결한 안건은 상태와 표수를, 정족수 충족 공지가 있으면 그 시각을 보인다', async () => {
    assembly = {
      ...EMPTY_ASSEMBLY,
      info: {
        ...EMPTY_ASSEMBLY.info,
        agenda: [
          '규탄 결의 (무효 13) (20:50 의결) [찬성 1400 · 반대 3 · 기권 0 · 가결]',
          '권한 위임',
          '회칙 개정 [찬성 0 · 반대 0 · 기권 0 · 표결 중]',
          '예산 심의 [찬성 0 · 반대 0 · 기권 0 · 가결]',
          '감사 선임 [상정·발언 중]',
          '세칙 개정 (개표 중) [찬성 0 · 반대 0 · 기권 0 · 표결 중]',
        ],
      },
      quorum: { current: 1440, target: 1433, updatedAt: '2026-12-28T20:10:00' },
      notices: [{ id: 4, title: '개회 정족수 충족', body: '12월 28일 (월) 20:05에 1,435명이 모여 개회 정족수 1,433명을 채웠습니다.', createdAt: '2026-12-28T20:06:00', updatedAt: '2026-12-28T20:06:00' }],
    };
    renderPage(<AssemblyPage />);

    const [voted, notVoted, voting, passedWithoutCount, discussing, counting] = within(
      (await screen.findByRole('heading', { name: '상정 안건' })).closest('section')!,
    ).getAllByRole('listitem');
    expect(voted).toHaveTextContent('규탄 결의가결98.9% 찬성총 1,416표찬성1,400표반대3표기권0표무효13표');
    expect(notVoted).toHaveTextContent(/^2권한 위임$/);
    expect(voting).toHaveTextContent('회칙 개정표결 진행 중표결이 끝나면 결과를 알려 드려요.');
    expect(voting).not.toHaveTextContent('0표');
    expect(passedWithoutCount).toHaveTextContent(/^4예산 심의가결$/);
    expect(discussing).toHaveTextContent('감사 선임상정·발언 중자유 발언 시간이에요. 표결은 아직 시작하지 않았어요.');
    expect(discussing).not.toHaveTextContent('0표');
    expect(counting).toHaveTextContent(/^6세칙 개정개표 진행 중개표가 끝나면 결과를 알려 드려요\.$/);
    expect(screen.getByText('정족수 충족 20:05')).toBeInTheDocument();
    const records = screen.getByRole('heading', { name: '총회 기록' }).nextElementSibling;
    expect(records).toHaveTextContent(/^20:05정족수 충족20:501안건 가결$/);
  });

  it('충족을 공지한 뒤에는 개회 전에 인원이 줄어도 개회 대기로 보인다', async () => {
    assembly = {
      ...EMPTY_ASSEMBLY,
      quorum: { current: 1400, target: 1433, updatedAt: '2026-12-28T20:10:00' },
      notices: [{ id: 4, title: '개회 정족수 충족', body: '12월 28일 (월) 20:05에 채웠습니다.', createdAt: '2026-12-28T20:06:00', updatedAt: '2026-12-28T20:06:00' }],
    };
    renderPage(<AssemblyPage />);

    expect(await screen.findByText('정족수를 채웠어요. 개회를 기다리고 있어요.')).toBeInTheDocument();
    expect(screen.queryByText(/더 모이면/)).not.toBeInTheDocument();
  });

  it('개회를 선언하면 인원이 목표보다 줄어도 열린 것으로 보이고 선언 시각이 나온다', async () => {
    const at = { createdAt: '2026-12-28T20:13:00', updatedAt: '2026-12-28T20:13:00' };
    assembly = {
      ...EMPTY_ASSEMBLY,
      quorum: { current: 1400, target: 1433, updatedAt: '2026-12-28T20:20:00' },
      notices: [
        { id: 5, title: '개회 선언', body: '12월 28일 (월) 20:12에 개회를 선언했습니다.', ...at },
        { id: 4, title: '개회 정족수 충족', body: '12월 28일 (월) 20:05에 채웠습니다.', ...at },
      ],
    };
    renderPage(<AssemblyPage />);

    expect(await screen.findByText('총회가 열렸어요.')).toBeInTheDocument();
    expect(screen.getByText('정족수 충족 20:05 · 개회 선언 20:12')).toBeInTheDocument();
    expect(screen.queryByText(/더 모이면/)).not.toBeInTheDocument();
  });

  it('폐회하면 귀가 안내를 보이고, 전문은 공지와 따로 모은다', async () => {
    const at = { createdAt: '2026-12-28T21:00:00', updatedAt: '2026-12-28T21:00:00' };
    assembly = {
      ...EMPTY_ASSEMBLY,
      notices: [
        { id: 6, title: '[전문] 시국선언문', body: '선언 내용', ...at },
        { id: 5, title: '폐회', body: '12월 28일 (월) 21:00에 학생총회를 마쳤습니다.', ...at },
      ],
    };
    renderPage(<AssemblyPage />);

    expect(await screen.findByRole('link', { name: /집으로 가는 길 택시팟/ })).toHaveAttribute('href', '/assembly/taxi');
    const fullTexts = screen.getByRole('heading', { name: '선언문·결의문' }).closest('section')!;
    expect(within(fullTexts).getByText('시국선언문')).toBeInTheDocument();
    const notices = screen.getByRole('heading', { name: '공지' }).closest('section')!;
    expect(within(notices).getAllByRole('listitem')).toHaveLength(1);
    const progress = screen.getByRole('heading', { name: '진행 단계' }).closest('section')!;
    expect(within(progress).getByText('폐회', { selector: '[aria-current=step]' })).toBeInTheDocument();
  });

  it('받은 뒤 갱신이 실패하면 마지막 값을 두고 작게 알린다', async () => {
    assembly = { ...EMPTY_ASSEMBLY, quorum: { current: 300, target: 1000, updatedAt: null } };
    const queryClient = renderPage(<AssemblyPage />);
    await screen.findByRole('progressbar');

    server.use(http.get('*/assembly', () => fail(500, '서버 오류')));
    await act(() => queryClient.refetchQueries({ queryKey: assemblyQueryKeys.public() }));

    expect(await screen.findByText('최신 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30');
  });
});

describe('/assembly/sponsors', () => {
  const donations: AssemblyDonation[] = [
    { ...DONATION, id: 5, title: '간식 나눔', categories: ['SNACK', 'WARM'], status: 'ENDED' },
    { ...DONATION, id: 3, title: '키링 나눔', categories: ['GOODS'], status: 'NEEDS_CHECK' },
    { ...DONATION, id: 4, title: '교통비 모금', categories: ['MONEY'], status: 'NEEDS_CHECK', inquiryUrl: 'https://open.kakao.com/o/abc', sourceUrl: 'javascript:alert(1)' },
    DONATION,
  ];
  const titlesIn = (list: HTMLElement) => within(list).getAllByRole('heading').map(({ textContent }) => textContent);

  it('받을 수 있는 후원부터 보이고, 금전 모금은 물품과 다른 목록에 있다', async () => {
    assembly = { ...EMPTY_ASSEMBLY, donations };
    renderPage(<SponsorsPage />);

    const goods = await screen.findByRole('list', { name: '후원 목록' });
    expect(titlesIn(goods)).toEqual(['커피 후원', '키링 나눔', '간식 나눔']);
    expect(titlesIn(screen.getByRole('list', { name: '교통비·금전 모금 목록' }))).toEqual(['교통비 모금']);
    expect(screen.getAllByText('출처: 에브리타임 게시글')).toHaveLength(4);
  });

  it('분류를 고르면 여러 분류에 걸친 후원도 함께 보인다', async () => {
    assembly = { ...EMPTY_ASSEMBLY, donations };
    const user = userEvent.setup();
    renderPage(<SponsorsPage />);
    await screen.findByRole('list', { name: '후원 목록' });

    await user.click(screen.getByRole('button', { name: '방한용품' }));
    expect(titlesIn(screen.getByRole('list', { name: '후원 목록' }))).toEqual(['간식 나눔']);
    expect(screen.queryByRole('list', { name: '교통비·금전 모금 목록' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '기타' }));
    expect(screen.getByText('이 분류의 후원이 아직 없어요.')).toBeInTheDocument();
  });

  it('상세는 원문을 글자 그대로 보이고, https 가 아닌 링크는 열지 않는다', async () => {
    assembly = { ...EMPTY_ASSEMBLY, donations };
    const user = userEvent.setup();
    renderPage(<SponsorsPage />);

    await user.click(await screen.findByRole('button', { name: '교통비 모금 상세 내용 보기' }));
    const dialog = within(screen.getByRole('dialog', { name: '교통비 모금' }));
    expect(dialog.getByText('<b>후배님들 응원해요</b>')).toBeInTheDocument();
    expect(dialog.getByText('한 사람에 한 잔')).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: '문의하기 (새 창)' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(dialog.queryByRole('link', { name: /원문 게시글 보기/ })).not.toBeInTheDocument();
  });

  it('서버가 아직 후원 목록을 주지 않아도 화면이 깨지지 않는다', async () => {
    const { donations: _omitted, ...beforeDonations } = EMPTY_ASSEMBLY;
    server.use(http.get('*/assembly', () => ok(beforeDonations)));
    renderPage(<SponsorsPage />);

    expect(await screen.findByText('아직 등록된 후원이 없어요.')).toBeInTheDocument();
  });
});

describe('/assembly/taxi', () => {
  const APPROVED: AssemblyVerification = { direction: 'TO_HOME', status: 'APPROVED', maskedName: '홍*동', rejectReason: null };
  const openSponsorDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: /반월당역 택시팟 후원하기/ }));
    return screen.getByRole('dialog');
  };
  const fillSponsorForm = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
    await user.type(within(dialog).getByLabelText(/이름/), '김졸업');
    await user.type(within(dialog).getByLabelText(/연락처/), '01012345678');
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: '후원하기' }));
  };

  it.each([
    ['NONE', '택시팟 올리기'],
    ['PENDING', '인증 상태 보기'],
    ['REJECTED', '인증 다시 신청'],
  ] as const)('인증이 %s 면 재학생은 %s 로 인증 화면에 가고, 후원하기는 인증 없이 열려 있다', async (status, linkName) => {
    if (status !== 'NONE') {
      verifications = [{ direction: 'TO_HOME', status, maskedName: '홍*동', rejectReason: status === 'REJECTED' ? '사진이 흐려요' : null }];
    }
    renderPage(<TaxiPage />);

    expect(await screen.findByRole('link', { name: linkName })).toHaveAttribute('href', '/assembly/verify');
    if (status === 'REJECTED') expect(screen.getByText(/사유: 사진이 흐려요/)).toBeInTheDocument();
    expect(await screen.findByText('후원 기다리는 중')).toBeInTheDocument();
    expect(screen.getByText('교통비 12,300원')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /택시팟 후원하기/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '택시팟 올리기' })).not.toBeInTheDocument();
  });

  it('승인된 재학생은 올리기 폼을 연다', async () => {
    verifications = [APPROVED];
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    const createButton = await screen.findByRole('button', { name: '택시팟 올리기' });
    await waitFor(() => expect(createButton).toBeEnabled());
    await user.click(createButton);
    const form = screen.getByRole('form', { name: '택시팟 올리기' });
    // 인증된 방향이 하나뿐이면 그 방향만 보이고 골라져 있다.
    expect(within(form).getByRole('radio', { name: '집으로 가는 길' })).toBeChecked();
    expect(within(form).queryByRole('radio', { name: '학교로 가는 길' })).not.toBeInTheDocument();
  });

  it('한 방향에 글이 있으면 인증된 다른 방향으로 하나 더 올릴 수 있고, 두 방향을 다 올리면 길 안내가 사라진다', async () => {
    verifications = [{ ...APPROVED, direction: 'TO_SCHOOL' }, APPROVED];
    myTaxiPots = [CREATED_TAXI_POT];
    const user = userEvent.setup();
    const queryClient = renderPage(<TaxiPage />);

    const createButton = await screen.findByRole('button', { name: '택시팟 올리기' });
    await waitFor(() => expect(createButton).toBeEnabled());
    await user.click(createButton);
    const form = screen.getByRole('form', { name: '택시팟 올리기' });
    expect(within(form).getByRole('radio', { name: '학교로 가는 길' })).toBeChecked();
    expect(within(form).queryByRole('radio', { name: '집으로 가는 길' })).not.toBeInTheDocument();

    myTaxiPots = [CREATED_TAXI_POT, { ...CREATED_TAXI_POT, id: 11, direction: 'TO_SCHOOL' }];
    await act(() => queryClient.refetchQueries({ queryKey: assemblyQueryKeys.myTaxiPots() }));

    await waitFor(() => expect(screen.getAllByText('내가 올린 택시팟')).toHaveLength(2));
    expect(screen.queryByRole('heading', { name: '재학생이에요' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: '택시팟 올리기' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '졸업생이에요' })).toBeInTheDocument();
  });

  it('졸업생이 후원 의사를 밝히면 재학생에게 인원이 보이고, 거두면 사라진다', async () => {
    server.use(
      http.post('*/assembly/sponsor-intent', () => {
        sponsorIntent = { count: 1, mine: true };
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete('*/assembly/sponsor-intent', () => {
        sponsorIntent = { count: 0, mine: false };
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    await user.click(await screen.findByRole('button', { name: '후원 의사 밝히기' }));
    expect(await screen.findByText('졸업생 1명이 후원할 글을 기다리고 있어요.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '후원 의사 거두기' }));
    expect(await screen.findByRole('button', { name: '후원 의사 밝히기' })).toBeInTheDocument();
    expect(screen.queryByText(/후원할 글을 기다리고 있어요/)).not.toBeInTheDocument();
  });

  it('후원 폼은 이름·연락처·동의가 없으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    const dialog = await openSponsorDialog(user);
    await user.click(within(dialog).getByRole('button', { name: '후원하기' }));

    expect(await within(dialog).findByText('이름을 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByText('휴대전화 번호 11자리를 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByText('동의해야 후원할 수 있어요.')).toBeInTheDocument();
  });

  it('후원하면 같은 창에서 오픈채팅으로 이어지고, 닫으면 내가 후원한 택시팟이 남고 다른 글도 후원할 수 있다', async () => {
    taxiPots = [TAXI_POT, { ...TAXI_POT, id: 4, destination: '하양역' }];
    let sponsorBody: unknown = null;
    server.use(
      http.post('*/assembly/taxi-pots/3/sponsor', async ({ request }) => {
        sponsorBody = await request.json();
        const sponsored: MyTaxiPot = {
          ...TAXI_POT, status: 'MATCHED', currentMembers: 2, role: 'SPONSOR',
          openChatUrl: 'https://open.kakao.com/o/abc', sponsorName: '김졸업',
        };
        sponsoredTaxiPots = [sponsored];
        return ok(sponsored);
      }),
    );
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    const dialog = await openSponsorDialog(user);
    await fillSponsorForm(user, dialog);

    expect(await within(dialog).findByRole('heading', { name: '매칭됐어요' })).toBeInTheDocument();
    expect(sponsorBody).toEqual({ name: '김졸업', contact: '010-1234-5678', consent: true });
    const chatLink = within(dialog).getByRole('link', { name: '카카오톡 오픈채팅 열기' });
    expect(chatLink).toHaveAttribute('href', 'https://open.kakao.com/o/abc');
    expect(chatLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(dialog).getByText(/이 브라우저를 닫기 전에 채팅방에 들어가 주세요/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    const sponsoredCard = await screen.findByRole('region', { name: '매칭됐어요' });
    expect(within(sponsoredCard).getByText('내가 후원한 택시팟')).toBeInTheDocument();
    await waitFor(() => expect(within(sponsoredCard).getByRole('heading', { name: '매칭됐어요' })).toHaveFocus());
    expect(screen.getByText('내가 후원한 글이에요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /하양역 택시팟 후원하기/ })).toBeInTheDocument();
  });

  it('후원 409 는 서버 문구를 창 안에 보여 주고 목록을 새로 받는다', async () => {
    server.use(
      http.post('*/assembly/taxi-pots/3/sponsor', () => {
        taxiPots = [{ ...TAXI_POT, status: 'MATCHED', currentMembers: 2 }];
        return fail(409, '이미 매칭이 끝난 택시팟입니다.');
      }),
    );
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    const dialog = await openSponsorDialog(user);
    const requestCountBeforeSponsor = listRequestCount;
    await fillSponsorForm(user, dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('이미 매칭이 끝난 택시팟입니다.');
    await waitFor(() => expect(listRequestCount).toBeGreaterThan(requestCountBeforeSponsor));
    expect(await screen.findByText('매칭 완료')).toBeInTheDocument();
  });

  it('후원 취소는 확인을 거쳐 그 후원만 지우고 다른 후원은 남긴다', async () => {
    const sponsored: MyTaxiPot = {
      ...TAXI_POT, id: 9, status: 'MATCHED', role: 'SPONSOR', openChatUrl: 'https://open.kakao.com/o/abc', sponsorName: '김졸업',
    };
    sponsoredTaxiPots = [sponsored, { ...sponsored, id: 10 }];
    server.use(
      http.delete('*/assembly/taxi-pots/9/sponsorship', () => {
        sponsoredTaxiPots = [{ ...sponsored, id: 10 }];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderPage(<TaxiPage />);

    const [cancelButton] = await screen.findAllByRole('button', { name: /후원 취소$/ });
    await user.click(cancelButton!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '후원 취소' }));

    await waitFor(() => expect(screen.getAllByText('내가 후원한 택시팟')).toHaveLength(1));
  });

  it('재학생은 기다리다 매칭되면 후원자 이름과 열기 버튼을 본다', async () => {
    verifications = [APPROVED];
    myTaxiPots = [CREATED_TAXI_POT];
    const queryClient = renderPage(<TaxiPage />);

    expect(await screen.findByText(/매칭되면 상대에게 이 링크가 공개돼요/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '카카오톡 오픈채팅 열기' })).not.toBeInTheDocument();

    myTaxiPots = [{ ...CREATED_TAXI_POT, status: 'MATCHED', currentMembers: 2, sponsorName: '김졸업' }];
    await act(() => queryClient.refetchQueries({ queryKey: assemblyQueryKeys.myTaxiPots() }));

    const sponsorLine = await screen.findByText('김졸업님이 후원해요');
    expect(sponsorLine.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: '카카오톡 오픈채팅 열기' })).toHaveAttribute('href', 'https://open.kakao.com/o/abc');
    // 매칭된 글은 재학생이 취소할 수 없다.
    expect(screen.queryByRole('button', { name: /택시팟 취소$/ })).not.toBeInTheDocument();
  });

  it('목록에 방향과 교통수단이 나온다', async () => {
    renderPage(<TaxiPage />);
    expect(await screen.findByText(/집으로 가는 길 · 택시/)).toBeInTheDocument();
  });

  it('카카오 오픈채팅이 아닌 주소는 링크로 열지 않는다', async () => {
    verifications = [APPROVED];
    myTaxiPots = [{ ...CREATED_TAXI_POT, openChatUrl: 'https://evil.example/o/abc' }];
    renderPage(<TaxiPage />);

    expect(await screen.findByRole('button', { name: /택시팟 취소$/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /오픈채팅 열기|링크 확인/ })).not.toBeInTheDocument();
  });
});

describe('/assembly/verify', () => {
  it('빠진 항목을 알리고 보내지 않는다', async () => {
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    await user.click(await screen.findByRole('button', { name: '인증 신청' }));

    expect(await screen.findByText('이름을 입력해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('학번 8자리를 숫자로 입력해 주세요.')).toBeInTheDocument();
    expect(screen.getByText('방향을 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByText('무엇을 탔는지 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByText('학생증 사진을 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByText('영수증 사진을 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByText('동의해야 신청할 수 있어요.')).toBeInTheDocument();
  });

  it('총회 현장 사진은 학교로 가는 길에만 받는다', async () => {
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    await user.click(await screen.findByRole('radio', { name: '학교로 가는 길' }));
    expect(screen.getByRole('button', { name: '총회 현장 사진 고르기' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '인증 신청' }));
    expect(await screen.findByText('총회 현장 사진을 골라 주세요.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '집으로 가는 길' }));
    expect(screen.queryByRole('button', { name: '총회 현장 사진 고르기' })).not.toBeInTheDocument();
  });

  it('방향을 바꿨다 돌아와도 고른 현장 사진이 미리보기와 함께 남는다', async () => {
    compressPhotoMock.mockResolvedValue(new Blob(['venue'], { type: 'image/jpeg' }));
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    await user.click(await screen.findByRole('radio', { name: '학교로 가는 길' }));
    await user.upload(screen.getByTestId('venue-input'), new File(['v'], 'v.png', { type: 'image/png' }));
    expect(await screen.findByAltText('올릴 총회 현장 사진 미리보기')).toBeVisible();

    await user.click(screen.getByRole('radio', { name: '집으로 가는 길' }));
    expect(screen.getByAltText('올릴 총회 현장 사진 미리보기')).not.toBeVisible();
    await user.click(screen.getByRole('radio', { name: '학교로 가는 길' }));
    expect(screen.getByAltText('올릴 총회 현장 사진 미리보기')).toBeVisible();
  });

  it('읽지 못한 사진은 사유를 보여 준다', async () => {
    compressPhotoMock.mockRejectedValue(new Error('이 사진은 읽을 수 없어요.'));
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    await user.upload(await screen.findByTestId('student-card-input'), new File(['x'], 'card.heic', { type: 'image/heic' }));

    expect(await screen.findByText('이 사진은 읽을 수 없어요.')).toBeInTheDocument();
    expect(screen.queryByAltText('올릴 학생증 사진 미리보기')).not.toBeInTheDocument();
  });

  it('바꾸려던 사진을 읽지 못하면 앞서 고른 사진도 보내지 않는다', async () => {
    compressPhotoMock
      .mockResolvedValueOnce(new Blob(['receipt'], { type: 'image/jpeg' }))
      .mockResolvedValueOnce(new Blob(['first'], { type: 'image/jpeg' }))
      .mockRejectedValueOnce(new Error('이 사진은 읽을 수 없어요.'));
    const submitted = vi.fn();
    server.use(
      http.post('*/assembly/verification', () => {
        submitted();
        return ok({ status: 'PENDING', recoveryCode: 'ABCD-EFGH-2345' }, 201);
      }),
    );
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    const form = await screen.findByRole('form', { name: '재학생 인증 신청' });
    await user.type(within(form).getByLabelText(/이름/), '홍길동');
    await user.type(within(form).getByLabelText(/학번/), '20201234');
    await user.click(within(form).getByRole('radio', { name: '집으로 가는 길' }));
    await user.click(within(form).getByRole('radio', { name: '기차' }));
    await user.upload(screen.getByTestId('receipt-input'), new File(['r'], 'r.png', { type: 'image/png' }));
    await screen.findByAltText('올릴 영수증 사진 미리보기');
    await user.click(within(form).getByRole('checkbox'));
    await user.upload(screen.getByTestId('student-card-input'), new File(['a'], 'a.png', { type: 'image/png' }));
    await screen.findByAltText('올릴 학생증 사진 미리보기');
    await user.upload(screen.getByTestId('student-card-input'), new File(['b'], 'b.heic', { type: 'image/heic' }));
    await screen.findByText('이 사진은 읽을 수 없어요.');
    await user.click(within(form).getByRole('button', { name: '인증 신청' }));

    expect(await screen.findByText('학생증 사진을 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '학생증 사진 고르기' })).toHaveFocus();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('신청하면 줄인 사진을 보내고, 저장했다고 할 때까지 복구 코드를 남긴다', async () => {
    compressPhotoMock.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
    let submittedContentType: string | null = null;
    server.use(
      // jsdom Blob 이 섞인 본문은 여기서 읽히지 않는다 — 필드 검증은 packages/api/test/assembly.test.ts 가 한다.
      http.post('*/assembly/verification', ({ request }) => {
        submittedContentType = request.headers.get('content-type');
        verifications = [{ direction: 'TO_HOME', status: 'PENDING', maskedName: '홍*동', rejectReason: null }];
        return ok({ status: 'PENDING', recoveryCode: 'ABCD-EFGH-2345' }, 201);
      }),
    );
    const user = userEvent.setup();
    const queryClient = renderPage(<VerifyPage />);

    const form = await screen.findByRole('form', { name: '재학생 인증 신청' });
    await user.type(within(form).getByLabelText(/이름/), '홍길동');
    await user.type(within(form).getByLabelText(/학번/), '20201234');
    await user.click(within(form).getByRole('radio', { name: '집으로 가는 길' }));
    await user.click(within(form).getByRole('radio', { name: '기차' }));
    await user.upload(screen.getByTestId('receipt-input'), new File(['r'], 'r.png', { type: 'image/png' }));
    await screen.findByAltText('올릴 영수증 사진 미리보기');
    await user.upload(screen.getByTestId('student-card-input'), new File(['big'], 'card.png', { type: 'image/png' }));
    await screen.findByAltText('올릴 학생증 사진 미리보기');
    await user.click(within(form).getByRole('checkbox'));
    await user.click(within(form).getByRole('button', { name: '인증 신청' }));

    expect(await screen.findByText('ABCD-EFGH-2345')).toBeInTheDocument();
    expect(submittedContentType).toContain('multipart/form-data');

    await waitFor(() =>
      expect(queryClient.getQueryData(assemblyQueryKeys.verifications())).toMatchObject([{ status: 'PENDING' }]),
    );
    expect(screen.getByText('ABCD-EFGH-2345')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '코드를 저장했어요' }));
    expect(screen.getByRole('heading', { name: '승인을 기다리고 있어요' })).toBeInTheDocument();
    expect(screen.queryByText('ABCD-EFGH-2345')).not.toBeInTheDocument();
    // 신청한 방향은 빠지고 남은 방향만 고를 수 있다.
    expect(screen.getByRole('radio', { name: '학교로 가는 길' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: '집으로 가는 길' })).not.toBeInTheDocument();
  });

  it('거절되면 사유와 신청 폼을 함께 보여 준다', async () => {
    verifications = [{ direction: 'TO_HOME', status: 'REJECTED', maskedName: '홍*동', rejectReason: '사진이 흐려요' }];
    renderPage(<VerifyPage />);

    expect(await screen.findByText('사유: 사진이 흐려요')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: '재학생 인증 신청' })).toBeInTheDocument();
  });

  it('두 방향을 다 신청했으면 상태만 방향별로 보여 주고, 삭제는 그 방향만 보낸다', async () => {
    verifications = [
      { direction: 'TO_SCHOOL', status: 'APPROVED', maskedName: '홍*동', rejectReason: null },
      { direction: 'TO_HOME', status: 'PENDING', maskedName: '홍*동', rejectReason: null },
    ];
    let deletedDirection: string | null = null;
    server.use(
      http.delete('*/assembly/verification/me', ({ request }) => {
        deletedDirection = new URL(request.url).searchParams.get('direction');
        verifications = verifications.slice(0, 1);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderPage(<VerifyPage />);

    const pendingCard = await screen.findByRole('region', { name: '승인을 기다리고 있어요' });
    expect(screen.getByRole('region', { name: '재학생 인증이 끝났어요' })).toHaveTextContent('학교로 가는 길');
    expect(screen.queryByRole('form', { name: '재학생 인증 신청' })).not.toBeInTheDocument();

    await user.click(within(pendingCard).getByRole('button', { name: /삭제/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /삭제/ }));

    expect(await screen.findByRole('form', { name: '재학생 인증 신청' })).toBeInTheDocument();
    expect(deletedDirection).toBe('TO_HOME');
  });
});
