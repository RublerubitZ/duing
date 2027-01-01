import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import type { BulkUpdateClubMembersPayload, ClubMember } from '@duing/types';
import { ApiError, createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { bulkMemberUpdate } from '@/app/manage/clubs/[clubId]/members/_lib/bulkMemberUpdate';
import { runBulkMemberAction } from '@/app/manage/clubs/[clubId]/members/_lib/runBulkMemberAction';
import { MemberBulkToolbar } from '@/app/manage/clubs/[clubId]/members/_components/MemberBulkToolbar';

// ── runBulkMemberAction: 순수 오케스트레이션 ─────────────────────────────
describe('runBulkMemberAction', () => {
  it('순차로 실행한다 — 호출 순서가 입력 순서와 같고 동시에 겹치지 않는다', async () => {
    const order: number[] = [];
    let inFlight = 0;
    let maxInFlight = 0;

    await runBulkMemberAction([10, 20, 30], async (id) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      order.push(id);
      await Promise.resolve();
      inFlight -= 1;
    });

    expect(order).toEqual([10, 20, 30]);
    expect(maxInFlight).toBe(1);
  });

  it('한 건이 실패해도 멈추지 않고 부분 실패를 수집한다', async () => {
    const result = await runBulkMemberAction([1, 2, 3], async (id) => {
      if (id === 2) throw new Error('권한이 없어요');
    });

    expect(result.succeeded).toBe(2);
    expect(result.failed).toEqual([{ id: 2, message: '권한이 없어요' }]);
  });

  it('Error 가 아닌 값으로 실패하면 기본 메시지를 담는다', async () => {
    const result = await runBulkMemberAction([1], async () => {
      throw 'boom';
    });

    expect(result.failed).toEqual([{ id: 1, message: '처리 실패' }]);
  });
});

// ── bulkMemberUpdate: 일괄 API 결과 모으기 ─────────────────────────────
describe('bulkMemberUpdate', () => {
  const roster = (count: number) =>
    Array.from({ length: count }, (_, index) => member({ memberId: index + 1, name: `부원${index + 1}` }));

  // 기수 9기로 바꾸는 작업 — 화면이 넘기는 네 가지 중 시험마다 필요한 것만 바꾼다.
  const toNinth = (overrides: Partial<Parameters<typeof bulkMemberUpdate>[1]>) => ({
    send: vi.fn(async (memberIds: number[]) => ({ updated: memberIds.length, failures: [] })),
    sendOne: vi.fn(async () => undefined),
    isApplied: (fresh: ClubMember | undefined) => fresh?.generation === 9,
    refetchMembers: vi.fn(async (): Promise<ClubMember[] | undefined> => undefined),
    ...overrides,
  });
  const failWith = (error: unknown) => vi.fn(async () => { throw error; });
  const disconnected = new ApiError(0, '인터넷 연결을 확인해주세요.', undefined, 'NETWORK');

  it('500명까지는 한 번에 보내고, 넘으면 500명씩 나눠 보내 결과를 합친다', async () => {
    const requestedSizes: number[] = [];
    const requests = toNinth({
      send: async (memberIds) => {
        requestedSizes.push(memberIds.length);
        return { updated: memberIds.length, failures: [] };
      },
    });

    expect(await bulkMemberUpdate(roster(500), requests)).toEqual({ succeeded: 500, failed: [] });
    expect(requestedSizes).toEqual([500]);

    requestedSizes.length = 0;
    expect(await bulkMemberUpdate(roster(602), requests)).toEqual({ succeeded: 602, failed: [] });
    expect(requestedSizes).toEqual([500, 102]);
    expect(requests.sendOne).not.toHaveBeenCalled();
    expect(requests.refetchMembers).not.toHaveBeenCalled();
  });

  it('나눠 보낸 요청 하나가 통째로 실패하면 그 요청의 부원만 같은 사유로 실패하고 나머지는 계속 보낸다', async () => {
    const result = await bulkMemberUpdate(roster(501), toNinth({
      send: async (memberIds) => {
        if (memberIds.length === 500) throw disconnected;
        return { updated: memberIds.length, failures: [] };
      },
    }));

    expect(result.succeeded).toBe(1);
    expect(result.failed).toHaveLength(500);
    expect(result.failed[0]).toEqual({ id: 1, name: '부원1', message: '인터넷 연결을 확인해주세요.' });
  });

  it('보낼 부원이 없으면 요청하지 않는다', async () => {
    const requests = toNinth({});
    expect(await bulkMemberUpdate([], requests)).toEqual({ succeeded: 0, failed: [] });
    expect(requests.send).not.toHaveBeenCalled();
  });

  it('서버에 일괄 API 가 없으면(405) 한 명씩 보내고, 실패한 부원은 이름과 사유로 모은다', async () => {
    const sentIds: number[] = [];
    const result = await bulkMemberUpdate(roster(3), toNinth({
      send: failWith(new ApiError(405, '지원하지 않는 요청 메서드입니다: PATCH')),
      sendOne: async (memberId) => {
        sentIds.push(memberId);
        if (memberId === 2) throw new ApiError(404, '동아리 멤버를 찾을 수 없습니다.');
      },
    }));

    expect(sentIds).toEqual([1, 2, 3]);
    expect(result).toEqual({
      succeeded: 2,
      failed: [{ id: 2, name: '부원2', message: '동아리 멤버를 찾을 수 없습니다.' }],
    });
  });

  it.each([400, 403, 404, 409])(
    '서버가 %i 로 거절하면 바뀐 부원이 없다 — 한 명씩 다시 보내지도, 명단으로 확인하지도 않고 모두 실패로 모은다',
    async (status) => {
      const requests = toNinth({ send: failWith(new ApiError(status, '거절')) });

      const result = await bulkMemberUpdate(roster(2), requests);

      expect(result).toEqual({
        succeeded: 0,
        failed: [{ id: 1, name: '부원1', message: '거절' }, { id: 2, name: '부원2', message: '거절' }],
      });
      expect(requests.sendOne).not.toHaveBeenCalled();
      expect(requests.refetchMembers).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['응답이 끊기면', disconnected],
    ['시간이 초과되면', new ApiError(0, '요청 시간이 초과되었습니다.', undefined, 'TIMEOUT')],
    ['게이트웨이 오류면', new ApiError(502, '요청 실패 (502)')],
  ])('%s 명단을 다시 받아 이미 바뀐 부원은 처리로 세고 나머지만 실패로 모은다', async (_when, error) => {
    const [first, second, third] = roster(3);
    const requests = toNinth({
      send: failWith(error),
      // 1번은 바뀌었고 2번은 그대로, 3번은 명단에 없다.
      refetchMembers: async () => [{ ...first!, generation: 9 }, second!],
    });

    const result = await bulkMemberUpdate([first!, second!, third!], requests);

    expect(result.succeeded).toBe(1);
    expect(result.failed.map(({ name }) => name)).toEqual(['부원2', '부원3']);
    // 처리됐을 수 있는 요청을 다시 보내지 않는다.
    expect(requests.sendOne).not.toHaveBeenCalled();
  });
});

