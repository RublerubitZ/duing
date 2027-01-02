import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { type Query, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import { ApiError, createApiClient } from '@duing/api';
import { ApiClientProvider, shouldRetryQuery } from '@duing/hooks';
import { mapStatusError } from '@/app/_lib/phone-verification';
import {
  usePhoneChangeVerification,
  usePasswordResetVerification,
  usePhoneVerification,
} from '@/app/_lib/use-phone-verification';

// MSW 기반 훅 테스트 — TanStack Query 자체는 모킹하지 않고 네트워크 레벨에서 mocking 한다.
// (packages/hooks/test/interviewRound.test.tsx, authLogout.test.tsx 와 동일 패턴)

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const VALID_PHONE = '010-1234-5678';

const SESSION_FIXTURE = {
  verificationToken: 'verification-token-abc',
  code: '7K3M9PXQ',
  moNumber: '16663538',
  qrCode: null as string | null,
  expiresAt: '2026-07-10T12:05:00',
  expiresInSeconds: 300,
};

function newQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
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

function mockIssue(overrides: Partial<typeof SESSION_FIXTURE> = {}) {
  server.use(
    http.post('*/auth/phone-verifications', () =>
      HttpResponse.json({ ok: true, data: { ...SESSION_FIXTURE, ...overrides }, message: null }),
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePhoneVerification', () => {
  it('issue 성공 시 issued 로 전이하고 코드·만료초를 담는다', async () => {
    mockIssue();
    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });

    expect(result.current.status).toBe('issued');
    expect(result.current.code).toBe(SESSION_FIXTURE.code);
    expect(result.current.moNumber).toBe(SESSION_FIXTURE.moNumber);
    expect(result.current.remainingSeconds).toBe(SESSION_FIXTURE.expiresInSeconds);
    expect(result.current.verificationToken).toBe(SESSION_FIXTURE.verificationToken);
  });

  it('markSent 후 waiting 에서 폴링이 VERIFIED 를 받으면 verified 로 전이한다', async () => {
    mockIssue();
    let pollCount = 0;
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        return HttpResponse.json({
          ok: true,
          data: {
            status: pollCount < 2 ? 'PENDING' : 'VERIFIED',
            expiresInSeconds: 290,
            maskedPhone: '010-****-5678',
          },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });

    act(() => {
      result.current.markSent();
    });
    expect(result.current.status).toBe('waiting');

    // 최초 즉시 폴링 — PENDING
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.status).toBe('waiting');

    // 3초 간격 재폴링 — VERIFIED
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.status).toBe('verified');

    // VERIFIED 확정 후에는 refetchInterval=false 로 폴링이 멈춘다 — 타이머를 더 진행해도 재요청이 없다.
    const pollCountAtVerified = pollCount;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000);
    });
    expect(pollCount).toBe(pollCountAtVerified);
  });

  it('대기 40초가 지나면 stalled 가 true 가 된다', async () => {
    mockIssue();
    server.use(
      http.post('*/auth/phone-verifications/status', () =>
        HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        }),
      ),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });

    // 최초 즉시 폴링 반영
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.stalled).toBe(false);

    // 39초 시점 — 아직 stalled 아님
    await act(async () => {
      await vi.advanceTimersByTimeAsync(39000);
    });
    expect(result.current.status).toBe('waiting');
    expect(result.current.stalled).toBe(false);

    // 40초 시점 — stalled 로 전환
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(result.current.stalled).toBe(true);
  });

  it('verified 로 전이하면 stalled 는 false 다', async () => {
    mockIssue();
    server.use(
      http.post('*/auth/phone-verifications/status', () =>
        HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        }),
      ),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // 40초 동안 계속 PENDING — stalled 로 전환된 상태를 만든다
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40000);
    });
    expect(result.current.status).toBe('waiting');
    expect(result.current.stalled).toBe(true);

    // 스톨로 자동 폴링이 멈춘 상태이므로, 재확인(recheck)으로 VERIFIED 를 받으면
    // waiting 을 벗어나고 stalled 도 false 로 돌아온다.
    server.use(
      http.post('*/auth/phone-verifications/status', () =>
        HttpResponse.json({
          ok: true,
          data: { status: 'VERIFIED', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        }),
      ),
    );
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current.status).toBe('verified');
    expect(result.current.stalled).toBe(false);
  });

  it('40초 스톨 후에는 자동 폴링이 멈춘다', async () => {
    mockIssue();
    let pollCount = 0;
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        return HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });

    // 스톨 시점(40초)까지 백오프 간격(3s→5s→8s) 자동 폴링이 누적된다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45000);
    });
    expect(result.current.stalled).toBe(true);
    const pollCountAtStall = pollCount;

    // 스톨 이후에는 타이머를 더 진행해도 자동 폴링이 늘지 않는다(정지).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(pollCount).toBe(pollCountAtStall);
  });

  it('recheck 는 정지 상태에서도 단발 조회를 한 번 더 한다', async () => {
    mockIssue();
    let pollCount = 0;
    let polledStatus = 'PENDING';
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        return HttpResponse.json({
          ok: true,
          data: { status: polledStatus, expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });

    // 40초 스톨로 자동 폴링이 정지된다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45000);
    });
    expect(result.current.stalled).toBe(true);
    const pollCountAtStall = pollCount;

    // 서버는 이제 VERIFIED 를 반환한다.
    polledStatus = 'VERIFIED';

    // 정지 상태여도 recheck() 는 단발 조회를 한 번 더 수행하고, VERIFIED 면 verified 로 전이한다.
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(pollCount).toBe(pollCountAtStall + 1);
    expect(result.current.status).toBe('verified');
  });

  it('스톨 후 PENDING 재확인은 자동 폴링을 재개하지 않는다', async () => {
    mockIssue();
    let pollCount = 0;
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        return HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });

    // 40초 스톨로 자동 폴링 정지
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45000);
    });
    expect(result.current.stalled).toBe(true);

    // PENDING 인 채로 recheck → 단발 조회 1회만 늘고 스톨은 유지된다.
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });
    const pollCountAfterRecheck = pollCount;
    expect(result.current.status).toBe('waiting');
    expect(result.current.stalled).toBe(true);

    // 이후 타이머를 크게 진행해도 자동 폴링이 재개되지 않는다(수동 확인 전환 유지).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(pollCount).toBe(pollCountAfterRecheck);
  });

  it('recheck 연타는 쿨다운(5초)으로 무시되고, 쿨다운이 지나면 다시 조회한다', async () => {
    mockIssue();
    let pollCount = 0;
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        return HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45000);
    });
    expect(result.current.stalled).toBe(true);
    const pollCountAtStall = pollCount;

    // 연타 3번 — 첫 클릭만 조회하고 나머지는 쿨다운으로 무시된다.
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
      result.current.recheck();
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pollCount).toBe(pollCountAtStall + 1);
    expect(result.current.recheckCooldownSeconds).toBeGreaterThan(0);

    // 쿨다운(8초 — 서버 스톨 시점 실호출 간격 7.5초보다 넓게)이 지나면 다시 1회 조회된다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(result.current.recheckCooldownSeconds).toBe(0);
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pollCount).toBe(pollCountAtStall + 2);
  });

  it('일시적 폴링 실패 후 다음 성공 폴링에서 에러 메시지가 지워진다', async () => {
    mockIssue();
    let pollCount = 0;
    server.use(
      http.post('*/auth/phone-verifications/status', () => {
        pollCount += 1;
        // 첫 폴링만 실패 — 상태 조회는 503 을 재시도하지 않으므로 한 폴링에 핸들러가 한 번만 불린다.
        if (pollCount === 1) {
          return HttpResponse.json(
            { ok: false, data: null, message: '일시적 확인 오류', code: 'SMS_POLL_QUOTA_EXCEEDED' },
            { status: 503 },
          );
        }
        return HttpResponse.json({
          ok: true,
          data: { status: 'VERIFIED', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });

    // 최초 즉시 폴링 — 503 실패로 에러 메시지가 노출된다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.errorMessage).not.toBeNull();
    expect(result.current.status).toBe('waiting');

    // 3초 뒤 재폴링 — VERIFIED 성공으로 에러 메시지가 지워지고 verified 로 전이한다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.status).toBe('verified');
    expect(result.current.errorMessage).toBeNull();
  });

  it('하루 몫 초과 503 은 운영 재시도 정책에서도 안내가 뜨고, 재조회 중에도 사라지지 않는다', async () => {
    mockIssue();
    const quotaMessage = mapStatusError(new ApiError(503, 'x', undefined, 'SMS_POLL_NETWORK_QUOTA_EXCEEDED'));
    // 2.5초 안의 재조회에 200 PENDING 을 주는 서버(거절도 세션 간격을 쓰던 이전 버전)에서도 안내가 떠야 한다.
    let lastCheckedAt = -Infinity;
    server.use(
      http.post('*/auth/phone-verifications/status', async () => {
        await delay(100);
        if (Date.now() - lastCheckedAt < 2_500) {
          return HttpResponse.json({
            ok: true,
            data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
            message: null,
          });
        }
        lastCheckedAt = Date.now();
        return HttpResponse.json(
          { ok: false, data: null, message: '서버 문구', code: 'SMS_POLL_NETWORK_QUOTA_EXCEEDED' },
          { status: 503 },
        );
      }),
    );
    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(
        new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery } } }),
      ),
    });
    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.errorMessage).toBe(quotaMessage);

    // 50ms 간격으로 10초 — 재조회가 세 번 도는 동안 한 번이라도 비면 배너가 깜빡인 것이다.
    const seenMessages = new Set<string | null>();
    for (let step = 0; step < 200; step += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      seenMessages.add(result.current.errorMessage);
    }
    expect([...seenMessages]).toEqual([quotaMessage]);

    // 자동 확인이 멈춘 뒤 [지금 확인]도 503 이면 안내가 그대로다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(35_000);
    });
    expect(result.current.stalled).toBe(true);
    // 이 가짜 서버는 2.5초 안의 재조회에 PENDING 을 주므로 마지막 자동 조회와 간격을 띄운다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    const checkedAtBeforeRecheck = lastCheckedAt;
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(lastCheckedAt).toBeGreaterThan(checkedAtBeforeRecheck);
    expect(result.current.errorMessage).toBe(quotaMessage);
  });

  it('재발급 실패 안내는 대기로 넘어가면 지워지고, 첫 조회 중에 실패한 안내는 조회 성공에 지워지지 않는다', async () => {
    mockIssue();
    server.use(
      http.post('*/auth/phone-verifications/status', async () => {
        await delay(500);
        return HttpResponse.json({
          ok: true,
          data: { status: 'PENDING', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );
    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });
    await act(async () => {
      await result.current.issue(false);
    });
    server.use(
      http.post('*/auth/phone-verifications', () =>
        HttpResponse.json({ ok: false, data: null, message: '재발급 실패' }, { status: 500 }),
      ),
    );

    await act(async () => {
      await result.current.issue(false);
    });
    expect(result.current.errorMessage).not.toBeNull();
    act(() => {
      result.current.markSent();
    });
    expect(result.current.errorMessage).toBeNull();

    // 첫 조회(500ms)가 끝나기 전에 재발급이 실패한다.
    await act(async () => {
      await result.current.issue(false);
    });
    const reissueError = result.current.errorMessage;
    expect(reissueError).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(result.current.errorMessage).toBe(reissueError);
  });

  it('remainingSeconds 가 0 이 되면 expired 로 전이한다', async () => {
    mockIssue({ expiresInSeconds: 2 });
    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });
    expect(result.current.remainingSeconds).toBe(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(result.current.status).toBe('expired');
  });

  it('phone 이 바뀌면 idle 로 리셋된다(verified 였어도)', async () => {
    mockIssue();
    server.use(
      http.post('*/auth/phone-verifications/status', () =>
        HttpResponse.json({
          ok: true,
          data: { status: 'VERIFIED', expiresInSeconds: 290, maskedPhone: '010-****-5678' },
          message: null,
        }),
      ),
    );

    const { result, rerender } = renderHook(
      ({ phone }: { phone: string }) => usePhoneVerification(phone),
      { wrapper: makeWrapper(newQueryClient()), initialProps: { phone: VALID_PHONE } },
    );

    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.status).toBe('verified');

    rerender({ phone: '010-9999-8888' });

    expect(result.current.status).toBe('idle');
    expect(result.current.verificationToken).toBeNull();
  });

  it('발급 응답 도착 전에 번호가 바뀌면 그 응답을 무시한다(stale 가드)', async () => {
    // 발급(POST) 응답을 수동 release 전까지 지연시켜, 응답 in-flight 중 번호 변경 상황을 재현한다.
    let releaseIssue: () => void = () => {};
    const issueGate = new Promise<void>((resolve) => {
      releaseIssue = resolve;
    });
    server.use(
      http.post('*/auth/phone-verifications', async () => {
        await issueGate;
        return HttpResponse.json({ ok: true, data: SESSION_FIXTURE, message: null });
      }),
    );

    const { result, rerender } = renderHook(
      ({ phone }: { phone: string }) => usePhoneVerification(phone),
      { wrapper: makeWrapper(newQueryClient()), initialProps: { phone: VALID_PHONE } },
    );

    // 번호 A 로 발급 시작 (응답은 아직 지연 상태)
    let issuePromise: Promise<void> | undefined;
    act(() => {
      issuePromise = result.current.issue(false);
    });

    // 응답 도착 전에 번호를 B 로 변경 (previousPhoneRef 리셋 + latestPhoneRef=B)
    rerender({ phone: '010-9999-8888' });

    // 뒤늦게 A 응답을 release → stale 가드가 무시해야 한다
    releaseIssue();
    await act(async () => {
      await issuePromise;
      await vi.advanceTimersByTimeAsync(0);
    });

    // A 세션이 적용되지 않고 idle 유지 — 세션/코드/쿨다운 미세팅으로 즉시 재발급 가능(dead-end 아님)
    expect(result.current.status).toBe('idle');
    expect(result.current.session).toBeNull();
    expect(result.current.verificationToken).toBeNull();
    expect(result.current.code).toBe('');
    expect(result.current.resendCooldownSeconds).toBe(0);
    expect(result.current.canIssue).toBe(true);
  });

  it('잘못된 번호 형식으로 issue 하면 에러 메시지를 세팅하고 발급하지 않는다', async () => {
    let issueCalled = false;
    server.use(
      http.post('*/auth/phone-verifications', () => {
        issueCalled = true;
        return HttpResponse.json({ ok: true, data: SESSION_FIXTURE, message: null });
      }),
    );

    const { result } = renderHook(() => usePhoneVerification('010-1234-567'), {
      wrapper: makeWrapper(newQueryClient()),
    });

    await act(async () => {
      await result.current.issue(false);
    });

    expect(result.current.status).toBe('idle');
    expect(result.current.errorMessage).not.toBeNull();
    expect(issueCalled).toBe(false);
  });

  it('발급 60초 쿨다운 동안 canIssue 가 false 다', async () => {
    mockIssue();
    const { result } = renderHook(() => usePhoneVerification(VALID_PHONE), {
      wrapper: makeWrapper(newQueryClient()),
    });

    expect(result.current.canIssue).toBe(true);

    await act(async () => {
      await result.current.issue(false);
    });

    expect(result.current.resendCooldownSeconds).toBe(60);
    expect(result.current.canIssue).toBe(false);
  });
});

