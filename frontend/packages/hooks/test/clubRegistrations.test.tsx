import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import type {
  MyClubRegistrationDetail,
  MyClubRegistrationSummary,
  SubmitClubRegistrationPayload,
} from '@duing/types';
import { ApiClientProvider } from '../src/api-context';
import { clubRegistrationQueryKeys } from '../src/clubRegistrationQueryKeys';
import {
  useCancelClubRegistrationMutation,
  useClubRegistrationNameCheckQuery,
  useMyClubRegistrationDetailsQuery,
  useMyClubRegistrationQuery,
  useSubmitClubRegistrationMutation,
} from '../src/clubRegistrations';
import { useNotificationSourceAwareReadMutation } from '../src/notifications';
import { shouldRetryQuery } from '../src/retry';

const BASE = 'http://localhost:8080/api/v1';
const MINE_URL = `${BASE}/me/club-registration`;
const DETAILS_URL = `${BASE}/me/club-registration/details`;
const SUBMIT_URL = `${BASE}/club-registrations`;
const NAME_URL = `${BASE}/club-registrations/name-availability`;
const apiClient = createApiClient({ baseUrl: BASE });

const pendingSummary: MyClubRegistrationSummary = {
  registrationId: 5,
  clubId: 77,
  clubName: '두잉 코딩',
  centralClub: false,
  status: 'PENDING_APPROVAL',
  rejectionReason: null,
  submittedAt: '2026-12-20T01:00:00Z',
  reviewedAt: null,
};

const rejectedDetail: MyClubRegistrationDetail = {
  ...pendingSummary,
  status: 'REJECTED',
  rejectionReason: '회칙에 회계 조항이 없습니다.',
  reviewedAt: '2026-12-22T02:00:00Z',
  category: 'ACADEMIC',
  division: null,
  college: 'IT_ENGINEERING',
  department: null,
  tagline: '코드로 함께 자라요',
  description: '매주 모여 코드를 써요',
  logoUrl: null,
  memberCount: 12,
  minMembersRequired: 1,
  members: null,
  advisor: null,
  detailsUnavailable: false,
  purged: false,
  advisorConsentConfirmed: false,
  bylawsText: null,
  bylawsCoversMembership: false,
  bylawsCoversOfficers: false,
  bylawsCoversFinance: false,
};

