import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createApiClient } from '@duing/api';
import { adminQueryKeys, ApiClientProvider } from '@duing/hooks';
import type { AdminAssembly, AdminAssemblyDonation, AdminAssemblyTaxiPot, AdminAssemblyVerification } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { createResultImage } from '@/app/admin/assembly/_lib/resultImage';
import { AdminAssemblyPage } from '@/app/admin/assembly/_pages/AdminAssemblyPage';

// jsdom 에는 캔버스가 없다.
vi.mock('@/app/admin/assembly/_lib/resultImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/admin/assembly/_lib/resultImage')>()),
  createResultImage: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/assembly',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const makeAssembly = (overrides: Partial<AdminAssembly> = {}): AdminAssembly => ({
  info: {
    slogan: '함께 여는 총회',
    message: null,
    startsAt: '2026-12-28T18:30:00',
    entryStartsAt: null,
    place: '성산홀',
    eligibility: null,
    agenda: ['회칙 개정'],
    entryGuide: null,
  },
  quorum: { current: 400, target: 500, updatedAt: '2026-12-28T17:00:00' },
  quorumHistory: [],
  sponsorship: {
    title: null,
    body: null,
    currentAmount: 0,
    targetAmount: null,
    sponsorCount: null,
    updatedAt: null,
  },
  prepaids: [],
  notices: [],
  faqs: [],
  donations: [],
  ...overrides,
});

const makeVerification = (id: number, name: string): AdminAssemblyVerification => ({
  id,
  name,
  studentId: `2026000${id}`,
  status: 'PENDING',
  rejectReason: null,
  direction: 'TO_SCHOOL',
  transport: 'TRAIN',
  hasPhoto: true,
  createdAt: '2026-12-28T17:10:00',
  reviewedAt: null,
  reviewedByName: null,
});

let assembly = makeAssembly();
let pending: AdminAssemblyVerification[] = [];
let queryClient: QueryClient;
const requests: { method: string; path: string; body: unknown }[] = [];

const ok = (data: unknown) => HttpResponse.json({ ok: true, data, message: null });
const noContent = () => new HttpResponse(null, { status: 204 });

const server = setupServer(
  http.get('*/admin/assembly', () => ok(assembly)),
  http.get('*/admin/assembly/verifications', ({ request }) => {
    const status = new URL(request.url).searchParams.get('status');
    requests.push({ method: 'GET', path: 'verifications', body: status });
    return ok({
      content: pending,
      page: 0,
      size: 50,
      totalElements: pending.length,
      totalPages: 1,
      hasNext: false,
    });
  }),
  http.get('*/admin/assembly/verifications/:id/photos/:kind', () =>
    HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, {
      headers: { 'Content-Type': 'image/webp' },
    }),
  ),
);

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const createObjectURL = vi.fn(() => 'blob:student-card');
const revokeObjectURL = vi.fn();

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  // jsdom 에는 object URL 이 없다.
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});
afterAll(() => server.close());
beforeEach(() => {
  assembly = makeAssembly();
  pending = [];
  requests.length = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});
afterEach(() => server.resetHandlers());

function renderPage() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminAssemblyPage />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return userEvent.setup();
}

const refetchAssembly = () =>
  act(() => queryClient.invalidateQueries({ queryKey: adminQueryKeys.assembly() }));

describe('현황 — 정족수', () => {
  it('빠른 버튼은 입력값만 바꾸고, 저장할 때 보고 있던 값을 함께 보낸다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.put('*/admin/assembly/quorum', async ({ request }) => {
        bodies.push(await request.json());
        assembly = makeAssembly({ quorum: { current: 410, target: 500, updatedAt: null } });
        return noContent();
      }),
    );
    const user = renderPage();
    const input = await screen.findByLabelText('현재 인원');
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '+10' }));
    await user.click(screen.getByRole('button', { name: '+1' }));
    await user.click(screen.getByRole('button', { name: '−1' }));
    expect(input).toHaveValue('410');
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('정족수를 410명으로 저장했어요.')).toBeInTheDocument();
    expect(bodies).toEqual([
      { current: 410, target: 500, expectedCurrent: 400, expectedTarget: 500 },
    ]);
  });

  it('409 면 지금 값을 알려 주고 입력은 지킨다 — 자동으로 덮어쓰지 않는다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.put('*/admin/assembly/quorum', async ({ request }) => {
        bodies.push(await request.json());
        if (bodies.length > 1) return noContent();
        assembly = makeAssembly({ quorum: { current: 430, target: 500, updatedAt: null } });
        return HttpResponse.json({ ok: false, data: null, message: '충돌' }, { status: 409 });
      }),
    );
    const user = renderPage();
    const input = await screen.findByLabelText('현재 인원');
    await user.clear(input);
    await user.type(input, '415');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '다른 관리자가 먼저 바꿨어요. 지금 값은 430명',
    );
    expect(input).toHaveValue('415');
    expect(bodies).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({
      current: 415,
      target: 500,
      expectedCurrent: 430,
      expectedTarget: 500,
    });
  });
});

