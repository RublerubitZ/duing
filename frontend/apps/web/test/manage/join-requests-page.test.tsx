import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { JoinRequestSummary } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

import JoinRequestsPage from '@/app/manage/clubs/[clubId]/members/requests/page';

const CLUB_ID = 7;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

function request(overrides: Partial<JoinRequestSummary> = {}): JoinRequestSummary {
  return {
    joinRequestId: 1,
    userName: '홍길동',
    studentId: '20200001',
    major: '컴퓨터공학과',
    code: 'ABCD1234',
    generation: 12,
    status: 'PENDING',
    requestedAt: '2026-08-01T02:00:00Z',
    autoApproved: false,
    ...overrides,
  };
}

const pendingFixture: JoinRequestSummary[] = [
  request({ joinRequestId: 1, userName: '홍길동', studentId: '20200001', major: '컴퓨터공학과' }),
  request({ joinRequestId: 2, userName: '김철수', studentId: '20200002', major: '경영학과' }),
];

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  mockAddToast.mockClear();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // React 19 use(thenable) 가 동기적으로 값을 꺼내가도록 status/value 를 미리 태깅한다(members 페이지 테스트 동일 패턴).
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), {
    status: 'fulfilled' as const,
    value: paramsValue,
  });
  return render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <JoinRequestsPage params={params} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
}

describe('가입 요청 페이지 — 목록', () => {
  it('대기 중 요청의 이름·학번·학과·코드·기수·요청일을 보여준다', async () => {
    server.use(http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)));
    renderPage();

    expect(await screen.findByText('홍길동')).toBeInTheDocument();
    expect(screen.getByText('20200001')).toBeInTheDocument();
    expect(screen.getByText('컴퓨터공학과')).toBeInTheDocument();
    expect(screen.getAllByText('ABCD1234').length).toBeGreaterThan(0);
    expect(screen.getAllByText('12기').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2026.08.01').length).toBeGreaterThan(0);
    // 목록 묶음 이름은 초점을 받는 모바일에만 있다.
    expect(screen.queryByRole('group', { name: '가입 요청 목록' })).not.toBeInTheDocument();
  });

  it('요청이 없으면 빈 상태를 안내한다', async () => {
    server.use(http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json([])));
    renderPage();

    expect(await screen.findByText('대기 중인 가입 요청이 없어요')).toBeInTheDocument();
  });

  it('상태 칩을 바꾸면 그 상태로 다시 조회한다', async () => {
    const requestedStatuses: (string | null)[] = [];
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, ({ request: httpRequest }) => {
        const status = new URL(httpRequest.url).searchParams.get('status');
        requestedStatuses.push(status);
        return json(status === 'PENDING' ? pendingFixture : []);
      }),
    );
    renderPage();

    expect(await screen.findByText('홍길동')).toBeInTheDocument();
    expect(requestedStatuses[0]).toBe('PENDING');

    await userEvent.click(screen.getByRole('button', { name: '승인' }));

    await waitFor(() => expect(requestedStatuses).toContain('APPROVED'));
  });
});