const collegePayload: SubmitClubRegistrationPayload = {
  name: '두잉 코딩',
  category: 'ACADEMIC',
  centralClub: false,
  division: null,
  college: 'IT_ENGINEERING',
  department: null,
  tagline: '코드로 함께 자라요',
  description: '매주 모여 코드를 써요',
  logoUrl: null,
  memberCount: 12,
  members: [],
  advisor: null,
  advisorConsentConfirmed: false,
  bylawsText: null,
  bylawsCoversMembership: false,
  bylawsCoversOfficers: false,
  bylawsCoversFinance: false,
  privacyConsent: true,
  provisionConsent: true,
  noticeConsent: true,
  sensitiveConsent: false,
};

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  };
}

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('useMyClubRegistrationQuery / useMyClubRegistrationDetailsQuery', () => {
  it('신청한 적이 없으면(data:null) 요약·상세 모두 null 이다', async () => {
    server.use(
      http.get(MINE_URL, () => HttpResponse.json({ ok: true, data: null, message: null })),
      http.get(DETAILS_URL, () => HttpResponse.json({ ok: true, data: null, message: null })),
    );
    const { result } = renderHook(
      () => ({ summary: useMyClubRegistrationQuery(), details: useMyClubRegistrationDetailsQuery(true) }),
      { wrapper: makeWrapper(newQueryClient()) },
    );

    await waitFor(() => expect(result.current.summary.isSuccess && result.current.details.isSuccess).toBe(true));
    expect(result.current.summary.data).toBeNull();
    expect(result.current.details.data).toBeNull();
  });

  it('요약은 앱 기본값(포커스 때 안 받음)을 덮어 창 포커스 때 다시 받는다 — 띄워 둔 현황이 심사 중에 머물지 않게', async () => {
    server.use(http.get(MINE_URL, () => HttpResponse.json({ ok: true, data: pendingSummary, message: null })));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
    const { result } = renderHook(() => useMyClubRegistrationQuery(), { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const observerOptions = queryClient.getQueryCache().find({ queryKey: clubRegistrationQueryKeys.mine })?.observers[0]?.options;
    expect(observerOptions?.refetchOnWindowFocus).toBe(true);
  });

  it('상세는 켜지 않으면 요청하지 않는다 — 명단 복호화 조회를 필요한 화면에서만 부른다', () => {
    const { result } = renderHook(() => useMyClubRegistrationDetailsQuery(false), {
      wrapper: makeWrapper(newQueryClient()),
    });
    // onUnhandledRequest: 'error' — 요청이 나갔다면 MSW 가 실패시킨다.
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('상세는 보는 화면이 사라지면 캐시에 남기지 않는다(gcTime 0 — 명단 개인정보)', async () => {
    server.use(http.get(DETAILS_URL, () => HttpResponse.json({ ok: true, data: rejectedDetail, message: null })));
    const queryClient = newQueryClient();
    const { result, unmount } = renderHook(() => useMyClubRegistrationDetailsQuery(true), {
      wrapper: makeWrapper(queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    unmount();

    await waitFor(() => expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)).toBeUndefined());
  });

  it('백엔드가 없으면(404 — FE 선배포·BE 롤백 중) 다시 요청하지 않는다', async () => {
    let mineRequests = 0;
    server.use(
      http.get(MINE_URL, () => {
        mineRequests += 1;
        return HttpResponse.json({ ok: false, data: null, message: '찾을 수 없습니다.' }, { status: 404 });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: 0 } } });
    const { result } = renderHook(() => useMyClubRegistrationQuery(), { wrapper: makeWrapper(queryClient) });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mineRequests).toBe(1);
  });
});

describe('useClubRegistrationNameCheckQuery', () => {
  it('앞뒤 공백을 뗀 이름으로 묻는다', async () => {
    const requestedNames: Array<string | null> = [];
    server.use(
      http.get(NAME_URL, ({ request }) => {
        requestedNames.push(new URL(request.url).searchParams.get('name'));
        return HttpResponse.json({ ok: true, data: { available: true }, message: null });
      }),
    );
    const { result } = renderHook(() => useClubRegistrationNameCheckQuery('  두잉 코딩 '), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ available: true });
    expect(requestedNames).toEqual(['두잉 코딩']);
  });

  it.each([
    ['빈 이름', '   '],
    ['100자 초과', '가'.repeat(101)],
  ])('%s 은 묻지 않는다', (_label, name) => {
    const { result } = renderHook(() => useClubRegistrationNameCheckQuery(name), {
      wrapper: makeWrapper(newQueryClient()),
    });
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('useSubmitClubRegistrationMutation — 내 신청 무효화', () => {
  it.each([
    ['성공', () => HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 }), true],
    ['실패(409)', () => HttpResponse.json({ ok: false, data: null, message: '이미 심사 중인 신청이 있습니다.' }, { status: 409 }), false],
  ])('%s 뒤에도 요약을 다시 받고 이름 확인 캐시는 무효로 만든다 — 상세 캐시는 성공했을 때만 지운다', async (_label, submitResponse, detailsRemoved) => {
    let mineRequests = 0;
    server.use(
      http.get(MINE_URL, () => {
        mineRequests += 1;
        return HttpResponse.json({ ok: true, data: mineRequests === 1 ? null : pendingSummary, message: null });
      }),
      http.post(SUBMIT_URL, submitResponse),
    );
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubRegistrationQueryKeys.details, null);
    queryClient.setQueryData(clubRegistrationQueryKeys.nameCheck('두잉 코딩'), { available: true });
    const { result } = renderHook(
      () => ({ mine: useMyClubRegistrationQuery(), submit: useSubmitClubRegistrationMutation() }),
      { wrapper: makeWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.mine.isSuccess).toBe(true));

    await act(async () => {
      await result.current.submit.mutateAsync(collegePayload).catch(() => undefined);
    });

    await waitFor(() => expect(queryClient.getQueryData(clubRegistrationQueryKeys.mine)).toEqual(pendingSummary));
    if (detailsRemoved) {
      expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)).toBeUndefined();
    } else {
      expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)?.isInvalidated).toBe(true);
    }
    expect(queryClient.getQueryState(clubRegistrationQueryKeys.nameCheck('두잉 코딩'))?.isInvalidated).toBe(true);
  });

  // '고쳐서 다시 신청' 화면은 상세를 보며 폼을 그린다 — 제출이 실패했는데 상세가 pending 으로 떨어지면 적던 폼이 다시 그려진다.
  it('실패(409)하면 화면이 보고 있는 상세 데이터를 그대로 두고 pending 으로 떨어뜨리지 않는다', async () => {
    let detailsRequests = 0;
    server.use(
      http.get(MINE_URL, () => HttpResponse.json({ ok: true, data: rejectedDetail, message: null })),
      http.get(DETAILS_URL, () => {
        detailsRequests += 1;
        return HttpResponse.json({ ok: true, data: rejectedDetail, message: null });
      }),
      http.post(SUBMIT_URL, () =>
        HttpResponse.json({ ok: false, data: null, message: '이미 심사 중인 신청이 있습니다.' }, { status: 409 }),
      ),
    );
    const queryClient = newQueryClient();
    const observedDetailStatuses: string[] = [];
    const { result } = renderHook(
      () => {
        const details = useMyClubRegistrationDetailsQuery(true);
        observedDetailStatuses.push(details.status);
        return { details, submit: useSubmitClubRegistrationMutation() };
      },
      { wrapper: makeWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.details.isSuccess).toBe(true));
    const loadedDetail = result.current.details.data;
    const statusCountBeforeSubmit = observedDetailStatuses.length;

    await act(async () => {
      await result.current.submit.mutateAsync(collegePayload).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.details.isFetching).toBe(false));

    expect(result.current.submit.isError).toBe(true);
    expect(result.current.details.data).toBe(loadedDetail);
    expect(observedDetailStatuses.slice(statusCountBeforeSubmit)).not.toContain('pending');
    expect(detailsRequests).toBe(2);
  });

  it('성공하면 만들어진 clubId 를 돌려준다', async () => {
    server.use(
      http.post(SUBMIT_URL, () => HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 })),
    );
    const { result } = renderHook(() => useSubmitClubRegistrationMutation(), { wrapper: makeWrapper(newQueryClient()) });

    let created: { clubId: number } | undefined;
    await act(async () => {
      created = await result.current.mutateAsync(collegePayload);
    });
    expect(created).toEqual({ clubId: 77 });
  });

  it('보낸 신청서(명단 개인정보)는 신청 화면이 사라지면 뮤테이션 캐시에 남기지 않는다(gcTime 0)', async () => {
    server.use(
      http.post(SUBMIT_URL, () => HttpResponse.json({ ok: true, data: { clubId: 77 }, message: null }, { status: 201 })),
    );
    const queryClient = newQueryClient();
    const { result, unmount } = renderHook(() => useSubmitClubRegistrationMutation(), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync(collegePayload);
    });
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);

    unmount();

    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
  });
});