describe('현황 — 정족수 충족 시각', () => {
  const entry = (id: number, current: number, time: string) => ({
    id,
    current,
    target: 500,
    changedByName: '관리자',
    changedAt: `2026-12-28T${time}:00`,
  });

  it('처음 채운 시각을 공지로 올리고, 올린 뒤에는 다시 묻지 않는다', async () => {
    const bodies: { title: string; body: string }[] = [];
    // 19:40 의 5000 은 잘못 적고 바로 고친 값이다.
    const quorumHistory = [
      entry(5, 520, '20:20'),
      entry(4, 501, '20:05'),
      entry(3, 480, '19:41'),
      entry(2, 5000, '19:40'),
      entry(1, 470, '19:30'),
    ];
    assembly = makeAssembly({ quorumHistory });
    server.use(
      http.post('*/admin/assembly/posts', async ({ request }) => {
        const post = (await request.json()) as { title: string; body: string };
        bodies.push(post);
        assembly = makeAssembly({
          quorumHistory,
          notices: [{ id: 9, ...post, visible: true, createdAt: '2026-12-28T20:21:00', updatedAt: '2026-12-28T20:21:00' }],
        });
        return ok({ id: 9 });
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: '충족 시각 공지하기' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '충족 시각 공지하기' })).not.toBeInTheDocument(),
    );
    expect(bodies).toEqual([
      {
        type: 'NOTICE',
        title: '개회 정족수 충족',
        body: '12월 28일 (월) 20:05에 501명이 모여 개회 정족수 500명을 채웠습니다.',
        visible: true,
      },
    ]);
  });

  it('이력 50건이 모두 채운 뒤 기록이면 처음 시각을 지어내지 않는다', async () => {
    assembly = makeAssembly({
      quorumHistory: Array.from({ length: 50 }, (_, index) => entry(100 - index, 600, '21:00')),
    });
    renderPage();
    await screen.findByLabelText('현재 인원');
    expect(screen.queryByRole('button', { name: '충족 시각 공지하기' })).not.toBeInTheDocument();
  });
});

describe('현황 — 결과 이미지', () => {
  it('만든 뒤 표결 결과가 바뀌면 옛 이미지를 감추고 다시 만들게 한다', async () => {
    vi.mocked(createResultImage).mockResolvedValue(new Blob(['png']));
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: '이미지 만들기' }));
    expect(await screen.findByRole('link', { name: '이미지 저장' })).toBeInTheDocument();

    assembly = makeAssembly({
      info: { ...makeAssembly().info, agenda: ['회칙 개정 [찬성 5 · 반대 1 · 기권 2 · 가결]'] },
    });
    await refetchAssembly();
    expect(await screen.findByText(/이미지를 다시 만들어 주세요/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '이미지 저장' })).not.toBeInTheDocument();
  });
});