// ── MemberBulkToolbar: 통합(MSW) ────────────────────────────────────────
const CLUB_ID = 7;
const BASE = 'http://localhost:8080/api/v1';
const BULK_URL = `${BASE}/clubs/${CLUB_ID}/members/bulk`;

let bulkCalls: BulkUpdateClubMembersPayload[] = [];
let failingIds: Set<number> = new Set();

const server = setupServer(
  http.patch<never, BulkUpdateClubMembersPayload>(BULK_URL, async ({ request }) => {
    const payload = await request.json();
    bulkCalls.push(payload);
    const failures = payload.memberIds
      .filter((memberId) => failingIds.has(memberId))
      .map((memberId) => ({ memberId, reason: '동아리 멤버를 찾을 수 없습니다.' }));
    return HttpResponse.json({
      ok: true,
      message: null,
      data: { updated: payload.memberIds.length - failures.length, failures },
    });
  }),
);

const apiClient = createApiClient({ baseUrl: BASE });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  bulkCalls = [];
  failingIds = new Set();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

// Radix Dialog 가 참조하는 matchMedia 를 jsdom 에 스텁한다.
beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

function member(overrides: Partial<ClubMember> = {}): ClubMember {
  return {
    memberId: 1,
    userId: 1,
    name: '홍길동',
    studentId: '20200001',
    role: 'MEMBER',
    joinedAt: '2026-05-01',
    major: '컴퓨터공학과',
    grade: 'JUNIOR',
    phoneMasked: null,
    generation: 3,
    feeStatus: 'PAID',
    ...overrides,
  };
}

const LEADER = member({ memberId: 1, name: '김회장', role: 'LEADER' });
const M2 = member({ memberId: 2, name: '이몽룡', role: 'MEMBER' });
const M3 = member({ memberId: 3, name: '성춘향', role: 'MEMBER' });

