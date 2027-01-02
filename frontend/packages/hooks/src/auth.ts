import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { selectIsAuthenticated, useAuthStore } from '@duing/stores';
import type {
  ChangePasswordPayload,
  ChangePhonePayload,
  CompletePasswordResetPayload,
  KakaoLinkStatus,
  KakaoLoginPayload,
  LinkKakaoPayload,
  LoginPayload,
  MySession,
  RequestPasswordResetPayload,
  SignupPayload,
  StartPhoneVerificationPayload,
  UpdateProfilePayload,
  User,
} from '@duing/types';
import { useApiClient } from './api-context';
import { authQueryKeys } from './authQueryKeys';
import { retryUnlessStatuses } from './retry';
import { userQueryKeys } from './userQueryKeys';

export function useSignupMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: (payload: SignupPayload) => client.auth.signup(payload),
  });
}

// 로그인 응답으로 세션을 연다 — 학번 로그인과 카카오 로그인이 함께 쓴다.
function openSession(queryClient: QueryClient, setSession: (user: User) => void, user: User): void {
  // 로그인 페이지가 세션 보유 상태에서도 열리므로(사용자 전환), 이전 계정의 캐시가
  // 새 계정 화면에 노출되지 않도록 로그아웃 경로들과 동일하게 비운 뒤 세션을 연다.
  queryClient.clear();
  // 로그인 응답의 user 는 /users/me 와 같은 서버 표현(UserResponse)이다 — 비운 자리에
  // 심어 두면 로그인 직후 열리는 화면이 같은 정보를 다시 받아오지 않는다. 세션을 열기
  // 전에 심어야 이미 마운트된 소비자가 활성화 전이에서 요청을 내지 않는다.
  queryClient.setQueryData(userQueryKeys.me(), user);
  setSession(user);
}

export function useLoginMutation() {
  const client = useApiClient();
  const setSession = useAuthStore((s) => s.setSession);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: LoginPayload) => client.auth.login(payload),
    onSuccess: (user) => openSession(queryClient, setSession, user),
  });
}

export function useKakaoLoginMutation() {
  const client = useApiClient();
  const setSession = useAuthStore((s) => s.setSession);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: KakaoLoginPayload) => client.auth.kakaoLogin(payload),
    onSuccess: (kakaoLoginResult) => {
      // 연결되지 않은 카카오 계정이면 세션이 없다 — 연결 증표만 돌아온다.
      if (kakaoLoginResult.linked && kakaoLoginResult.user !== null) {
        openSession(queryClient, setSession, kakaoLoginResult.user);
      }
    },
  });
}

export function useKakaoLinkTicketMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: (code: string) => client.auth.issueKakaoLinkTicket(code),
  });
}

export function useKakaoLinkQuery() {
  const client = useApiClient();
  const isAuthenticated = useAuthStore(selectIsAuthenticated);
  return useQuery<KakaoLinkStatus>({
    queryKey: userQueryKeys.kakaoLink(),
    queryFn: () => client.users.kakaoLink(),
    enabled: isAuthenticated,
  });
}

export function useLinkKakaoMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LinkKakaoPayload) => client.users.linkKakao(payload),
    // 실패해도 다시 읽는다 — 타임아웃·오프라인으로 끊긴 요청은 서버에서 연결됐을 수 있다.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: userQueryKeys.kakaoLink() });
    },
  });
}

export function useUnlinkKakaoMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.users.unlinkKakao(),
    // onSettled — 실패해도 다시 조회해 화면이 실제 상태를 따라가게 한다.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: userQueryKeys.kakaoLink() });
    },
  });
}

export function useLogout() {
  const client = useApiClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();
  return async () => {
    useAuthStore.setState({ isLoggingOut: true });
    try {
      await client.auth.logout();
    } finally {
      useAuthStore.setState({ isLoggingOut: false });
    }
    await clearSession();
    queryClient.clear();
  };
}

/**
 * 내 정보. 웹(SSR)에서는 이 결과의 어떤 값으로든(data·isLoading·isError·status …) 분기하는 렌더에 하이드레이션 게이트
 * (apps/web 의 useHydrated)를 둔다 — 셸의 부팅 세션 복원이 본문 하이드레이션 전에 이 조회를 등록하거나 끝내 첫 렌더가
 * 서버 HTML 과 갈린다(#1003·#1496).
 *
 * refetchOnWindowFocus — 다른 탭에서 내 정보를 고치고 돌아왔을 때 바로 따라가야 하는 화면만 'always' 로 켠다(앱 기본은 끔).
 */
export function useMeQuery({ refetchOnWindowFocus = false }: { refetchOnWindowFocus?: false | 'always' } = {}) {
  const client = useApiClient();
  const isAuthenticated = useAuthStore(selectIsAuthenticated);
  return useQuery<User>({
    queryKey: userQueryKeys.me(),
    queryFn: () => client.users.me(),
    enabled: isAuthenticated,
    refetchOnWindowFocus,
  });
}

export function useMySessionsQuery() {
  const client = useApiClient();
  const isAuthenticated = useAuthStore(selectIsAuthenticated);
  return useQuery<MySession[]>({
    queryKey: userQueryKeys.sessions(),
    queryFn: () => client.users.sessions(),
    enabled: isAuthenticated,
  });
}

export function useRevokeSessionMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: number) => client.users.revokeSession(sessionId),
    // onSettled — 실패(404: 이미 폐기된 세션 등)에도 목록을 재조회해 유령 행이 남지 않게 한다.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: userQueryKeys.sessions() });
    },
  });
}