describe('useCancelClubRegistrationMutation', () => {
  it('취소가 끝나 돌아올 때는 요약 재조회까지 끝나 있고 상세 캐시는 지워져 있다', async () => {
    let cancelled = false;
    server.use(
      http.get(MINE_URL, () => HttpResponse.json({ ok: true, data: cancelled ? null : pendingSummary, message: null })),
      http.delete(MINE_URL, () => {
        cancelled = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubRegistrationQueryKeys.details, null);
    const { result } = renderHook(
      () => ({ mine: useMyClubRegistrationQuery(), cancel: useCancelClubRegistrationMutation() }),
      { wrapper: makeWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.mine.data).toEqual(pendingSummary));

    let cachedAtResolve: unknown = 'not-resolved';
    await act(async () => {
      await result.current.cancel.mutateAsync();
      cachedAtResolve = queryClient.getQueryData(clubRegistrationQueryKeys.mine);
    });
    expect(cachedAtResolve).toBeNull();
    expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)).toBeUndefined();
  });

  it.each([
    ['실패(500)', 500, '잠시 후 다시 시도해 주세요.'],
    ['거절(409 — 그 사이 승인됨)', 409, '이미 승인된 동아리 등록 신청은 취소할 수 없습니다.'],
  ])('%s 하면 요약을 다시 받은 뒤에 실패를 돌려주고, 상세 캐시는 지우지 않고 무효로만 둔다', async (_label, status, message) => {
    let mineRequests = 0;
    server.use(
      http.get(MINE_URL, () => {
        mineRequests += 1;
        return HttpResponse.json({ ok: true, data: pendingSummary, message: null });
      }),
      http.delete(MINE_URL, () => HttpResponse.json({ ok: false, data: null, message }, { status })),
    );
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubRegistrationQueryKeys.details, rejectedDetail);
    const { result } = renderHook(
      () => ({ mine: useMyClubRegistrationQuery(), cancel: useCancelClubRegistrationMutation() }),
      { wrapper: makeWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.mine.data).toEqual(pendingSummary));

    let mineRequestsAtReject = 0;
    let rejectedMessage: string | null = null;
    await act(async () => {
      await result.current.cancel.mutateAsync().catch((cancelError: unknown) => {
        mineRequestsAtReject = mineRequests;
        rejectedMessage = cancelError instanceof Error ? cancelError.message : null;
      });
    });

    expect(rejectedMessage).toBe(message);
    expect(mineRequestsAtReject).toBe(2);
    expect(queryClient.getQueryData(clubRegistrationQueryKeys.details)).toEqual(rejectedDetail);
    expect(queryClient.getQueryState(clubRegistrationQueryKeys.details)?.isInvalidated).toBe(true);
  });
});

