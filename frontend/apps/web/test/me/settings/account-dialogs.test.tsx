import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse, delay } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { setStorage } from '@duing/storage';
import { useAuthStore } from '@duing/stores';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { ProfileEditDialog } from '@/app/_components/ProfileEditDialog';
import { PasswordChangeDialog } from '@/app/me/settings/_components/PasswordChangeDialog';
import { WithdrawAccountDialog } from '@/app/me/settings/_components/WithdrawAccountDialog';

import { describeUnsavedClose, discardConfirm, settleHistory } from '../../shared/describeUnsavedClose';

const replaceSpy = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceSpy, push: vi.fn(), back: vi.fn() }),
}));

// clearSession 이 토큰을 정리할 수 있도록 인메모리 storage 주입.
const memoryStore = new Map<string, string>();
const memoryStorage: Parameters<typeof setStorage>[0] = {
  getItem: (key) => Promise.resolve(memoryStore.get(key) ?? null),
  setItem: (key, value) => {
    memoryStore.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key) => {
    memoryStore.delete(key);
    return Promise.resolve();
  },
};
setStorage(memoryStorage);
// 사파리 프라이빗처럼 저장소 접근이 거부되는 환경 — 세션 정리의 clearToken 이 reject 된다.
const failingRemoveStorage: Parameters<typeof setStorage>[0] = {
  ...memoryStorage,
  removeItem: () => Promise.reject(new Error('storage unavailable')),
};

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE });
const ok204 = () => new HttpResponse(null, { status: 204 });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  replaceSpy.mockReset();
  memoryStore.clear();
  setStorage(memoryStorage);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});