describe('현황 — 개회 선언·폐회', () => {
  it('확인을 거쳐야 폐회를 공지한다', async () => {
    const bodies: { title: string; body: string }[] = [];
    server.use(
      http.post('*/admin/assembly/posts', async ({ request }) => {
        bodies.push((await request.json()) as { title: string; body: string });
        return ok({ id: 9 });
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: '폐회 공지하기' }));
    expect(bodies).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: '공지하기' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      title: '폐회',
      body: expect.stringMatching(/\d{2}:\d{2}에 학생총회를 마쳤습니다\.$/),
    });
  });

  it('개회를 선언한 시각을 고쳐 공지한다', async () => {
    const bodies: { title: string; body: string }[] = [];
    server.use(
      http.post('*/admin/assembly/posts', async ({ request }) => {
        bodies.push((await request.json()) as { title: string; body: string });
        return ok({ id: 9 });
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('button', { name: '개회 선언 공지하기' }));
    const time = await screen.findByLabelText('개회를 선언한 시각');
    fireEvent.change(time, { target: { value: '' } });
    expect(screen.getByRole('button', { name: '공지하기' })).toBeDisabled();
    fireEvent.change(time, { target: { value: '2026-12-28T20:12' } });
    await user.click(screen.getByRole('button', { name: '공지하기' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      title: '개회 선언',
      body: '12월 28일 (월) 20:12에 개회를 선언했습니다.',
    });
  });
});

describe('안내', () => {
  it('저장하는 사이 다른 관리자가 바꿨으면 멈추고 알린 뒤, 다시 누르면 저장한다', async () => {
    const bodies: { agenda: string[] }[] = [];
    server.use(
      http.put('*/admin/assembly/info', async ({ request }) => {
        bodies.push((await request.json()) as { agenda: string[] });
        return noContent();
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '안내' }));
    await user.type(await screen.findByLabelText('장소'), ' 앞');
    assembly = makeAssembly({
      info: { ...makeAssembly().info, agenda: ['회칙 개정 [찬성 5 · 반대 1 · 기권 2 · 가결]'] },
    });

    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/다른 관리자가 안내를 바꿨어요/)).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
    expect(screen.getByLabelText('장소')).toHaveValue('성산홀 앞');

    // 안내를 본 뒤에 또 바뀐 값도 모르고 덮지 않는다.
    assembly = makeAssembly({
      info: { ...makeAssembly().info, agenda: ['회칙 개정 [찬성 9 · 반대 1 · 기권 2 · 가결]'] },
    });
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' })).toBeEnabled());
    expect(bodies).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
  });

  it.each([
    ['상정·발언 중', '회칙 개정 [상정·발언 중]'],
    ['개표 중', '회칙 개정 (개표 중) [찬성 0 · 반대 0 · 기권 0 · 표결 중]'],
  ])('%s을 골라 저장한다', async (label, saved) => {
    const bodies: { agenda: string[] }[] = [];
    server.use(
      http.put('*/admin/assembly/info', async ({ request }) => {
        bodies.push((await request.json()) as { agenda: string[] });
        return noContent();
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '안내' }));
    await user.selectOptions(await screen.findByLabelText('안건 1 표결 상태'), label);
    expect(screen.queryByLabelText('안건 1 찬성 표수')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.agenda).toEqual([saved]);
  });

  it('안건에 표결 상태와 표수를 적어 저장하고, 숫자가 아니면 보내지 않는다', async () => {
    const bodies: { agenda: string[] }[] = [];
    assembly = makeAssembly({
      info: { ...makeAssembly().info, agenda: ['회칙 개정', '예산 심의 [찬성 5 · 반대 1 · 기권 2 · 부결]'] },
    });
    server.use(
      http.put('*/admin/assembly/info', async ({ request }) => {
        bodies.push((await request.json()) as { agenda: string[] });
        return noContent();
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '안내' }));
    expect(await screen.findByLabelText('안건 2')).toHaveValue('예산 심의');
    expect(screen.getByLabelText('안건 2 반대 표수')).toHaveValue('1');
    expect(screen.queryByLabelText('안건 1 찬성 표수')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('안건 1 표결 상태'), '표결 중');
    expect(screen.queryByLabelText('안건 1 찬성 표수')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('안건 1 표결 상태'), '가결');
    const decidedAt = screen.getByLabelText<HTMLInputElement>('안건 1 의결 시각');
    expect(decidedAt.value).toMatch(/^\d{2}:\d{2}$/);
    fireEvent.change(decidedAt, { target: { value: '20:50' } });
    await user.selectOptions(screen.getByLabelText('안건 1 표결 상태'), '부결');
    await user.selectOptions(screen.getByLabelText('안건 1 표결 상태'), '가결');
    const approve = screen.getByLabelText('안건 1 찬성 표수');
    await user.clear(approve);
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('안건 1의 표수는 0 이상의 숫자로');
    expect(bodies).toHaveLength(0);

    await user.type(approve, '3000');
    fireEvent.change(screen.getByLabelText('안건 1 무효 표수'), { target: { value: '7' } });
    expect(screen.queryByText(/총 투표수와 달라요/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('안건 1 총 투표수'), { target: { value: '310' } });
    expect(screen.getByText(/안건 1의 표의 합이 총 투표수와 달라요/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/안건 1의 총 투표수가 표의 합보다 적어요/)).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
    await user.clear(approve);
    await user.type(approve, '300');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.agenda).toEqual([
      '회칙 개정 (총 310) (무효 7) (20:50 의결) [찬성 300 · 반대 0 · 기권 0 · 가결]',
      '예산 심의 [찬성 5 · 반대 1 · 기권 2 · 부결]',
    ]);
  });

  it('작성 중에 재조회가 와도, 다른 탭에 다녀와도 입력을 덮지 않는다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.put('*/admin/assembly/info', async ({ request }) => {
        bodies.push(await request.json());
        return noContent();
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '안내' }));
    const slogan = await screen.findByLabelText('슬로건');
    await user.clear(slogan);
    await user.type(slogan, '작성 중');

    assembly = makeAssembly({ info: { ...makeAssembly().info, slogan: '다른 관리자' } });
    await refetchAssembly();
    expect(slogan).toHaveValue('작성 중');
    expect(await screen.findByText(/다른 관리자가 안내를 바꿨어요/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '현황' }));
    await user.click(screen.getByRole('tab', { name: '안내' }));
    expect(screen.getByLabelText('슬로건')).toHaveValue('작성 중');

    await user.click(screen.getByRole('button', { name: '안건 추가' }));
    await user.type(screen.getByLabelText('안건 2'), '예산 심의');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      slogan: '작성 중',
      message: null,
      startsAt: '2026-12-28T18:30:00',
      entryStartsAt: null,
      place: '성산홀',
      eligibility: null,
      agenda: ['회칙 개정', '예산 심의'],
      entryGuide: null,
    });
  });

  it('불러오지 못하면 저장할 폼을 그리지 않는다', async () => {
    server.use(
      http.get('*/admin/assembly', () =>
        HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }),
      ),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '안내' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('서버 오류');
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
  });
});