function renderToolbar(props: Partial<Parameters<typeof MemberBulkToolbar>[0]> = {}) {
  const onDone = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = (node: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{node}</ApiClientProvider>
    </QueryClientProvider>
  );
  const toolbar = (overrides: typeof props) =>
    wrapper(
      <MemberBulkToolbar
        clubId={CLUB_ID}
        members={[LEADER, M2, M3]}
        selectedIds={new Set([1, 2, 3])}
        useGeneration
        viewerRole="LEADER"
        refetchMembers={async () => undefined}
        onDone={onDone}
        {...overrides}
      />,
    );
  const utils = render(toolbar(props));
  return {
    ...utils,
    onDone,
    rerenderToolbar: (overrides: typeof props) => utils.rerender(toolbar(overrides)),
  };
}

describe('MemberBulkToolbar — 회장(LEADER) 스킵', () => {
  it('승급 시 회장은 대상에서 제외하고 요약에 표기한다', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /임원 승급/ }));

    const status = await screen.findByRole('status');
    // 한 번만 요청하고, 회장(id 1)은 보내지 않는다.
    expect(bulkCalls).toEqual([{ action: 'PROMOTE', memberIds: [2, 3] }]);
    expect(within(status).getByText(/2명 처리/)).toBeInTheDocument();
    expect(within(status).getByText(/김회장/)).toBeInTheDocument();
  });
});

describe('MemberBulkToolbar — 동일 역할 회원 제외(no-op 감사 방지)', () => {
  it('이미 임원인 회원에게는 승급 PATCH 를 보내지 않고 요약에 제외를 표기한다', async () => {
    const user = userEvent.setup();
    const officer = member({ memberId: 4, name: '박임원', role: 'OFFICER' });
    // 임원 1명 + 부원 1명 선택 → 승급.
    renderToolbar({ members: [officer, M2], selectedIds: new Set([4, 2]) });

    await user.click(screen.getByRole('button', { name: /임원 승급/ }));

    const status = await screen.findByRole('status');
    // 이미 임원인 4번은 보내지 않는다.
    expect(bulkCalls).toEqual([{ action: 'PROMOTE', memberIds: [2] }]);
    expect(within(status).getByText(/1명 처리/)).toBeInTheDocument();
    expect(within(status).getByText(/이미 임원 1명은 제외했어요/)).toBeInTheDocument();
  });

  it('모두 이미 부원이면 강등 요청을 보내지 않고 제외한 인원만 알린다', async () => {
    const user = userEvent.setup();
    renderToolbar({ members: [M2, M3], selectedIds: new Set([2, 3]) });

    await user.click(screen.getByRole('button', { name: /부원 강등/ }));

    const status = await screen.findByRole('status');
    expect(within(status).getByText(/0명 처리/)).toBeInTheDocument();
    expect(within(status).getByText(/이미 부원 2명은 제외했어요/)).toBeInTheDocument();
    expect(bulkCalls).toEqual([]);
  });

  it('임원을 강등하면 강등 작업으로 한 번에 보낸다', async () => {
    const user = userEvent.setup();
    const officer = member({ memberId: 4, name: '박임원', role: 'OFFICER' });
    renderToolbar({ members: [officer, M2], selectedIds: new Set([4, 2]) });

    await user.click(screen.getByRole('button', { name: /부원 강등/ }));

    expect(await screen.findByText(/부원 강등 — 1명 처리/)).toBeInTheDocument();
    expect(bulkCalls).toEqual([{ action: 'DEMOTE', memberIds: [4] }]);
  });
});

describe('MemberBulkToolbar — OFFICER 뷰어', () => {
  it('기수 변경만 노출되고 승급·강등·탈퇴 버튼이 없다', () => {
    renderToolbar({ viewerRole: 'OFFICER' });

    expect(screen.getByRole('button', { name: /기수 변경/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /임원 승급/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /부원 강등/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '탈퇴' })).not.toBeInTheDocument();
  });

  it('기수 일괄 변경은 회장 행을 포함해 선택 전원에게 실행된다', async () => {
    const user = userEvent.setup();
    renderToolbar({ viewerRole: 'OFFICER' });

    await user.click(screen.getByRole('button', { name: /기수 변경/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('기수'), '7');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));

    await waitFor(() =>
      expect(bulkCalls).toEqual([{ action: 'CHANGE_GENERATION', memberIds: [1, 2, 3], generation: 7 }]),
    );
  });
});