describe('가입 요청 페이지 — 상세와 단건 처리', () => {
  // 상세 응답에는 마스킹만 담긴다 — 원본은 [번호 보기] 로 열람 API(감사 기록)를 거쳐야 나온다.
  it('상세를 열면 마스킹만 보이고 번호 보기로 원본을 받아오며 승인하면 목록이 갱신된다', async () => {
    let remaining = [...pendingFixture];
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(remaining)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1/phone`, () => json({ phone: '010-1234-5678' })),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/1`, () => {
        remaining = remaining.filter((each) => each.joinRequestId !== 1);
        return json({ result: 'APPROVED' });
      }),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));

    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    expect(within(panel).getByText('010-****-5678')).toBeInTheDocument();
    expect(within(panel).queryByText('010-1234-5678')).not.toBeInTheDocument();

    await userEvent.click(within(panel).getByRole('button', { name: '번호 보기' }));

    expect(await within(panel).findByText('010-1234-5678')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: '번호 보기' })).not.toBeInTheDocument();

    await userEvent.click(within(panel).getByRole('button', { name: '승인' }));

    await waitFor(() => expect(screen.queryByText('홍길동')).not.toBeInTheDocument());
    expect(mockAddToast).toHaveBeenCalledWith('가입 요청을 승인했습니다.');
  });

  it('거절은 확인 창에서 한 번 더 눌러야 처리된다', async () => {
    let listed = pendingFixture;
    let decisionBody: unknown = null;
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(listed)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: null, rejectReason: null, reviewedAt: null }),
      ),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/1`, async ({ request: httpRequest }) => {
        decisionBody = await httpRequest.json();
        listed = pendingFixture.slice(1);
        return json({ result: 'REJECTED' });
      }),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));
    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    await userEvent.click(await within(panel).findByRole('button', { name: '거절' }));
    const confirm = await screen.findByRole('dialog', { name: '홍길동 님의 가입 요청을 거절할까요?' });
    expect(decisionBody).toBeNull();

    await userEvent.click(within(confirm).getByRole('button', { name: '거절' }));
    await waitFor(() => expect(screen.queryByText('홍길동')).not.toBeInTheDocument());
    expect(decisionBody).toMatchObject({ status: 'REJECTED' });
    expect(mockAddToast).toHaveBeenCalledWith('가입 요청을 거절했습니다.');
  });

  it('번호 열람이 한도를 넘으면 서버 문구를 그대로 보여주고 마스킹을 유지한다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1/phone`, () =>
        HttpResponse.json(
          { ok: false, message: '전화번호 열람이 너무 잦습니다. 잠시 후 다시 시도해주세요.', data: null },
          { status: 429 },
        ),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));
    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    await userEvent.click(within(panel).getByRole('button', { name: '번호 보기' }));

    expect(
      await within(panel).findByText('전화번호 열람이 너무 잦습니다. 잠시 후 다시 시도해주세요.'),
    ).toBeInTheDocument();
    expect(within(panel).getByText('010-****-5678')).toBeInTheDocument();
  });

  // 번호 없는 요청자는 서버가 phoneMasked 를 null 로 내린다 — 열람 버튼 없이 빈 값만.
  it('번호가 없는 요청(phoneMasked null)은 빈 값만 보이고 번호 보기 버튼이 없다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: null, rejectReason: null, reviewedAt: null }),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));

    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    expect(within(panel).getByText('—')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: '번호 보기' })).not.toBeInTheDocument();
  });

  it('이미 가입된 부원이라 자동 거절되면 그 사실을 구분해 안내한다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/1`, () => json({ result: 'AUTO_REJECTED' })),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));
    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    await userEvent.click(within(panel).getByRole('button', { name: '승인' }));

    await waitFor(() =>
      expect(mockAddToast).toHaveBeenCalledWith('이미 가입된 부원이라 자동 거절 처리되었습니다.'),
    );
  });

  it('요청자가 이미 탈퇴한 계정이라 자동 거절되면 그 사실을 구분해 안내한다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/1`, () => json({ result: 'AUTO_REJECTED_WITHDRAWN' })),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));
    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    await userEvent.click(within(panel).getByRole('button', { name: '승인' }));

    await waitFor(() =>
      expect(mockAddToast).toHaveBeenCalledWith('탈퇴한 부원이라 자동 거절 처리되었습니다.'),
    );
  });

  it('처리에 실패하면 상세 패널 안에 서버 메시지를 그대로 보여준다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        HttpResponse.json(
          { ok: false, message: '남은 인원이 부족합니다.', data: null },
          { status: 409 },
        ),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));
    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    await userEvent.click(within(panel).getByRole('button', { name: '승인' }));

    expect(await within(panel).findByRole('alert')).toHaveTextContent('남은 인원이 부족합니다.');
  });
});