describe('선결제', () => {
  it('남은 수량이 전체 수량보다 크면 보내지 않는다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post('*/admin/assembly/prepaids', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ok: true, data: 1, message: null }, { status: 201 });
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '선결제·금액' }));
    await user.click(await screen.findByRole('button', { name: '선결제 추가' }));
    const form = within(screen.getByRole('form', { name: '선결제 추가' }));
    await user.type(form.getByLabelText(/매장/), '카페');
    await user.type(form.getByLabelText(/품목/), '아메리카노');
    await user.type(form.getByLabelText(/전체 수량/), '10');
    await user.type(form.getByLabelText(/남은 수량/), '11');
    await user.click(form.getByRole('button', { name: '저장' }));
    expect(form.getByRole('alert')).toHaveTextContent('남은 수량은 전체 수량보다 클 수 없습니다.');
    expect(bodies).toHaveLength(0);

    await user.clear(form.getByLabelText(/남은 수량/));
    await user.type(form.getByLabelText(/남은 수량/), '10');
    await user.click(form.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(bodies).toEqual([
        {
          store: '카페',
          item: '아메리카노',
          totalQuantity: 10,
          remainingQuantity: 10,
          usageGuide: null,
          visible: true,
        },
      ]),
    );
  });
});

describe('후원 목록', () => {
  const donation: AdminAssemblyDonation = {
    id: 7,
    title: '키링 나눔',
    donor: null,
    categories: ['GOODS'],
    content: '키링 50개',
    period: null,
    pickupPlace: null,
    pickupTime: null,
    pickupMethod: null,
    caution: null,
    story: null,
    status: 'NEEDS_CHECK',
    sourceUrl: null,
    inquiryUrl: null,
    adminMemo: '업체명 비공개 요청',
    visible: true,
    updatedAt: '2026-12-28T15:00:00',
  };

  it('목록에서 상태만 바꾸면 상태만 보낸다', async () => {
    const bodies: unknown[] = [];
    assembly = makeAssembly({ donations: [donation] });
    server.use(
      http.put('*/admin/assembly/donations/7/status', async ({ request }) => {
        bodies.push(await request.json());
        return noContent();
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '후원 목록' }));
    expect(await screen.findByText('메모: 업체명 비공개 요청')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: '키링 나눔 상태' }), '소진');

    await waitFor(() => expect(bodies).toEqual([{ status: 'SOLD_OUT' }]));
  });

  it('분류가 없거나 https 가 아닌 링크면 보내지 않고, 빈칸은 null 로 보낸다', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post('*/admin/assembly/donations', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ok: true, data: 8, message: null }, { status: 201 });
      }),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '후원 목록' }));
    await user.click(await screen.findByRole('button', { name: '후원 추가' }));
    const form = within(screen.getByRole('form', { name: '후원 추가' }));
    await user.type(form.getByLabelText(/제목/), '핫팩');
    await user.type(form.getByLabelText(/후원 내용/), '핫팩 100개');
    await user.click(form.getByRole('button', { name: '저장' }));
    expect(form.getByRole('alert')).toHaveTextContent('분류를 하나 이상 골라주세요.');

    await user.click(form.getByRole('checkbox', { name: '방한용품' }));
    await user.type(form.getByLabelText('문의 링크'), 'http://example.com');
    await user.click(form.getByRole('button', { name: '저장' }));
    expect(form.getByRole('alert')).toHaveTextContent('https://');
    expect(bodies).toHaveLength(0);

    await user.clear(form.getByLabelText('문의 링크'));
    await user.click(form.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      title: '핫팩',
      categories: ['WARM'],
      status: 'NEEDS_CHECK',
      donor: null,
      inquiryUrl: null,
      adminMemo: null,
      visible: true,
    });
  });
});

