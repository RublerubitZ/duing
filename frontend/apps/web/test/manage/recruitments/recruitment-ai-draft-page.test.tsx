import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DuingApiClient } from '@duing/api';
import { ApiClientProvider, userQueryKeys } from '@duing/hooks';
import type { RecruitmentDetail } from '@duing/types';

const captureEvent = vi.hoisted(() => vi.fn());
vi.mock('@/app/_lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/_lib/analytics')>()),
  captureEvent,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

import NewRecruitmentPage from '@/app/manage/clubs/[clubId]/recruitments/new/page';

const CLUB_ID = 1;
const SOURCE_ID = 9;
const create = vi.fn<DuingApiClient['recruitments']['create']>();
const createAiDraft = vi.fn<DuingApiClient['recruitments']['createAiDraft']>();
const detail = vi.fn<DuingApiClient['recruitments']['detail']>();
const apiClient = { recruitments: { create, createAiDraft, detail } } as unknown as DuingApiClient;

/** use(thenable) 이 멈추지 않고 바로 읽게 값을 미리 붙인 thenable. */
function settled<Value>(value: Value) {
  return Object.assign(Promise.resolve(value), { status: 'fulfilled' as const, value });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(userQueryKeys.me(), { id: 42, name: '운영진' });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <NewRecruitmentPage
          params={settled({ clubId: String(CLUB_ID) })}
          searchParams={settled({ cloneFrom: String(SOURCE_ID) })}
        />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  detail.mockResolvedValue({
    id: SOURCE_ID, clubId: CLUB_ID, title: '9기 신입 모집', content: '지난 안내문', capacity: 5,
    status: 'CLOSED', displayStatus: 'CLOSED', applicationMode: 'SELF', externalFormUrl: null,
    useInterview: false, targetRole: 'MEMBER', showApplicantCount: false, questions: [],
    questionItems: [{ id: 'q1', text: '지난 질문', type: 'TEXT', required: true, choices: [] }],
  } as unknown as RecruitmentDetail);
  create.mockResolvedValue(77);
});
afterEach(() => vi.unstubAllEnvs());

describe('NewRecruitmentPage — AI 모집 초안', () => {
  it('화면 설정이 꺼져 있으면 영역이 없다', async () => {
    vi.stubEnv('NEXT_PUBLIC_AI_DRAFT_ENABLED', '');
    renderPage();
    await screen.findByDisplayValue('9기 신입 모집');
    expect(screen.queryByRole('heading', { name: 'AI로 초안 만들기' })).not.toBeInTheDocument();
  });

  it('적용한 초안이 그대로 모집 생성 요청에 실리고, 측정에는 사용 여부만 남는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_AI_DRAFT_ENABLED', 'true');
    createAiDraft.mockResolvedValueOnce({
      content: 'AI 안내문',
      questionItems: [{ text: 'AI 질문', type: 'TEXT', required: true, choices: [] }],
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '초안 만들기' }));
    fireEvent.click(await screen.findByRole('button', { name: '적용하기' }));
    fireEvent.click(screen.getByLabelText(/^상시모집/));
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    fireEvent.change(screen.getByLabelText(/^시작일/), { target: { value: today } });
    fireEvent.submit(document.getElementById('recruitment-form')!);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '공개' }));

    await waitFor(() => expect(captureEvent).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledWith(CLUB_ID, expect.objectContaining({
      content: 'AI 안내문',
      questionItems: [{ id: null, text: 'AI 질문', type: 'TEXT', required: true, choices: [] }],
    }));
    expect(create.mock.calls[0]?.[1]).not.toHaveProperty('aiDraftUsage');
    const [eventName, properties] = captureEvent.mock.calls[0] ?? [];
    expect(eventName).toBe('recruitment_created');
    expect(properties).toMatchObject({ ai_draft: 'applied' });
    expect(JSON.stringify(properties)).not.toContain('AI 안내문');
  });

  it('적용하지 않은 제안이 있으면 취소할 때 묻고, 공개에 성공해 떠날 때는 묻지 않는다', async () => {
    vi.stubEnv('NEXT_PUBLIC_AI_DRAFT_ENABLED', 'true');
    createAiDraft.mockResolvedValueOnce({
      content: 'AI 안내문',
      questionItems: [{ text: 'AI 질문', type: 'TEXT', required: true, choices: [] }],
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '초안 만들기' }));
    await screen.findByRole('button', { name: '적용하기' });

    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    const leaveDialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(within(leaveDialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByLabelText(/^상시모집/));
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    fireEvent.change(screen.getByLabelText(/^시작일/), { target: { value: today } });
    fireEvent.submit(document.getElementById('recruitment-form')!);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '공개' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/manage/clubs/${CLUB_ID}/recruitments/77`));
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).not.toBeInTheDocument();
  });
});