describe('usePhoneChangeVerification', () => {
  it('발급이 인증 전용 엔드포인트로 나가고 세션을 잡는다', async () => {
    server.use(
      http.post('*/users/me/phone-verifications', () =>
        HttpResponse.json({ ok: true, data: SESSION_FIXTURE, message: null }, { status: 201 })),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => usePhoneChangeVerification(VALID_PHONE), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => { await result.current.issue(false); });
    expect(result.current.status).toBe('issued');
    expect(result.current.code).toBe(SESSION_FIXTURE.code);
  });

  it('타인 소유 번호(409)면 변경 문맥의 안내를 보여준다', async () => {
    server.use(
      http.post('*/users/me/phone-verifications', () =>
        HttpResponse.json(
          { ok: false, data: null, message: '이미 가입된 휴대폰 번호입니다.', code: 'PHONE_ALREADY_REGISTERED' },
          { status: 409 })),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => usePhoneChangeVerification(VALID_PHONE), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => { await result.current.issue(false); });
    expect(result.current.errorMessage).toBe('이미 다른 계정에서 사용 중인 번호예요.');
  });
});

describe('usePasswordResetVerification', () => {
  it('학번으로 발급하면 마스킹 번호를 노출하고 폴링 준비 상태가 된다', async () => {
    server.use(
      http.post('*/auth/password-resets', () =>
        HttpResponse.json(
          { ok: true, data: { ...SESSION_FIXTURE, maskedPhone: '010-****-5678' }, message: null },
          { status: 202 })),
    );
    const queryClient = newQueryClient();
    const { result } = renderHook(() => usePasswordResetVerification('20240001'), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => { await result.current.issue(false); });
    expect(result.current.status).toBe('issued');
    expect(result.current.maskedPhone).toBe('010-****-5678');
  });

  it('학번이 8자리가 아니면 발급하지 않고 안내한다', async () => {
    const queryClient = newQueryClient();
    const { result } = renderHook(() => usePasswordResetVerification('2024'), {
      wrapper: makeWrapper(queryClient),
    });
    expect(result.current.canIssue).toBe(false);
    await act(async () => { await result.current.issue(false); });
    expect(result.current.errorMessage).toBe('학번은 8자리 숫자여야 해요.');
  });

  it('학번이 바뀌면 진행 중이던 인증이 리셋된다', async () => {
    server.use(
      http.post('*/auth/password-resets', () =>
        HttpResponse.json(
          { ok: true, data: { ...SESSION_FIXTURE, maskedPhone: '010-****-5678' }, message: null },
          { status: 202 })),
    );
    const queryClient = newQueryClient();
    const { result, rerender } = renderHook(({ sid }) => usePasswordResetVerification(sid), {
      wrapper: makeWrapper(queryClient), initialProps: { sid: '20240001' },
    });
    await act(async () => { await result.current.issue(false); });
    expect(result.current.status).toBe('issued');
    rerender({ sid: '20240002' });
    expect(result.current.status).toBe('idle');
  });
});