describe('재학생 인증', () => {
  beforeEach(() => {
    pending = [makeVerification(1, '가학생'), makeVerification(2, '나학생')];
    server.use(
      http.post('*/admin/assembly/verifications/:id/:action', async ({ request, params }) => {
        const text = await request.text();
        requests.push({
          method: 'POST',
          path: `${String(params.id)}/${String(params.action)}`,
          body: text ? JSON.parse(text) : null,
        });
        pending = pending.filter(({ id }) => id !== Number(params.id));
        return noContent();
      }),
    );
  });
  const posts = () => requests.filter(({ method }) => method === 'POST');

  it('사진을 본 뒤에만 승인하고, 다음 신청으로 넘어가 거절까지 이어서 처리한다', async () => {
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '재학생 인증' }));
    await user.click(await screen.findByRole('button', { name: '가학생 사진 확인' }));
    expect(requests[0]).toMatchObject({ body: 'PENDING' });

    const dialog = within(await screen.findByRole('dialog'));
    const approveButton = () => dialog.getByRole('button', { name: '승인' });
    for (const label of ['학생증', '영수증', '총회 현장']) {
      expect(approveButton()).toBeDisabled();
      const photo = await dialog.findByAltText(`신청한 ${label} 사진`);
      const check = within(photo.closest('div')!.parentElement!).getByRole('checkbox');
      expect(check).toBeDisabled();
      fireEvent.load(photo);
      await user.click(check);
    }
    expect(dialog.getByRole('checkbox', { name: '기차 이용 영수증이고, 날짜와 금액이 보여요' })).toBeChecked();
    await user.click(dialog.getByRole('button', { name: '승인' }));

    expect(await dialog.findByText(/나학생/)).toBeInTheDocument();
    expect(posts()).toEqual([{ method: 'POST', path: '1/approve', body: null }]);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:student-card');
    // 다음 사람은 사진을 하나씩 확인하기 전까지 승인할 수 없다(연타 방지).
    expect(dialog.getByRole('button', { name: '승인' })).toBeDisabled();

    await user.click(dialog.getByRole('button', { name: '거절' }));
    await user.click(dialog.getByRole('button', { name: '거절하기' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('거절 사유를 입력해주세요.');
    await user.type(dialog.getByRole('textbox', { name: /거절 사유/ }), '사진 흐림');
    await user.click(dialog.getByRole('button', { name: '거절하기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts()[1]).toEqual({ method: 'POST', path: '2/reject', body: { reason: '사진 흐림' } });
    expect(revokeObjectURL).toHaveBeenCalledTimes(6);
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ['admin', 'assembly-verification-photo'] }),
    ).toHaveLength(0);
  });

  it('집으로 가는 길이면 현장 사진 없이 두 장만 확인한다', async () => {
    pending = pending.map((verification) => ({ ...verification, direction: 'TO_HOME' as const }));
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '재학생 인증' }));
    await user.click(await screen.findByRole('button', { name: '가학생 사진 확인' }));
    const dialog = within(await screen.findByRole('dialog'));

    expect(await dialog.findByAltText('신청한 영수증 사진')).toBeInTheDocument();
    expect(dialog.getAllByRole('checkbox')).toHaveLength(2);
    expect(dialog.queryByAltText('신청한 총회 현장 사진')).not.toBeInTheDocument();
  });

  it('409 면 서버 메시지를 보여 주고 목록을 다시 받는다', async () => {
    server.use(
      http.post('*/admin/assembly/verifications/:id/approve', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '이미 처리한 신청입니다.' },
          { status: 409 },
        ),
      ),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '재학생 인증' }));
    await user.click(await screen.findByRole('button', { name: '가학생 사진 확인' }));
    const dialog = within(await screen.findByRole('dialog'));
    for (const label of ['학생증', '영수증', '총회 현장']) {
      fireEvent.load(await dialog.findByAltText(`신청한 ${label} 사진`));
    }
    for (const check of dialog.getAllByRole('checkbox')) await user.click(check);
    const listCallsBefore = requests.length;
    await user.click(dialog.getByRole('button', { name: '승인' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent('이미 처리한 신청입니다.');
    await waitFor(() => expect(requests.length).toBeGreaterThan(listCallsBefore));
  });
});