describe('MemberBulkToolbar — 기수 변경 조건부 노출', () => {
  it('useGeneration=false 면 기수 변경 버튼이 없다', () => {
    renderToolbar({ useGeneration: false });
    expect(screen.queryByRole('button', { name: /기수 변경/ })).not.toBeInTheDocument();
  });

  it('useGeneration=true 면 다이얼로그 입력 후 선택 전원에 일괄 적용한다', async () => {
    const user = userEvent.setup();
    // 회장 없이 부원 2명만 선택 — 기수는 회장도 대상이지만 여기선 부원만.
    renderToolbar({ members: [M2, M3], selectedIds: new Set([2, 3]) });

    await user.click(screen.getByRole('button', { name: /기수 변경/ }));

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText('기수');

    // 0 은 검증 실패.
    await user.type(input, '0');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));
    expect(within(dialog).getByText('기수는 1 이상의 정수여야 해요')).toBeInTheDocument();
    expect(bulkCalls).toEqual([]);

    await user.clear(input);
    await user.type(input, '5');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));

    expect(await screen.findByText(/기수 5기로 변경 — 2명 처리/)).toBeInTheDocument();
    expect(bulkCalls).toEqual([{ action: 'CHANGE_GENERATION', memberIds: [2, 3], generation: 5 }]);
  });
});

describe('MemberBulkToolbar — 기수 변경 전송 중 표기', () => {
  it('기수 변경이 진행되는 동안 다이얼로그를 전송 중(aria-busy)으로 표기한다', async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch(BULK_URL, async () => {
        await gate;
        return HttpResponse.json({ ok: true, message: null, data: { updated: 1, failures: [] } });
      }),
    );
    renderToolbar({ members: [M2], selectedIds: new Set([2]) });

    await user.click(screen.getByRole('button', { name: /기수 변경/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('기수'), '5');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));

    await waitFor(() => expect(dialog).toHaveAttribute('aria-busy', 'true'));
    release();
    expect(await screen.findByText(/기수 5기로 변경 — 1명 처리/)).toBeInTheDocument();
  });
});

describe('MemberBulkToolbar — 탈퇴 확인 경유', () => {
  it('확인 다이얼로그를 거쳐야 탈퇴가 실행되고 회장은 제외한다', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /^탈퇴/ }));

    // 아직 삭제 요청 없음.
    expect(bulkCalls).toEqual([]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/탈퇴 처리할까요/)).toBeInTheDocument();
    // 회장 제외 → 부원 2명만 대상.
    expect(within(dialog).getByText(/2명을/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '탈퇴' }));

    expect(await screen.findByText(/탈퇴 처리 — 2명 처리/)).toBeInTheDocument();
    expect(bulkCalls).toEqual([{ action: 'REMOVE', memberIds: [2, 3] }]);
  });
});

describe('MemberBulkToolbar — 부분 실패 요약', () => {
  it('일부 실패하면 처리/실패 수와 실패 대상 이름을 요약에 렌더한다', async () => {
    const user = userEvent.setup();
    failingIds = new Set([3]);
    renderToolbar({ members: [M2, M3], selectedIds: new Set([2, 3]) });

    await user.click(screen.getByRole('button', { name: /임원 승급/ }));

    const status = await screen.findByRole('status');
    await waitFor(() => expect(within(status).getByText(/1명 처리/)).toBeInTheDocument());
    expect(within(status).getByText(/1명 실패/)).toBeInTheDocument();
    // 실패 목록에 대상 이름과 서버가 준 사유가 보인다.
    expect(within(status).getByText('성춘향: 동아리 멤버를 찾을 수 없습니다.')).toBeInTheDocument();
  });

  it('요청이 끊기고 명단도 다시 받지 못하면 고른 부원 모두를 이름과 사유로 보이고, 나중에 명단에서 빠져도 이름이 남는다', async () => {
    const user = userEvent.setup();
    server.use(http.patch(BULK_URL, () => HttpResponse.error()));
    const { rerenderToolbar, onDone } = renderToolbar({ members: [M2, M3], selectedIds: new Set([2, 3]) });

    await user.click(screen.getByRole('button', { name: /^탈퇴/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '탈퇴' }));

    const status = await screen.findByRole('status');
    expect(within(status).getByText(/0명 처리/)).toBeInTheDocument();
    expect(within(status).getByText(/2명 실패/)).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledTimes(1);

    // 서버는 처리했다 — 뒤늦게 받은 명단에 그 부원이 없다.
    rerenderToolbar({ members: [M3], selectedIds: new Set() });
    expect(within(status).getByText('이몽룡: 인터넷 연결을 확인해주세요.')).toBeInTheDocument();
  });
});