describe('화면을 떠났다 돌아올 때', () => {
  function changeVisibility(visibilityState: DocumentVisibilityState) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibilityState });
    // React Query 는 window 에서 듣는다 — 브라우저처럼 document 에서 올라가게 한다.
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
  }

  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState');
  });

  // 한 act 안에서는 화면이 다시 그려지지 않아 자동 확인이 제때 멈추지 않는다 — 0.5초씩 끊어 흘린다.
  async function advance(milliseconds: number) {
    for (let remaining = milliseconds; remaining >= 0; remaining -= 500) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(Math.min(500, remaining));
      });
    }
  }

  // 화면마다 발급 주소는 다르지만 상태 확인은 같다. reply 가 조회 순서(1부터)마다 답을 정한다.
  function mockServer(reply: (pollCount: number) => 'PENDING' | 'VERIFIED' | 'QUOTA_EXCEEDED' = () => 'PENDING') {
    const polledAt: number[] = [];
    const issued = { ok: true, data: { ...SESSION_FIXTURE, maskedPhone: '010-****-5678' }, message: null };
    server.use(
      http.post('*/auth/phone-verifications', () => HttpResponse.json(issued)),
      http.post('*/users/me/phone-verifications', () => HttpResponse.json(issued)),
      http.post('*/auth/password-resets', () => HttpResponse.json(issued)),
      http.post('*/auth/phone-verifications/status', () => {
        polledAt.push(Date.now());
        const status = reply(polledAt.length);
        if (status === 'QUOTA_EXCEEDED') {
          return HttpResponse.json(
            { ok: false, data: null, message: '한도 초과', code: 'SMS_POLL_QUOTA_EXCEEDED' },
            { status: 503 },
          );
        }
        return HttpResponse.json({
          ok: true,
          data: { status, expiresInSeconds: 200, maskedPhone: '010-****-5678' },
          message: null,
        });
      }),
    );
    return polledAt;
  }

  async function renderWaiting(
    useVerification = () => usePhoneVerification(VALID_PHONE),
    refetchOnReconnect: false | ((query: Query) => boolean) = false,
  ) {
    // providers.tsx 와 같은 기본값 — 창으로 돌아와도 기본은 다시 묻지 않는다.
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { networkMode: 'always', retry: shouldRetryQuery, refetchOnWindowFocus: false, refetchOnReconnect },
      },
    });
    const { result } = renderHook(useVerification, { wrapper: makeWrapper(queryClient) });
    await act(async () => {
      await result.current.issue(false);
    });
    act(() => {
      result.current.markSent();
    });
    await advance(0);
    return result;
  }

  it.each([
    ['회원가입', () => usePhoneVerification(VALID_PHONE)],
    ['전화번호 변경', () => usePhoneChangeVerification(VALID_PHONE)],
    ['비밀번호 재설정', () => usePasswordResetVerification('20240001')],
  ])('%s — 문자 앱에 1분 다녀오는 동안은 묻지 않고, 돌아오면 바로 한 번 물어 인증을 마친다', async (_screen, useVerification) => {
    const polledAt = mockServer((pollCount) => (pollCount === 1 ? 'PENDING' : 'VERIFIED'));
    const result = await renderWaiting(useVerification);
    expect(polledAt).toHaveLength(1);

    changeVisibility('hidden');
    await advance(60_000);
    expect(polledAt).toHaveLength(1);

    changeVisibility('visible');
    await advance(0);
    expect(polledAt).toHaveLength(2);
    expect(result.current.status).toBe('verified');
  });

  it('돌아온 뒤에도 아직이면 보고 있는 시간 40초를 채울 때까지 자동 확인을 잇는다', async () => {
    const polledAt = mockServer();
    const result = await renderWaiting();
    await advance(1_000);
    changeVisibility('hidden');
    await advance(60_000);
    changeVisibility('visible');

    await advance(38_000);
    expect(result.current.stalled).toBe(false);
    await advance(1_000);
    expect(result.current.stalled).toBe(true);
    expect(polledAt).toHaveLength(9);
  });

  it.each(['PENDING', 'QUOTA_EXCEEDED'] as const)(
    '다음 확인 차례가 되기 전에 들락거리면 더 묻지 않는다(응답 %s)',
    async (status) => {
      const polledAt = mockServer(() => status);
      await renderWaiting();

      for (let round = 0; round < 10; round += 1) {
        await advance(100);
        changeVisibility('hidden');
        await advance(100);
        changeVisibility('visible');
      }
      expect(polledAt).toHaveLength(1);

      await advance(1_000);
      expect(polledAt).toHaveLength(2);
    },
  );

  it('확인 간격이 8초로 늘어난 뒤에는 5초 다녀와도 더 묻지 않고, 8초째에 묻는다', async () => {
    const polledAt = mockServer();
    await renderWaiting();
    await advance(27_000);
    expect(polledAt).toHaveLength(8);

    changeVisibility('hidden');
    await advance(5_000);
    changeVisibility('visible');
    await advance(0);
    expect(polledAt).toHaveLength(8);

    await advance(3_000);
    expect(polledAt).toHaveLength(9);
  });

  it('실패한 조회를 재연결 때 다시 받는 앱 기본값에서도, 한도 초과 동안 연결이 끊겼다 붙기를 되풀이해도 더 묻지 않는다', async () => {
    const polledAt = mockServer(() => 'QUOTA_EXCEEDED');
    await renderWaiting(undefined, ({ state }) => state.status === 'error' && state.data === undefined);

    for (let round = 0; round < 10; round += 1) {
      act(() => {
        window.dispatchEvent(new Event('offline'));
        window.dispatchEvent(new Event('online'));
      });
      await advance(200);
    }
    expect(polledAt).toHaveLength(1);

    await advance(1_000);
    expect(polledAt).toHaveLength(2);
  });

  it('계속 보고 있으면 자동 확인은 9번에서 멈춘다', async () => {
    const polledAt = mockServer();
    await renderWaiting();
    await advance(60_000);
    expect(polledAt).toHaveLength(9);
  });

  it('인증 시간 내내 들락거려도 자동 확인은 10번에서 멈추고 [지금 확인]으로 넘어간다', async () => {
    const polledAt = mockServer();
    const result = await renderWaiting();
    for (let round = 0; round < 30; round += 1) {
      changeVisibility('hidden');
      await advance(8_500);
      changeVisibility('visible');
      await advance(500);
    }
    expect(polledAt).toHaveLength(10);
    expect(result.current.status).toBe('waiting');
    expect(result.current.stalled).toBe(true);

    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(polledAt).toHaveLength(11);
  });

  it('타이머가 멈춰 있던 화면도 돌아오면 남은 시간·재발급 대기를 실제 시각에 맞춘다', async () => {
    mockServer();
    const result = await renderWaiting();
    expect(result.current.remainingSeconds).toBe(300);
    expect(result.current.canIssue).toBe(false);

    changeVisibility('hidden');
    vi.setSystemTime(Date.now() + 199_000); // iOS 는 떠난 동안 타이머를 부르지 않는다 — 시각만 흐른다
    changeVisibility('visible');
    await advance(1_000);

    expect(result.current.remainingSeconds).toBe(100);
    expect(result.current.canIssue).toBe(true);
    expect(result.current.stalled).toBe(false);
  });

  it('[지금 확인]을 누르고 타이머가 멈춘 채 8초를 보내도 돌아오면 다시 누를 수 있다', async () => {
    mockServer();
    const result = await renderWaiting();
    await advance(40_000);
    expect(result.current.stalled).toBe(true);
    await act(async () => {
      result.current.recheck();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.recheckCooldownSeconds).toBe(8);

    changeVisibility('hidden');
    vi.setSystemTime(Date.now() + 7_000);
    changeVisibility('visible');
    await advance(1_000);
    expect(result.current.recheckCooldownSeconds).toBe(0);
  });

  it('떠난 사이 인증 코드가 만료됐으면 돌아와 만료 안내를 보여주고 더 묻지 않는다', async () => {
    const polledAt = mockServer();
    const result = await renderWaiting();

    changeVisibility('hidden');
    vi.setSystemTime(Date.now() + 300_000);
    changeVisibility('visible');
    await advance(1_000);
    expect(result.current.status).toBe('expired');

    await advance(60_000);
    expect(polledAt.length).toBeLessThanOrEqual(2);
  });
});