describe('택시팟', () => {
  const makeTaxiPot = (overrides: Partial<AdminAssemblyTaxiPot>): AdminAssemblyTaxiPot => ({
    id: 1,
    origin: '성산홀',
    destination: '하양역',
    direction: 'TO_HOME',
    transport: 'TAXI',
    departAt: '2026-12-28T21:00:00',
    fare: null,
    note: null,
    status: 'OPEN',
    currentMembers: 1,
    openChatUrl: null,
    closeReason: null,
    createdAt: '2026-12-28T17:00:00',
    members: [],
    ...overrides,
  });
  const creator = {
    role: 'CREATOR',
    name: '가학생',
    studentId: '20260001',
    contact: null,
    active: true,
  } as const;
  const sponsor = {
    role: 'SPONSOR',
    name: '나졸업',
    studentId: null,
    contact: '01012345678',
    active: true,
  } as const;

  it('재학생은 학번, 후원 졸업생은 연락처와 함께 보여 주고 취소한 후원을 구분한다', async () => {
    server.use(
      http.get('*/admin/assembly/taxi-pots', () =>
        ok({
          content: [
            makeTaxiPot({
              id: 1,
              status: 'MATCHED',
              currentMembers: 2,
              members: [creator, sponsor],
            }),
            makeTaxiPot({ id: 2, members: [creator, { ...sponsor, active: false }] }),
            // 재학생은 매칭 전에만 취소할 수 있어, 취소된 글의 후원자는 앞서 후원을 취소한 사람이다.
            makeTaxiPot({
              id: 3,
              status: 'CANCELLED',
              members: [
                { ...creator, active: false },
                { ...sponsor, active: false },
              ],
            }),
            // 출발 뒤 서버가 자리를 비운 매칭. 앞서 취소한 후원자만 표시한다.
            makeTaxiPot({
              id: 4,
              status: 'MATCHED',
              members: [
                creator,
                { ...sponsor, name: '다졸업', active: false },
                { ...sponsor, active: false },
              ],
            }),
          ],
          page: 0,
          size: 20,
          totalElements: 4,
          totalPages: 1,
          hasNext: false,
        }),
      ),
    );
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: '택시팟' }));

    const students = await screen.findAllByText(/^재학생 가학생/);
    expect(students.map(({ textContent }) => textContent)).toEqual(
      Array(4).fill('재학생 가학생(20260001)'),
    );
    expect(screen.getAllByText(/^후원 졸업생 /).map(({ textContent }) => textContent)).toEqual([
      '후원 졸업생 나졸업(010-1234-5678)',
      '후원 졸업생 나졸업(010-1234-5678) · 후원 취소',
      '후원 졸업생 나졸업(010-1234-5678) · 후원 취소',
      '후원 졸업생 다졸업(010-1234-5678) · 후원 취소',
      '후원 졸업생 나졸업(010-1234-5678)',
    ]);
    expect(screen.queryByText(/명 참여/)).not.toBeInTheDocument();
  });
});
