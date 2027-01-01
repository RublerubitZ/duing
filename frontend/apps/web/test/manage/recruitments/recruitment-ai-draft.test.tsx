import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, httpFallbackMessage, type DuingApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { RecruitmentAiDraft, RecruitmentDetail } from '@duing/types';
import { confirmUnsavedBeforeLogout } from '@/app/_lib/useUnsavedChangesGuard';
import { RecruitmentForm } from '@/app/manage/clubs/[clubId]/recruitments/_components/RecruitmentForm';
import {
  loadRecruitmentDraft,
  saveRecruitmentDraft,
} from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const CLUB_ID = 3;
const DRAFT_OWNER = { userId: 42, clubId: CLUB_ID };
/** 폼의 자동 저장 간격(1.5초)보다 조금 길게. */
const AFTER_AUTOSAVE_MS = 1600;

const DRAFT_A: RecruitmentAiDraft = {
  content: '초안 A 안내문',
  questionItems: [
    { text: '초안 A 동기', type: 'TEXT', required: true, choices: [] },
    { text: '초안 A 요일', type: 'SINGLE_CHOICE', required: false, choices: [{ label: '월' }, { label: '화' }] },
  ],
};
const DRAFT_B: RecruitmentAiDraft = {
  content: '초안 B 안내문',
  questionItems: [{ text: '초안 B 동기', type: 'TEXT', required: true, choices: [] }],
};

/** 값이 다 찬 복제 씨앗 — 기간만 넣으면 공개할 수 있다. */
const cloneSeed = {
  title: '10기 모집',
  content: '지난 안내문',
  capacity: 5,
  applicationMode: 'SELF',
  externalFormUrl: null,
  useInterview: false,
  targetRole: 'MEMBER',
  showApplicantCount: false,
  questions: [],
  questionItems: [{ id: 'q1', text: '지난 질문', type: 'TEXT', required: true, choices: [] }],
} as unknown as RecruitmentDetail;

const createAiDraft = vi.fn<DuingApiClient['recruitments']['createAiDraft']>();
const apiClient = { recruitments: { createAiDraft } } as unknown as DuingApiClient;

type FormProps = Partial<Extract<Parameters<typeof RecruitmentForm>[0], { mode: 'create' }>>;

function renderForm(props: FormProps = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const queryClient = new QueryClient();
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <RecruitmentForm
          mode="create"
          submitLabel="공개하기"
          onSubmit={onSubmit}
          isPending={false}
          aiDraftClubId={CLUB_ID}
          {...props}
        />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return onSubmit;
}

/** 끝나는 때를 테스트가 정하는 응답. */
function deferredDraft() {
  let resolve!: (draft: RecruitmentAiDraft) => void;
  createAiDraft.mockReturnValueOnce(new Promise((resolvePromise) => (resolve = resolvePromise)));
  return (draft: RecruitmentAiDraft) => act(async () => resolve(draft));
}

const guide = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/^동아리 소개, 가입 후 일정/);
const requestButton = () => screen.getByRole('button', { name: '초안 만들기' });
const proposalHeading = () => screen.findByRole('heading', { name: 'AI 제안' });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

async function requestAndApply(draft: RecruitmentAiDraft) {
  createAiDraft.mockResolvedValueOnce(draft);
  fireEvent.click(requestButton());
  await proposalHeading();
  click('적용하기');
}

function switchToExternal() {
  fireEvent.click(screen.getByRole('radio', { name: '외부 폼' }));
  click('확인하고 전환');
}

beforeEach(() => {
  window.localStorage.clear();
  createAiDraft.mockReset();
});