describe('MemberBulkToolbar — 일괄 API 가 없는 서버', () => {
  // 화면이 서버보다 먼저 나갔거나 서버만 되돌린 상태 — 옛 서버는 이 경로에 DELETE 만 있어 405 로 답한다.
  let singleCalls: string[] = [];
  const recordSingle = async ({ request }: { request: Request }) => {
    singleCalls.push(`${request.method} ${new URL(request.url).pathname.split('/members/')[1]} ${await request.text()}`.trim());
    return new HttpResponse(null, { status: 204 });
  };
  beforeEach(() => {
    singleCalls = [];
    server.use(
      http.patch(BULK_URL, () =>
        HttpResponse.json({ ok: false, message: '지원하지 않는 요청 메서드입니다: PATCH', data: null }, { status: 405 }),
      ),
      http.patch(`${BASE}/clubs/${CLUB_ID}/members/:memberId/role`, recordSingle),
      http.patch(`${BASE}/clubs/${CLUB_ID}/members/:memberId/generation`, recordSingle),
      http.delete(`${BASE}/clubs/${CLUB_ID}/members/:memberId`, recordSingle),
    );
  });

  it('승급을 한 명씩 보내고 결과 문구는 같다', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /임원 승급/ }));

    expect(await screen.findByText(/임원 승급 — 2명 처리/)).toBeInTheDocument();
    expect(singleCalls).toEqual(['PATCH 2/role {"role":"OFFICER"}', 'PATCH 3/role {"role":"OFFICER"}']);
  });

  it('강등을 한 명씩 보낸다', async () => {
    const user = userEvent.setup();
    renderToolbar({ members: [member({ memberId: 4, name: '박임원', role: 'OFFICER' })], selectedIds: new Set([4]) });

    await user.click(screen.getByRole('button', { name: /부원 강등/ }));

    expect(await screen.findByText(/부원 강등 — 1명 처리/)).toBeInTheDocument();
    expect(singleCalls).toEqual(['PATCH 4/role {"role":"MEMBER"}']);
  });

  it('기수 변경을 회장까지 한 명씩 보낸다', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /기수 변경/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('기수'), '5');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));

    expect(await screen.findByText(/기수 5기로 변경 — 3명 처리/)).toBeInTheDocument();
    expect(singleCalls).toEqual([1, 2, 3].map((memberId) => `PATCH ${memberId}/generation {"generation":5}`));
  });

  it('탈퇴를 한 명씩 보낸다', async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole('button', { name: /^탈퇴/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '탈퇴' }));

    expect(await screen.findByText(/탈퇴 처리 — 2명 처리/)).toBeInTheDocument();
    expect(singleCalls).toEqual(['DELETE 2', 'DELETE 3']);
  });
});

describe('MemberBulkToolbar — 응답만 끊긴 요청', () => {
  beforeEach(() => server.use(http.patch(BULK_URL, () => HttpResponse.error())));

  it('새 명단에서 빠진 부원은 탈퇴 처리된 것으로, 남아 있는 부원은 실패로 알린다', async () => {
    const user = userEvent.setup();
    renderToolbar({ members: [M2, M3], selectedIds: new Set([2, 3]), refetchMembers: async () => [M3] });

    await user.click(screen.getByRole('button', { name: /^탈퇴/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '탈퇴' }));

    const status = await screen.findByRole('status');
    expect(within(status).getByText(/1명 처리/)).toBeInTheDocument();
    expect(within(status).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '성춘향: 인터넷 연결을 확인해주세요.',
    ]);
  });

  it('새 명단에서 임원이 된 부원은 승급된 것으로 알린다', async () => {
    const user = userEvent.setup();
    renderToolbar({
      members: [M2, M3],
      selectedIds: new Set([2, 3]),
      refetchMembers: async () => [{ ...M2, role: 'OFFICER' }, { ...M3, role: 'OFFICER' }],
    });

    await user.click(screen.getByRole('button', { name: /임원 승급/ }));

    const status = await screen.findByRole('status');
    expect(within(status).getByText('임원 승급 — 2명 처리')).toBeInTheDocument();
  });

  it('새 명단에서 기수가 바뀐 부원은 변경된 것으로 알린다', async () => {
    const user = userEvent.setup();
    renderToolbar({
      members: [M2, M3],
      selectedIds: new Set([2, 3]),
      refetchMembers: async () => [{ ...M2, generation: 5 }, { ...M3, generation: 5 }],
    });

    await user.click(screen.getByRole('button', { name: /기수 변경/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('기수'), '5');
    await user.click(within(dialog).getByRole('button', { name: '변경' }));

    expect(await screen.findByText('기수 5기로 변경 — 2명 처리')).toBeInTheDocument();
  });
});