describe('useNotificationSourceAwareReadMutation — 등록 신청 결과 알림', () => {
  // 결과 알림은 같은 주소로 보내 띄워 둔 현황이 다시 마운트되지 않는다 — 누를 때 요약을 다시 받아야 현황이 바뀐다.
  it.each([
    { notificationType: 'CLUB_REGISTRATION_APPROVED', expectedMineRequests: 2, outcome: '요약을 다시 받는다' },
    { notificationType: 'CLUB_REGISTRATION_REJECTED', expectedMineRequests: 2, outcome: '요약을 다시 받는다' },
    { notificationType: 'RECRUITMENT_OPENED', expectedMineRequests: 1, outcome: '요약을 다시 받지 않는다' },
  ] as const)('$notificationType 알림을 읽으면 $outcome — 켜 둔 명단 상세는 어느 쪽도 다시 부르지 않는다', async ({ notificationType, expectedMineRequests }) => {
    let mineRequests = 0;
    let detailsRequests = 0;
    let readRequests = 0;
    server.use(
      http.get(MINE_URL, () => {
        mineRequests += 1;
        return HttpResponse.json({ ok: true, data: pendingSummary, message: null });
      }),
      http.get(DETAILS_URL, () => {
        detailsRequests += 1;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
      http.patch(`${BASE}/me/notifications/:notificationId/read`, () => {
        readRequests += 1;
        return HttpResponse.json({ ok: true, data: null, message: null });
      }),
    );
    // 상세 조회도 켜 둔다 — 무효화 키가 all 로 넓어지면 켜진 상세가 다시 나가 아래 단언이 깨진다(꺼 두면 넓어져도 0 이라 못 잡는다).
    const queryClient = newQueryClient();
    const { result } = renderHook(
      () => ({
        mine: useMyClubRegistrationQuery(),
        details: useMyClubRegistrationDetailsQuery(true),
        read: useNotificationSourceAwareReadMutation(),
      }),
      { wrapper: makeWrapper(queryClient) },
    );
    await waitFor(() => expect(result.current.mine.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.details.isSuccess).toBe(true));

    await act(() => result.current.read.mutateAsync({ source: 'PERSONAL', id: 9, type: notificationType }));

    await waitFor(() => expect(mineRequests).toBe(expectedMineRequests));
    // 무효화가 띄운 조회가 모두 끝난 뒤에 센다 — 넓어진 무효화의 상세 재조회가 아직 도착하지 않아 통과하는 일이 없게.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(readRequests).toBe(1);
    expect(detailsRequests).toBe(1);
  });
});