describe('AI 모집 초안 — 어디에 나오는가', () => {
  it('꺼져 있으면 영역이 없다', () => {
    renderForm({ aiDraftClubId: undefined });
    expect(screen.queryByRole('heading', { name: 'AI로 초안 만들기' })).not.toBeInTheDocument();
  });

  it('수정 화면에는 없다', () => {
    const queryClient = new QueryClient();
    render(
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>
          <RecruitmentForm
            mode="edit"
            initialValues={{ ...cloneSeed, id: 9, startDate: '2026-01-01', endDate: '2026-01-31' }}
            submitLabel="저장"
            onSubmit={vi.fn()}
            isPending={false}
            // 타입은 막지만, 값이 새어 들어와도 수정 화면에는 그리지 않는다.
            {...({ aiDraftClubId: CLUB_ID } as object)}
          />
        </QueryClientProvider>
      </ApiClientProvider>,
    );
    expect(screen.getByDisplayValue('10기 모집')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI로 초안 만들기' })).not.toBeInTheDocument();
  });

  it('외부 폼으로 바꾸면 사라진다', () => {
    renderForm();
    expect(screen.getByRole('heading', { name: 'AI로 초안 만들기' })).toBeInTheDocument();
    switchToExternal();
    expect(screen.queryByRole('heading', { name: 'AI로 초안 만들기' })).not.toBeInTheDocument();
  });
});

describe('AI 모집 초안 — 제안·적용·되돌리기', () => {
  it('모집 설정과 메모를 보내고, 결과는 폼에 넣지 않은 채 제안으로 보여 준다', async () => {
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    renderForm();
    fireEvent.click(screen.getByRole('radio', { name: '운영진' }));
    fireEvent.change(screen.getByLabelText(/^강조할 점/), { target: { value: '  회계 담당  ' } });

    fireEvent.click(requestButton());

    expect(await proposalHeading()).toBeInTheDocument();
    expect(createAiDraft).toHaveBeenCalledWith(CLUB_ID, {
      targetRole: 'OFFICER',
      useInterview: false,
      memo: '회계 담당',
    });
    expect(screen.getByText('월 · 화')).toBeInTheDocument();
    expect(guide()).toHaveValue('');
    expect(screen.queryByText('적용하면 지금 쓴 안내문과 질문이 바뀌어요.')).not.toBeInTheDocument();
  });

  it('적용하면 안내문과 질문이 채워지고, 되돌리면 전에 쓴 글과 제안이 돌아온다', async () => {
    renderForm();
    fireEvent.change(guide(), { target: { value: '직접 쓴 글' } });
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    fireEvent.click(requestButton());
    await proposalHeading();
    expect(screen.getByText('적용하면 지금 쓴 안내문과 질문이 바뀌어요.')).toBeInTheDocument();

    click('적용하기');
    expect(guide()).toHaveValue('초안 A 안내문');
    expect(screen.getByDisplayValue('초안 A 동기')).toBeInTheDocument();
    expect(screen.getByDisplayValue('화')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI 제안' })).not.toBeInTheDocument();

    click('되돌리기');
    expect(guide()).toHaveValue('직접 쓴 글');
    expect(screen.queryByDisplayValue('초안 A 동기')).not.toBeInTheDocument();
    expect(await proposalHeading()).toBeInTheDocument();
  });

  it('적용한 뒤 고치면 되돌리기가 사라지고, 원래대로 고쳐 놓으면 다시 나온다', async () => {
    renderForm();
    await requestAndApply(DRAFT_A);

    fireEvent.change(screen.getByDisplayValue('초안 A 동기'), { target: { value: '고친 질문' } });
    expect(screen.queryByRole('button', { name: '되돌리기' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue('고친 질문'), { target: { value: '초안 A 동기' } });
    expect(screen.getByRole('button', { name: '되돌리기' })).toBeInTheDocument();
  });

  it('이어서 새 초안을 적용한 뒤 되돌리면 처음에 직접 쓴 글로 돌아간다', async () => {
    renderForm();
    fireEvent.change(guide(), { target: { value: '직접 쓴 글' } });
    await requestAndApply(DRAFT_A);
    await requestAndApply(DRAFT_B);
    expect(guide()).toHaveValue('초안 B 안내문');

    click('되돌리기');
    expect(guide()).toHaveValue('직접 쓴 글');
  });

  it('적용한 초안을 고친 뒤 새 초안을 적용했으면 고친 글로 되돌린다', async () => {
    renderForm();
    await requestAndApply(DRAFT_A);
    fireEvent.change(guide(), { target: { value: '초안 A 를 고친 글' } });
    await requestAndApply(DRAFT_B);

    click('되돌리기');
    expect(guide()).toHaveValue('초안 A 를 고친 글');
  });

  it('새 제안이 와 있을 때 되돌리면 앞선 제안 대신 새 제안을 남긴다', async () => {
    renderForm();
    await requestAndApply(DRAFT_A);
    createAiDraft.mockResolvedValueOnce(DRAFT_B);
    fireEvent.click(requestButton());
    await proposalHeading();

    click('되돌리기');
    expect(guide()).toHaveValue('');
    expect(screen.getByText('초안 B 안내문')).toBeInTheDocument();
    expect(screen.queryByText('초안 A 안내문')).not.toBeInTheDocument();
  });

  it('버리면 폼은 그대로고 제안만 사라진다', async () => {
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    renderForm();
    fireEvent.click(requestButton());
    await proposalHeading();

    click('버리기');
    expect(screen.queryByRole('heading', { name: 'AI 제안' })).not.toBeInTheDocument();
    expect(guide()).toHaveValue('');
  });

  it('요청 뒤 모집 대상이나 면접 여부를 바꾸면 바뀌기 전 설정의 초안이라고 알린다', async () => {
    const finish = deferredDraft();
    renderForm();
    const notice = /바뀌기 전 설정으로 만든 초안이에요/;
    fireEvent.click(requestButton());
    // 기다리는 동안 바꿔도 요청할 때의 설정과 견준다.
    fireEvent.click(screen.getByRole('radio', { name: '운영진' }));
    await finish(DRAFT_A);
    await proposalHeading();
    expect(screen.getByText(notice)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: '부원' }));
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: '면접 진행' }));
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  it('질문이 없다는 오류가 떠 있을 때 적용하면 그 오류가 사라진다', async () => {
    renderForm();
    fireEvent.submit(document.getElementById('recruitment-form')!);
    await waitFor(() => expect(document.getElementById('rf-questions-error')).not.toBeNull());

    await requestAndApply(DRAFT_A);
    expect(document.getElementById('rf-questions-error')).toBeNull();
  });
});

describe('AI 모집 초안 — 상태가 겹칠 때', () => {
  it('만드는 동안에는 다시 눌러도 요청하지 않고, 진행을 알린다', async () => {
    const finish = deferredDraft();
    renderForm();
    fireEvent.click(requestButton());

    expect(await screen.findByText('초안을 만들고 있어요. 10초쯤 걸려요.')).toBeInTheDocument();
    expect(requestButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(requestButton());
    expect(createAiDraft).toHaveBeenCalledTimes(1);

    await finish(DRAFT_A);
    expect(requestButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('빠르게 두 번 눌러도 한 번만 요청하고, 끝나면 다시 요청할 수 있다', async () => {
    createAiDraft.mockRejectedValueOnce(new ApiError(502, '초안을 만들지 못했습니다.'));
    renderForm();
    act(() => {
      requestButton().click();
      requestButton().click();
    });
    await screen.findByRole('alert');
    expect(createAiDraft).toHaveBeenCalledTimes(1);

    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    fireEvent.click(requestButton());
    await proposalHeading();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ApiError 가 아닌 예외는 원문 대신 준비된 문구로 알린다', async () => {
    createAiDraft.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderForm();
    fireEvent.click(requestButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '초안을 만들지 못했습니다. 잠시 뒤 다시 시도하거나 직접 작성해 주세요.',
    );
  });

  it('서버가 이유를 주지 않은 실패는 상태 코드 대신 준비된 문구로 알린다', async () => {
    createAiDraft.mockRejectedValueOnce(new ApiError(502, httpFallbackMessage(502)));
    renderForm();
    fireEvent.click(requestButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '초안을 만들지 못했습니다. 잠시 뒤 다시 시도하거나 직접 작성해 주세요.',
    );
  });

  it('실패하면 서버가 준 이유를 알리고, 앞선 제안은 그대로 둔다', async () => {
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    renderForm();
    fireEvent.click(requestButton());
    await proposalHeading();
    expect(screen.getByText(/^초안이 왔어요/)).toBeInTheDocument();

    createAiDraft.mockRejectedValueOnce(new ApiError(429, '이 동아리에서 하루에 쓸 수 있는 횟수를 모두 썼습니다.'));
    fireEvent.click(requestButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('하루에 쓸 수 있는 횟수를 모두 썼습니다.');
    expect(screen.queryByText(/^초안이 왔어요/)).not.toBeInTheDocument();
    expect(screen.getByText('초안 A 안내문')).toBeInTheDocument();
  });

  it('임시저장 배너가 떠 있으면 요청을 막고, 고르고 나면 풀린다', async () => {
    saveRecruitmentDraft(DRAFT_OWNER, { title: '쓰던 모집', content: '쓰던 글' });
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    renderForm({ draftOwner: DRAFT_OWNER });

    fireEvent.click(requestButton());
    // mutation 은 다음 틱에 요청한다 — 기다리지 않으면 막지 않아도 통과한다.
    await act(async () => {});
    expect(createAiDraft).not.toHaveBeenCalled();
    expect(requestButton()).toHaveAccessibleDescription(/먼저 이어서 쓸지 새로 쓸지 골라 주세요/);

    click('이어서 쓰기');
    fireEvent.click(requestButton());
    await proposalHeading();
    expect(guide()).toHaveValue('쓰던 글');
  });

  it('외부 폼에 다녀오면 늦게 온 응답은 버려지고 바로 다시 요청할 수 있다', async () => {
    const finishLate = deferredDraft();
    renderForm();
    fireEvent.click(requestButton());
    switchToExternal();
    fireEvent.click(screen.getByRole('radio', { name: '자체 폼' }));

    expect(requestButton()).toHaveAttribute('aria-disabled', 'false');
    await finishLate(DRAFT_A);
    expect(screen.queryByRole('heading', { name: 'AI 제안' })).not.toBeInTheDocument();

    createAiDraft.mockResolvedValueOnce(DRAFT_B);
    fireEvent.click(requestButton());
    await proposalHeading();
    expect(screen.getByText('초안 B 안내문')).toBeInTheDocument();
  });
});

describe('AI 모집 초안 — 포커스', () => {
  it('결과가 오면 제안 제목으로, 적용하면 되돌리기로, 되돌리거나 버리면 요청 버튼으로 옮긴다', async () => {
    const finish = deferredDraft();
    renderForm();
    requestButton().focus();
    fireEvent.click(requestButton());
    await finish(DRAFT_A);
    expect(await proposalHeading()).toHaveFocus();

    click('적용하기');
    expect(screen.getByRole('button', { name: '되돌리기' })).toHaveFocus();
    click('되돌리기');
    expect(requestButton()).toHaveFocus();
    click('버리기');
    expect(requestButton()).toHaveFocus();
  });

  it('기다리는 동안 다른 칸으로 갔으면 포커스를 뺏지 않는다', async () => {
    const finish = deferredDraft();
    renderForm();
    fireEvent.click(requestButton());
    const title = screen.getByPlaceholderText('모집 공고 제목을 입력하세요');
    title.focus();
    await finish(DRAFT_A);

    await proposalHeading();
    expect(title).toHaveFocus();
  });

});

describe('AI 모집 초안 — 보던 곳 지키기', () => {
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  beforeEach(() => scrollBy.mockClear());
  afterAll(() => scrollBy.mockRestore());

  /** 제안이나 오류 문구가 그려지면 400px 내려가는 것으로 흉내 낸다. */
  function pushedDownFrom(element: Element, top: number) {
    vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => {
      const isPushed =
        screen.queryByRole('heading', { name: 'AI 제안' }) ?? screen.queryByRole('alert');
      return new DOMRect(0, isPushed ? top + 400 : top, 300, 40);
    });
  }
  const guideCard = () => screen.getByRole('region', { name: 'AI로 초안 만들기' }).nextElementSibling!;
  function requestButtonAt(top: number) {
    vi.spyOn(requestButton(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 90, 40));
  }

  it('결과가 끼어들어 쓰던 칸이 밀리면 밀린 만큼 스크롤해 제자리에 둔다', async () => {
    const finish = deferredDraft();
    renderForm();
    fireEvent.click(requestButton());
    guide().focus();
    pushedDownFrom(guide(), 300);
    await finish(DRAFT_A);
    await proposalHeading();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 400 });
  });

  it('실패 문구가 끼어들 때도 쓰던 칸을 제자리에 둔다', async () => {
    let fail!: (reason: Error) => void;
    createAiDraft.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    renderForm();
    fireEvent.click(requestButton());
    guide().focus();
    pushedDownFrom(guide(), 300);
    await act(async () => fail(new ApiError(502, '초안을 만들지 못했습니다.')));
    await screen.findByRole('alert');
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 400 });
  });

  it('누르고 나서 아래로 내려가 읽고 있으면 읽던 곳을 제자리에 둔다', async () => {
    const finish = deferredDraft();
    renderForm();
    requestButton().focus();
    fireEvent.click(requestButton());
    requestButtonAt(-300);
    pushedDownFrom(guideCard(), -200);
    await finish(DRAFT_A);
    await proposalHeading();
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 400 });
  });

  it('버튼은 위로 지나갔어도 앞선 제안을 읽는 중이면 새 제안이 밀려나지 않게 스크롤하지 않는다', async () => {
    createAiDraft.mockResolvedValueOnce(DRAFT_A);
    renderForm();
    requestButton().focus();
    fireEvent.click(requestButton());
    const heading = await proposalHeading();
    const finish = deferredDraft();
    fireEvent.click(requestButton());
    requestButtonAt(-60);
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 300, 20));
    // 새 제안이 더 길어 아래 카드가 200px 내려간다.
    vi.spyOn(guideCard(), 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, screen.queryByText('초안 B 동기') ? 700 : 500, 300, 40),
    );
    await finish(DRAFT_B);
    await screen.findByText('초안 B 동기');
    expect(scrollBy).not.toHaveBeenCalledWith({ top: 200 });
  });

  it('쓰던 칸을 화면 아래에 두고 올라와 이 영역을 보고 있으면 스크롤하지 않는다', async () => {
    const finish = deferredDraft();
    renderForm();
    fireEvent.click(requestButton());
    guide().focus();
    requestButtonAt(200);
    pushedDownFrom(guide(), window.innerHeight + 100);
    await finish(DRAFT_A);
    await proposalHeading();
    expect(scrollBy).not.toHaveBeenCalledWith({ top: 400 });
  });
});