export function useLogoutAllMutation() {
  const client = useApiClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      useAuthStore.setState({ isLoggingOut: true });
      return client.users.logoutAllSessions();
    },
    // clearSession 은 상태를 동기로 먼저 내리므로(저장소 정리만 비동기) onSuccess 가 동기로 끝나 onSettled
    // 순서와 무관하게 창이 없다 — await 하면 clearToken 실패가 onSuccess 를 거절시키는 unhandled 구조가 된다.
    onSuccess: () => {
      void clearSession().catch(() => {});
      queryClient.clear();
    },
    // 플래그는 onSuccess·onError 뒤에 내린다 — mutationFn 의 finally 로 내리면 세션 정리 전 마이크로태스크 창이 남는다(#845).
    onSettled: () => {
      useAuthStore.setState({ isLoggingOut: false });
    },
  });
}

export function useUpdateProfileMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => client.users.updateProfile(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userQueryKeys.me() });
    },
  });
}

export function useChangePasswordMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: (payload: ChangePasswordPayload) => client.users.changePassword(payload),
  });
}

export function useWithdrawAccountMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: () => client.users.withdraw(),
  });
}

export function useStartPhoneVerificationMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: ({ payload, includeQr }: { payload: StartPhoneVerificationPayload; includeQr: boolean }) =>
      client.auth.startPhoneVerification(payload, includeQr),
  });
}

export function useStartPhoneChangeVerificationMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: ({ payload, includeQr }: { payload: StartPhoneVerificationPayload; includeQr: boolean }) =>
      client.users.startPhoneChangeVerification(payload, includeQr),
  });
}

export function useChangePhoneMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ChangePhonePayload) => client.users.changePhone(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userQueryKeys.me() });
    },
  });
}

export function useRequestPasswordResetMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: ({ payload, includeQr }: { payload: RequestPasswordResetPayload; includeQr: boolean }) =>
      client.auth.requestPasswordReset(payload, includeQr),
  });
}

export function useCompletePasswordResetMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: (payload: CompletePasswordResetPayload) => client.auth.completePasswordReset(payload),
  });
}

/**
 * 폴링 백오프 — 문자 수신은 대부분 초반(~15초)에 확인되므로 초반은 촘촘히(3초), 이후 점차 늦춘다
 * (5폴까지 3초 → 8폴까지 5초 → 이후 8초). 서버의 세션당 실호출 최소 간격 사다리(2.5s→4.5s→7.5s)보다
 * 항상 넓어 모든 폴링이 실제 확인으로 이어진다(헛폴링 없음). 재발급은 새 토큰=새 쿼리라 처음부터 다시 시작.
 */
export function phoneVerificationPollIntervalMs(completedPolls: number): number {
  if (completedPolls < 5) return 3_000;
  if (completedPolls < 8) return 5_000;
  return 8_000;
}

// 세션당 자동 확인 상한 — 계속 보고 있으면 40초 동안 9번이라 닿지 않는다. 화면을 들락거려 확인이 늘어나는 것만 막는다
// (조회 한 번이 문자 업체 하루 한도와 네트워크별 몫을 하나씩 쓴다).
const MAX_AUTO_POLLS = 10;

const countCompletedPolls = (state: { dataUpdateCount: number; errorUpdateCount: number }): number =>
  state.dataUpdateCount + state.errorUpdateCount;

// 서버 상태를 백오프 간격으로 폴링한다. VERIFIED/EXPIRED 로 확정되면 refetchInterval=false 로 스스로 멈추고,
// 백그라운드 탭에서는 폴링하지 않는다. enabled 는 "문자 보냈어요" 를 누른 뒤(waiting)에만 true 로 넘긴다.
// 상한을 다 쓰면 결과의 isEnabled 가 false 가 된다 — 그 뒤에는 refetch 로만 확인한다.
export function usePhoneVerificationStatusQuery(
  verificationToken: string | null,
  options: { enabled: boolean },
) {
  const client = useApiClient();
  return useQuery({
    queryKey: authQueryKeys.phoneVerification(verificationToken ?? ''),
    queryFn: () => {
      if (verificationToken === null) throw new Error('verificationToken is null');
      return client.auth.getPhoneVerificationStatus(verificationToken);
    },
    enabled: (query) =>
      options.enabled && verificationToken !== null && countCompletedPolls(query.state) < MAX_AUTO_POLLS,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === 'VERIFIED' || status === 'EXPIRED') return false;
      return phoneVerificationPollIntervalMs(countCompletedPolls(query.state));
    },
    refetchIntervalInBackground: false,
    // 문자 앱에 다녀오면 바로 확인한다 — 다음 확인 차례가 이미 지났을 때만. 아직이면 위 간격이 이어서 확인한다.
    refetchOnWindowFocus: ({ state }) =>
      Date.now() - Math.max(state.dataUpdatedAt, state.errorUpdatedAt) >=
      phoneVerificationPollIntervalMs(countCompletedPolls(state)),
    // 앱 기본값에 맡기지 않는다 — 실패한 조회를 재연결 때 다시 받게 바뀌면, 한도 초과(503) 동안 위 간격을 건너뛰고 연달아 나간다.
    refetchOnReconnect: false,
    // 503(호출 상한·네트워크 몫·벤더 한도 초과)은 1초 뒤 다시 불러도 결과가 같다 — 안내를 바로 띄우고 다음 폴링에 맡긴다.
    retry: retryUnlessStatuses(503),
    staleTime: 0,
    gcTime: 0,
  });
}