afterAll(() => server.close());

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{ui}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('ProfileEditDialog', () => {
  it('열리면 이름 칸이 아니라 제목에 초점을 두고, Tab 한 번이면 이름 칸이다 — 모바일에서 키보드가 곧바로 올라오지 않게', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={vi.fn()}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: '프로필 수정' })).toHaveFocus());
    expect(screen.getByDisplayValue('홍길동')).not.toHaveFocus();
    expect(screen.getByDisplayValue('컴퓨터정보공학부')).not.toHaveFocus();

    await user.tab();
    expect(screen.getByDisplayValue('홍길동')).toHaveFocus();
  });

  it('유효한 값이면 PATCH 후 닫고 토스트를 띄운다', async () => {
    server.use(http.patch(`${BASE}/users/me`, ok204));
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    const name = screen.getByDisplayValue('홍길동');
    await user.clear(name);
    await user.type(name, '김두잉');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await screen.findByText('프로필을 수정했어요.')).toBeInTheDocument();
  });

  it('전환기(college/major 미시드)에는 이름·학년만 저장하고 payload 에서 college·major 를 생략한다', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    server.use(
      http.patch(`${BASE}/users/me`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return ok204();
      }),
    );

    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog open onClose={onClose} currentName="홍길동" currentGrade="JUNIOR" />,
    );

    // college='' · major='' 인 전환기에도 이름·학년 수정은 막히지 않는다.
    const name = screen.getByDisplayValue('홍길동');
    await user.clear(name);
    await user.type(name, '김두잉');
    await user.selectOptions(screen.getByLabelText('학년'), '4학년');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(capturedBody).toEqual({ name: '김두잉', grade: 'SENIOR' });
    expect(capturedBody).not.toHaveProperty('college');
    expect(capturedBody).not.toHaveProperty('major');
  });

  it('시드된 전공을 모두 지우고 저장하면 API 호출 없이 필수 오류를 보여준다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    // 시드된 필수 필드(전공)를 비워 저장하면 침묵 복원 대신 명시적 에러.
    // (MSW 핸들러 미등록 + onUnhandledRequest: 'error' 로 "API 호출 없음"도 함께 검증)
    const major = screen.getByDisplayValue('컴퓨터정보공학부');
    await user.clear(major);
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('전공 학과는 필수 입력값입니다.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('단과대학·전공을 변경하면 PATCH 페이로드에 college·major가 포함된다', async () => {
    let capturedBody: unknown = null;
    server.use(
      http.patch(`${BASE}/users/me`, async ({ request }) => {
        capturedBody = await request.json();
        return ok204();
      }),
    );

    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    // 시드된 현재 값이 노출된다.
    expect(screen.getByDisplayValue('컴퓨터정보공학부')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('단과대학'), '간호대학');
    const major = screen.getByDisplayValue('컴퓨터정보공학부');
    await user.clear(major);
    await user.type(major, '간호학과');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(capturedBody).toMatchObject({ college: 'NURSING', major: '간호학과' });
  });

  // 아래 두 케이스는 MSW 핸들러를 등록하지 않는다 — 검증 실패 시 PATCH 가 나가면
  // onUnhandledRequest: 'error' 로 테스트가 실패하므로 "API 호출 없음"까지 함께 검증된다.
  it('한글 2~7자가 아닌 이름이면 API 호출 없이 오류 메시지를 보여준다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog open onClose={onClose} currentName="홍길동" currentGrade="JUNIOR" />,
    );

    const name = screen.getByDisplayValue('홍길동');
    await user.clear(name);
    await user.type(name, 'Terry');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('이름은 한글 2~7자만 입력할 수 있습니다.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('이름은 한글 2~7자만 입력할 수 있습니다.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('금칙어 이름이면 API 호출 없이 안내 메시지를 보여준다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog open onClose={onClose} currentName="홍길동" currentGrade="JUNIOR" />,
    );

    const name = screen.getByDisplayValue('홍길동');
    await user.clear(name);
    await user.type(name, '테스트');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText('사용할 수 없는 이름입니다. 다른 이름을 입력해 주세요.'),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('학년 셀렉트가 렌더되고, 학년을 변경하면 PATCH 페이로드에 grade가 포함된다', async () => {
    let capturedBody: unknown = null;
    server.use(
      http.patch(`${BASE}/users/me`, async ({ request }) => {
        capturedBody = await request.json();
        return ok204();
      }),
    );

    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    // 학년 셀렉트가 노출되고 현재 값(3학년)이 선택되어 있다.
    expect(screen.getByRole('option', { name: '3학년' })).toBeInTheDocument();

    // 학년을 4학년으로 변경한다(단과대학 셀렉트가 추가되어 label 로 특정한다).
    await user.selectOptions(screen.getByLabelText('학년'), '4학년');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(capturedBody).toMatchObject({ grade: 'SENIOR' });
  });

  // 설정 화면의 "학년" 행은 현재 학년이라, 창에 다른 학년이 보이는 이유를 화면 낭독기 사용자도 함께 듣게 한다.
  it('제안 학년으로 채운 수정 창은 학년 칸 아래에 안내를 보이고 학년 칸이 그 안내를 가리킨다', () => {
    renderWithProviders(
      <ProfileEditDialog open onClose={vi.fn()} currentName="홍길동" currentGrade="JUNIOR" gradeFromSuggestion />,
    );

    const hint = screen.getByText('새 학기 학년으로 채웠어요. 다르면 바꿔 주세요.');
    expect(screen.getByLabelText('학년')).toHaveAttribute('aria-describedby', hint.id);
  });

  it('그렇지 않으면 안내가 없다', () => {
    renderWithProviders(<ProfileEditDialog open onClose={vi.fn()} currentName="홍길동" currentGrade="JUNIOR" />);

    expect(screen.queryByText('새 학기 학년으로 채웠어요. 다르면 바꿔 주세요.')).toBeNull();
    expect(screen.getByLabelText('학년')).not.toHaveAttribute('aria-describedby');
  });

  // 취소 버튼만 pending 으로 막고 ESC 를 열어두면 작성 중이던 값이 저장 도중에 사라진다(#830).
  // 폼 다이얼로그의 busy 배선이 빠지면 이 단언이 깨진다.
  it('저장 중에는 ESC 로 닫히지 않는다', async () => {
    server.use(
      http.patch(`${BASE}/users/me`, async () => {
        await delay('infinite');
        return ok204();
      }),
    );

    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileEditDialog open onClose={onClose} currentName="홍길동" currentGrade="JUNIOR" />,
    );

    await user.click(screen.getByRole('button', { name: '저장' }));
    // 전송 중 판정은 취소 버튼의 disabled 로 잡는다 — 가드 자체(aria-busy)로 기다리면
    // 배선이 빠졌을 때 ESC 단언에 닿기도 전에 대기에서 터져 무엇이 깨졌는지 흐려진다.
    await waitFor(() => expect(screen.getByRole('button', { name: '취소' })).toBeDisabled());
    // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
    expect(screen.getByRole('status')).toHaveTextContent('프로필 저장 중');

    await user.keyboard('{Escape}');

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('PasswordChangeDialog', () => {
  it('새 비밀번호 확인이 일치하지 않으면 에러를 보여준다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PasswordChangeDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('현재 비밀번호'), 'Old1234!');
    await user.type(screen.getByLabelText('새 비밀번호'), 'New5678!');
    await user.type(screen.getByLabelText('새 비밀번호 확인'), 'New9999!');
    await user.click(screen.getByRole('button', { name: '변경하기' }));

    expect(screen.getByText(/일치하지 않/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/일치하지 않/);
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  it('성공하면 세션을 정리하고 로그인으로 보낸다', async () => {
    server.use(http.patch(`${BASE}/users/me/password`, ok204));
    useAuthStore.setState({ status: 'authenticated' });
    const user = userEvent.setup();
    renderWithProviders(<PasswordChangeDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('현재 비밀번호'), 'Old1234!');
    await user.type(screen.getByLabelText('새 비밀번호'), 'New5678!');
    await user.type(screen.getByLabelText('새 비밀번호 확인'), 'New5678!');
    await user.click(screen.getByRole('button', { name: '변경하기' }));

    await waitFor(() => expect(replaceSpy).toHaveBeenCalledWith('/login'));
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('저장소 정리가 실패해도 안내 토스트를 띄우고 로그인으로 보낸다', async () => {
    server.use(http.patch(`${BASE}/users/me/password`, ok204));
    setStorage(failingRemoveStorage);
    useAuthStore.setState({ status: 'authenticated' });
    const user = userEvent.setup();
    renderWithProviders(<PasswordChangeDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('현재 비밀번호'), 'Old1234!');
    await user.type(screen.getByLabelText('새 비밀번호'), 'New5678!');
    await user.type(screen.getByLabelText('새 비밀번호 확인'), 'New5678!');
    await user.click(screen.getByRole('button', { name: '변경하기' }));

    await waitFor(() => expect(replaceSpy).toHaveBeenCalledWith('/login'));
    expect(screen.getByText('비밀번호가 변경되었어요. 다시 로그인해 주세요.')).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('변경 요청이 진행 중이면 보조기술에 "비밀번호 변경 중" 상태를 알린다', async () => {
    server.use(
      http.patch(`${BASE}/users/me/password`, async () => {
        await delay('infinite');
        return ok204();
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<PasswordChangeDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('현재 비밀번호'), 'Old1234!');
    await user.type(screen.getByLabelText('새 비밀번호'), 'New5678!');
    await user.type(screen.getByLabelText('새 비밀번호 확인'), 'New5678!');
    await user.click(screen.getByRole('button', { name: '변경하기' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('비밀번호 변경 중'));
  });
});

describe('WithdrawAccountDialog', () => {
  const operatorKeys = ['duing:manage:last-club', 'duing:recruitment-draft:7:1'];
  const remainingOperatorKeys = () =>
    operatorKeys.filter((operatorKey) => window.localStorage.getItem(operatorKey) !== null);
  beforeEach(() => {
    for (const operatorKey of operatorKeys) window.localStorage.setItem(operatorKey, '1');
  });
  afterEach(() => {
    for (const operatorKey of operatorKeys) window.localStorage.removeItem(operatorKey);
  });

  it('탈퇴에 성공하면 세션과 운영진의 모집 임시저장·마지막 동아리를 정리하고 홈으로 보낸다', async () => {
    server.use(http.delete(`${BASE}/users/me`, ok204));
    useAuthStore.setState({ status: 'authenticated' });
    const user = userEvent.setup();
    renderWithProviders(<WithdrawAccountDialog open onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '탈퇴하기' }));

    await waitFor(() => expect(replaceSpy).toHaveBeenCalledWith('/'));
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(remainingOperatorKeys()).toEqual([]);
  });

  it('저장소 정리가 실패해도 안내 토스트를 띄우고 홈으로 보낸다', async () => {
    server.use(http.delete(`${BASE}/users/me`, ok204));
    setStorage(failingRemoveStorage);
    useAuthStore.setState({ status: 'authenticated' });
    const user = userEvent.setup();
    renderWithProviders(<WithdrawAccountDialog open onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '탈퇴하기' }));

    await waitFor(() => expect(replaceSpy).toHaveBeenCalledWith('/'));
    expect(screen.getByText('탈퇴가 완료되었어요. 그동안 이용해 주셔서 감사합니다.')).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('회장이라 탈퇴할 수 없으면(409) 사유를 보여주고 이동하지 않으며 모집 임시저장도 남긴다', async () => {
    server.use(
      http.delete(`${BASE}/users/me`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '동아리 회장은 회장직을 인계한 뒤 탈퇴할 수 있습니다.' },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<WithdrawAccountDialog open onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '탈퇴하기' }));

    expect(await screen.findByText(/회장직을 인계/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/회장직을 인계/);
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(remainingOperatorKeys()).toEqual(operatorKeys);
  });

  it('탈퇴 요청이 진행 중이면 보조기술에 "회원 탈퇴 중" 상태를 알린다', async () => {
    server.use(
      http.delete(`${BASE}/users/me`, async () => {
        await delay('infinite');
        return ok204();
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<WithdrawAccountDialog open onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '탈퇴하기' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('회원 탈퇴 중'));
  });
});

// 정보 확인 팝업이 "정보 수정하기" 저장 성공을 확인 완료로 받아 닫는다 — 실패·취소에는 부르지 않아야 한다.
describe('ProfileEditDialog 저장 콜백', () => {
  it('저장에 성공하면 닫기 직전에 onSaved 를 한 번 부른다', async () => {
    server.use(http.patch(`${BASE}/users/me`, ok204));
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        onSaved={onSaved}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY).toBeLessThan(
      onClose.mock.invocationCallOrder[0] ?? Number.NEGATIVE_INFINITY,
    );
  });

  it('저장에 실패하면 onSaved 를 부르지 않고 열린 채 오류를 보여 준다', async () => {
    server.use(
      http.patch(`${BASE}/users/me`, () =>
        HttpResponse.json(
          { ok: false, data: null, message: '전공 학과는 50자 이하여야 합니다.' },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderWithProviders(
      <ProfileEditDialog
        open
        onClose={onClose}
        onSaved={onSaved}
        currentName="홍길동"
        currentGrade="JUNIOR"
        currentCollege="IT_ENGINEERING"
        currentMajor="컴퓨터정보공학부"
      />,
    );

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('전공 학과는 50자 이하여야 합니다.');
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('프로필 수정 창 — 고친 내용이 있을 때의 닫기', () => {
  const profile = {
    currentName: '홍길동',
    currentGrade: 'JUNIOR',
    currentCollege: 'IT_ENGINEERING',
    currentMajor: '컴퓨터정보공학부',
  } as const;
  const inApp = (ui: React.ReactElement) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{ui}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );

  describeUnsavedClose({
    renderWindow: ({ onClose }) => inApp(<ProfileEditDialog open onClose={onClose} {...profile} />),
    inputName: '전공',
    closeButtonName: '취소',
    seed: '컴퓨터정보공학부',
    submit: async (user) => {
      server.use(http.patch(`${BASE}/users/me`, ok204));
      await user.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    },
    startSaving: async (user) => {
      server.use(http.patch(`${BASE}/users/me`, () => delay('infinite')));
      await user.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(screen.getByRole('button', { name: '취소' })).toBeDisabled());
    },
  });

  it('이름·학년·단과대학도 바꾸면 묻고, 되돌리면 묻지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<ProfileEditDialog open onClose={onClose} {...profile} />);
    const steps: [() => Promise<unknown>, () => Promise<unknown>][] = [
      [
        () => user.type(screen.getByLabelText('이름'), '님'),
        () => user.type(screen.getByLabelText('이름'), '{Backspace}'),
      ],
      [
        () => user.selectOptions(screen.getByLabelText('학년'), '4학년'),
        () => user.selectOptions(screen.getByLabelText('학년'), '3학년'),
      ],
      [
        () => user.selectOptions(screen.getByLabelText('단과대학'), 'NURSING'),
        () => user.selectOptions(screen.getByLabelText('단과대학'), 'IT_ENGINEERING'),
      ],
    ];
    for (const [edit, revert] of steps) {
      await edit();
      await user.keyboard('{Escape}');
      expect(discardConfirm()).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
      await revert();
    }
    await user.keyboard('{Escape}');
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // 설정 화면·정보 확인 팝업은 이 창을 닫힌 채로 늘 그려 둔다. 화면이 그려진 뒤에야 주소가 바뀌는 이동(Next 라우터)도 있다.
  it('닫힌 채 다른 주소에서 처음 그려졌어도 열어서 고치면 묻고, 닫은 뒤에는 경고도 기록도 남지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const unloadWarned = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    const view = (open: boolean) => inApp(<ProfileEditDialog open={open} onClose={onClose} {...profile} />);
    window.history.replaceState({}, '', '/me');
    // 로그인 정보가 늦게 와 닫힌 동안 값이 바뀐다 — 고친 것이 아니다.
    const { rerender } = render(
      inApp(<ProfileEditDialog open={false} onClose={onClose} currentName="" currentGrade="FRESHMAN" />),
    );
    rerender(view(false));
    expect(unloadWarned()).toBe(false);
    window.history.replaceState({}, '', '/me/settings');

    rerender(view(true));
    await user.type(screen.getByLabelText('전공'), ' 야간');
    expect(unloadWarned()).toBe(true);
    await user.keyboard('{Escape}');
    expect(discardConfirm()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(view(false));
    await settleHistory();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(unloadWarned()).toBe(false);
    expect(window.history.state?.__overlayId).toBeUndefined();

    rerender(view(true));
    expect(screen.getByLabelText('전공')).toHaveValue('컴퓨터정보공학부');
    await user.keyboard('{Escape}');
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