describe('AI 모집 초안 — 떠나기 전에 묻기', () => {
  const memoInput = () => screen.getByLabelText(/^강조할 점/);
  function isUnloadBlocked(): boolean {
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    return unloadEvent.defaultPrevented;
  }
  /** 실패 문구가 그려진 직후에는 폼에 알리는 effect 가 아직 돌지 않았다 — 한 틱 더 기다린다. */
  async function failureSettled() {
    await screen.findByRole('alert');
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  }
  async function requestProposal(draft: RecruitmentAiDraft) {
    createAiDraft.mockResolvedValueOnce(draft);
    fireEvent.click(requestButton());
    await proposalHeading();
  }

  it('메모는 임시저장에 남지 않으므로 적어 두면 묻고, 지우면 묻지 않는다', () => {
    renderForm({ draftOwner: DRAFT_OWNER });
    expect(isUnloadBlocked()).toBe(false);
    fireEvent.change(memoInput(), { target: { value: '초보자 환영' } });
    expect(isUnloadBlocked()).toBe(true);
    fireEvent.change(memoInput(), { target: { value: '  ' } });
    expect(isUnloadBlocked()).toBe(false);
  });

  it('적용하지 않은 제안이 있으면 로그아웃도 묻는다', async () => {
    renderForm({ draftOwner: DRAFT_OWNER });
    await expect(confirmUnsavedBeforeLogout()).resolves.toBe(true);
    await requestProposal(DRAFT_A);

    const answer = confirmUnsavedBeforeLogout();
    fireEvent.click(await screen.findByRole('button', { name: '계속 쓰기' }));
    await expect(answer).resolves.toBe(false);
  });

  it.each(['적용하기', '버리기'])('메모로 만든 제안을 [%s] 하면 묻지 않고, 메모를 고치면 다시 묻는다', async (choice) => {
    renderForm({ draftOwner: DRAFT_OWNER });
    fireEvent.change(memoInput(), { target: { value: '초보자 환영 ' } });
    await requestProposal(DRAFT_A);
    expect(isUnloadBlocked()).toBe(true);

    click(choice);
    expect(isUnloadBlocked()).toBe(false);
    fireEvent.change(memoInput(), { target: { value: '초보자 환영, 장비 대여' } });
    expect(isUnloadBlocked()).toBe(true);
  });

  it('적용을 되돌려 제안이 돌아오면 다시 묻는다', async () => {
    renderForm({ draftOwner: DRAFT_OWNER });
    await requestProposal(DRAFT_A);
    click('적용하기');
    click('되돌리기');
    expect(isUnloadBlocked()).toBe(true);
  });

  it('요청이 실패하면 메모가 아직 쓰이지 않았으므로 묻는다', async () => {
    createAiDraft.mockRejectedValueOnce(new ApiError(502, '초안을 만들지 못했습니다.'));
    renderForm({ draftOwner: DRAFT_OWNER });
    fireEvent.change(memoInput(), { target: { value: '초보자 환영' } });
    fireEvent.click(requestButton());
    await failureSettled();
    expect(isUnloadBlocked()).toBe(true);
  });

  it('이미 제안을 받아 적용한 메모는 같은 메모로 다시 요청했다가 실패해도 묻지 않는다', async () => {
    renderForm({ draftOwner: DRAFT_OWNER });
    fireEvent.change(memoInput(), { target: { value: '초보자 환영' } });
    await requestAndApply(DRAFT_A);
    createAiDraft.mockRejectedValueOnce(new ApiError(429, '이 동아리에서 하루에 쓸 수 있는 횟수를 모두 썼습니다.'));
    fireEvent.click(requestButton());
    await failureSettled();
    expect(isUnloadBlocked()).toBe(false);
  });

  it('메모 없이 요청했어도 초안을 기다리는 동안에는 묻고, 실패로 끝나면 묻지 않는다', async () => {
    let fail!: (reason: Error) => void;
    createAiDraft.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    renderForm({ draftOwner: DRAFT_OWNER });
    fireEvent.click(requestButton());
    await screen.findByText('초안을 만들고 있어요. 10초쯤 걸려요.');
    expect(isUnloadBlocked()).toBe(true);

    await act(async () => fail(new ApiError(502, '초안을 만들지 못했습니다.')));
    await failureSettled();
    expect(isUnloadBlocked()).toBe(false);
  });

  it('외부 폼으로 바꿔 메모와 제안이 버려지면 묻지 않는다', async () => {
    renderForm({ draftOwner: DRAFT_OWNER });
    fireEvent.change(memoInput(), { target: { value: '초보자 환영' } });
    await requestProposal(DRAFT_A);
    expect(isUnloadBlocked()).toBe(true);
    switchToExternal();
    expect(isUnloadBlocked()).toBe(false);
  });
});