describe('가입 요청 페이지 — 자동 승인 표시', () => {
  // 운영진 손을 거치지 않고 승인된 요청이라, 표시가 없으면 승인 이력만 보고는 누가 승인했는지 알 수 없다.
  it('자동 승인된 요청은 목록 행과 상세에 자동 승인 배지를 보여준다', async () => {
    const autoApproved = request({ status: 'APPROVED', autoApproved: true });
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, ({ request: httpRequest }) => {
        const status = new URL(httpRequest.url).searchParams.get('status');
        return json(status === 'APPROVED' ? [autoApproved] : []);
      }),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({
          ...autoApproved,
          phoneMasked: '010-****-5678',
          rejectReason: null,
          reviewedAt: '2026-08-01T02:00:05Z',
        }),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '승인' }));
    const row = await screen.findByRole('row', { name: /홍길동/ });
    expect(within(row).getByText('자동 승인')).toBeInTheDocument();

    await userEvent.click(within(row).getByRole('button', { name: '홍길동 상세' }));

    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    expect(within(panel).getByText('자동 승인')).toBeInTheDocument();
  });

  it('운영진이 직접 승인한 요청에는 자동 승인 배지가 없다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.get(`*/clubs/${CLUB_ID}/join-requests/1`, () =>
        json({ ...pendingFixture[0], phoneMasked: '010-****-5678', rejectReason: null, reviewedAt: null }),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: '홍길동 상세' }));

    const panel = await screen.findByRole('complementary', { name: '홍길동 상세' });
    expect(within(panel).queryByText('자동 승인')).not.toBeInTheDocument();
    expect(screen.queryByText('자동 승인')).not.toBeInTheDocument();
  });
});

describe('가입 요청 페이지 — 일괄 승인', () => {
  it('선택한 요청을 일괄 승인하고 실패가 있으면 결과 다이얼로그로 사유를 보여준다', async () => {
    let bulkBody: unknown = null;
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/bulk-approve`, async ({ request: httpRequest }) => {
        bulkBody = await httpRequest.json();
        return json({
          approvedCount: 1,
          failures: [{ joinRequestId: 2, reason: '남은 인원이 부족합니다.' }],
        });
      }),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('checkbox', { name: '홍길동 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '김철수 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '선택 2건 일괄 승인' }));

    const resultDialog = await screen.findByRole('dialog');
    expect(within(resultDialog).getByText(/1건.*승인/)).toBeInTheDocument();
    expect(within(resultDialog).getByText(/남은 인원이 부족합니다\./)).toBeInTheDocument();
    expect(bulkBody).toEqual({ joinRequestIds: [1, 2] });
  });

  it('승인 후 목록이 갱신돼 실패 건이 빠져도 결과에는 제출 시점 이름이 남는다', async () => {
    let remaining = pendingFixture;
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(remaining)),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/bulk-approve`, () => {
        // 자동 거절·기처리로 실패한 건도 대기 목록에서는 함께 빠진다.
        remaining = [];
        return json({
          approvedCount: 1,
          failures: [{ joinRequestId: 2, reason: '이미 처리된 요청입니다.' }],
        });
      }),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('checkbox', { name: '홍길동 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '김철수 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '선택 2건 일괄 승인' }));

    const resultDialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(screen.getByText('대기 중인 가입 요청이 없어요')).toBeInTheDocument(),
    );
    expect(within(resultDialog).getByText('김철수')).toBeInTheDocument();
    expect(within(resultDialog).queryByText('요청 2')).not.toBeInTheDocument();
  });

  it('전부 성공하면 결과 다이얼로그 없이 토스트로 끝낸다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, () => json(pendingFixture)),
      http.patch(`*/clubs/${CLUB_ID}/join-requests/bulk-approve`, () =>
        json({ approvedCount: 2, failures: [] }),
      ),
    );
    renderPage();

    await userEvent.click(await screen.findByRole('checkbox', { name: '홍길동 선택' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '김철수 선택' }));
    await userEvent.click(screen.getByRole('button', { name: '선택 2건 일괄 승인' }));

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('2건을 승인했습니다.'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('대기 중이 아닌 상태에서는 선택·일괄 승인 UI 가 없다', async () => {
    server.use(
      http.get(`*/clubs/${CLUB_ID}/join-requests`, ({ request: httpRequest }) => {
        const status = new URL(httpRequest.url).searchParams.get('status');
        return json(status === 'PENDING' ? pendingFixture : [request({ status: 'APPROVED' })]);
      }),
    );
    renderPage();

    expect(await screen.findByRole('checkbox', { name: '홍길동 선택' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '승인' }));

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: '홍길동 선택' })).not.toBeInTheDocument(),
    );
  });
});