describe('AI 모집 초안 — 공개와 측정', () => {
  async function publish(onSubmit: ReturnType<typeof renderForm>) {
    fireEvent.click(screen.getByLabelText(/^상시모집/));
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    fireEvent.change(screen.getByLabelText(/^시작일/), { target: { value: today } });
    fireEvent.submit(document.getElementById('recruitment-form')!);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '공개' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    return onSubmit.mock.calls[0]?.[0];
  }

  it('적용한 안내문과 질문이 그대로 공개되고 applied 로 센다 — 뒤에 고쳐도 같다', async () => {
    const onSubmit = renderForm({ cloneSeed });
    await requestAndApply(DRAFT_A);
    fireEvent.change(guide(), { target: { value: '초안 A 를 고친 글' } });

    expect(await publish(onSubmit)).toMatchObject({
      content: '초안 A 를 고친 글',
      questionItems: [
        { text: '초안 A 동기', type: 'TEXT', required: true, choices: [] },
        { text: '초안 A 요일', type: 'SINGLE_CHOICE', required: false, choices: [{ label: '월' }, { label: '화' }] },
      ],
      aiDraftUsage: 'applied',
    });
  });

  it('적용했다가 되돌리면 requested 로 센다', async () => {
    const onSubmit = renderForm({ cloneSeed });
    await requestAndApply(DRAFT_A);
    click('되돌리기');

    expect(await publish(onSubmit)).toMatchObject({ content: '지난 안내문', aiDraftUsage: 'requested' });
  });

  it('적용한 초안을 고친 뒤 새 초안을 넣었다가 되돌리면, 남은 글이 AI 초안이라 applied 로 센다', async () => {
    const onSubmit = renderForm({ cloneSeed });
    await requestAndApply(DRAFT_A);
    fireEvent.change(guide(), { target: { value: '초안 A 를 고친 글' } });
    await requestAndApply(DRAFT_B);
    click('되돌리기');

    expect(await publish(onSubmit)).toMatchObject({ content: '초안 A 를 고친 글', aiDraftUsage: 'applied' });
  });

  it('요청하지 않으면 none 으로 센다', async () => {
    const onSubmit = renderForm({ cloneSeed });
    expect(await publish(onSubmit)).toMatchObject({ aiDraftUsage: 'none' });
  });

  it('적용한 뒤 외부 폼으로 바꿔 공개하면 초안은 실리지 않고 none 으로 센다', async () => {
    const onSubmit = renderForm({ cloneSeed });
    await requestAndApply(DRAFT_A);
    switchToExternal();
    fireEvent.change(screen.getByLabelText(/^외부 폼 URL/), {
      target: { value: 'https://forms.gle/abc' },
    });

    expect(await publish(onSubmit)).toMatchObject({
      applicationMode: 'EXTERNAL',
      questionItems: [],
      aiDraftUsage: 'none',
    });
  });

  it('적용한 글을 새로고침 뒤 이어서 써서 공개해도 applied 로 센다', async () => {
    saveRecruitmentDraft(DRAFT_OWNER, {
      title: '10기 모집',
      content: '초안 A 안내문',
      capacity: 5,
      questionItems: [{ text: '초안 A 동기', type: 'TEXT', required: true, choices: [] }],
      aiDraftUsage: 'applied',
    });
    const onSubmit = renderForm({ draftOwner: DRAFT_OWNER });
    click('이어서 쓰기');

    expect(await publish(onSubmit)).toMatchObject({ content: '초안 A 안내문', aiDraftUsage: 'applied' });
  });

  it('적용한 글과 사용 여부가 임시저장에 남고, 요청만 했을 때는 임시저장을 만들지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      createAiDraft.mockResolvedValueOnce(DRAFT_A);
      renderForm({ draftOwner: DRAFT_OWNER });
      fireEvent.click(requestButton());
      await proposalHeading();
      await act(() => vi.advanceTimersByTimeAsync(AFTER_AUTOSAVE_MS));
      expect(loadRecruitmentDraft(DRAFT_OWNER)).toBeNull();

      click('적용하기');
      await act(() => vi.advanceTimersByTimeAsync(AFTER_AUTOSAVE_MS));
      expect(loadRecruitmentDraft(DRAFT_OWNER)?.values).toMatchObject({
        content: '초안 A 안내문',
        aiDraftUsage: 'applied',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
