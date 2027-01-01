import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, createApiClient } from '@duing/api';
import { ApiClientProvider, todayKstDateString, useWriteRecommendationWish } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { ClubSummary, RecommendedClub } from '@duing/types';

vi.mock('next/navigation', () => ({
  usePathname: () => '/recommend',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
const { capture } = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock('posthog-js', () => ({ default: { capture } }));

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SESSION_ENDED_MESSAGE } from '@/app/_lib/authBoot';
import { describeFailure } from '@/app/recommend/_lib/recommendationFailure';
import { RecommendPage } from '@/app/recommend/_pages/RecommendPage';

const BASE = 'http://localhost:8080/api/v1';
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });
const sentBodies: unknown[] = [];
const favoriteRequests: string[] = [];

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  server.use(
    http.get(`${BASE}/me/favorites/ids`, () => HttpResponse.json({ ok: true, message: null, data: { clubIds: [] } })),
    http.post(`${BASE}/me/favorites/:clubId`, ({ params }) => {
      favoriteRequests.push(String(params.clubId));
      return HttpResponse.json({ ok: true, message: null, data: null });
    }),
  );
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  sentBodies.length = 0;
  favoriteRequests.length = 0;
  capture.mockReset();
  vi.useRealTimers();
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

function clubSummary(id: number, change: Partial<ClubSummary> = {}): ClubSummary {
  return {
    id,
    name: `동아리${id}`,
    category: 'SPORTS',
    division: '체육',
    college: null,
    department: null,
    logoUrl: null,
    status: 'ACTIVE',
    tags: [],
    tagline: null,
    centralClub: true,
    activeRecruitment: null,
    ...change,
  };
}
const recruiting = (id: number, quote: string | null = null, change: Partial<ClubSummary> = {}): RecommendedClub => ({
  club: clubSummary(id, {
    activeRecruitment: {
      recruitmentId: id * 10,
      displayStatus: 'OPEN',
      startDate: todayKstDateString(new Date(Date.now() - 86_400_000)),
      endDate: todayKstDateString(new Date(Date.now() + 5 * 86_400_000)),
    },
    ...change,
  }),
  quote,
});
const notRecruiting = (id: number, quote: string | null = null, change: Partial<ClubSummary> = {}): RecommendedClub => ({
  club: clubSummary(id, change),
  quote,
});

function answerWith(recommendations: RecommendedClub[], remainingToday = 2) {
  server.use(
    http.post(`${BASE}/clubs/ai-recommendations`, async ({ request }) => {
      sentBodies.push(await request.json());
      return HttpResponse.json({ ok: true, message: null, data: { recommendations, remainingToday } });
    }),
  );
}
function failWith(status: number, code: string | undefined, message = '서버 문구') {
  server.use(
    http.post(`${BASE}/clubs/ai-recommendations`, async ({ request }) => {
      sentBodies.push(await request.json());
      return HttpResponse.json({ ok: false, data: null, message, code }, { status });
    }),
  );
}

function setUp({ isLoggedIn = true } = {}) {
  if (isLoggedIn) act(() => useAuthStore.setState({ status: 'authenticated' }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{children}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
  return { queryClient, visit: () => render(<RecommendPage />, { wrapper }), wrapper };
}

/** 탭을 열어 둔 채 하루가 지나 다시 본다. */
function returnToTabNextDay() {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

async function writeWish(wish: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));
  const field = screen.getByRole('textbox', { name: '하고 싶은 것' });
  await user.clear(field);
  await user.type(field, wish);
  await user.click(screen.getByRole('button', { name: '찾아보기' }));
}

describe('찾기', () => {
  it('로그인하지 않았으면 설명과 로그인만 보인다', () => {
    setUp({ isLoggedIn: false }).visit();

    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', expect.stringMatching(/^\/login\?next=/));
    expect(screen.queryByRole('button', { name: '끌려요' })).not.toBeInTheDocument();
  });

  it('카드로 고른 답을 보낸다', async () => {
    answerWith([recruiting(1)]);
    setUp().visit();

    fireEvent.click(screen.getByRole('button', { name: '끌려요' }));
    fireEvent.click(await screen.findByRole('button', { name: '다 골랐어요' }));
    fireEvent.click(screen.getByRole('button', { name: '실력' }));
    await screen.findByRole('heading', { level: 1, name: '마지막 한 장이에요' });
    fireEvent.click(screen.getByRole('button', { name: '처음이에요' }));

    expect(await screen.findByRole('heading', { level: 1, name: /지금 지원한다면/ })).toHaveFocus();
    expect(sentBodies).toEqual([
      { choices: { interests: [expect.any(String)], goal: 'SKILL', experience: 'BEGINNER', avoids: [] } },
    ]);
  });

  it('적은 글은 50자까지이고, 창을 닫았다 열어도 남는다', async () => {
    const user = userEvent.setup();
    setUp().visit();
    await user.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));
    const field = screen.getByRole('textbox', { name: '하고 싶은 것' });
    expect(field).toHaveAttribute('maxlength', '50');

    await user.type(field, '밤에 별 보러 가고 싶어요');
    expect(screen.getByText('14/50자')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));

    expect(screen.getByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('밤에 별 보러 가고 싶어요');
    expect(sentBodies).toEqual([]);
  });

  it('두 글자가 안 되면 보내지 않고 알려 준다', async () => {
    setUp().visit();
    await writeWish(' 춤 ');

    expect(screen.getByRole('alert')).toHaveTextContent('2자 이상 적어 주세요.');
    expect(sentBodies).toEqual([]);
  });

  it('탐색에서 넘어온 검색어는 창에 채워 두고 보내지는 않는다', async () => {
    const { visit, wrapper } = setUp();
    function MissedSearch() {
      const write = useWriteRecommendationWish();
      return <button onClick={() => write('별 보는 동아리')}>넘기기</button>;
    }
    const explore = render(<MissedSearch />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: '넘기기' }));
    explore.unmount();
    visit();

    expect(screen.getByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('별 보는 동아리');
    expect(sentBodies).toEqual([]);

    // 누른 링크는 앞 화면과 함께 사라졌다 — 닫으면 초점이 갈 곳이 있어야 한다.
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('찾아보기를 빠르게 두 번 눌러도 한 번만 보낸다', async () => {
    answerWith([recruiting(1)]);
    setUp().visit();
    fireEvent.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));
    fireEvent.change(await screen.findByRole('textbox', { name: '하고 싶은 것' }), { target: { value: '볼링' } });
    const find = screen.getByRole('button', { name: '찾아보기' });
    // 다시 그려져 버튼이 사라지기 전에 두 번 누른다.
    act(() => {
      find.click();
      find.click();
    });

    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    expect(sentBodies).toEqual([{ wish: '볼링' }]);
  });

  it('기다리는 동안 알려 준다', async () => {
    let answer = () => {};
    server.use(
      http.post(`${BASE}/clubs/ai-recommendations`, async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json({ ok: true, message: null, data: { recommendations: [], remainingToday: 2 } });
      }),
    );
    const { queryClient, visit } = setUp();
    visit();
    await writeWish('볼링 치고 싶어요');

    const heading = await screen.findByRole('heading', { level: 1, name: /AI가 동아리 소개를\s*읽고 있어요/ });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 요청을 끝내고 나간다 — 남은 요청이 시간 초과로 끝나며 뒤 테스트의 측정에 끼어들지 않게.
    answer();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
  });
});

describe('결과', () => {
  async function showResult(recommendations: RecommendedClub[], remainingToday?: number) {
    answerWith(recommendations, remainingToday);
    const scene = setUp();
    const view = scene.visit();
    await writeWish('볼링 치고 싶어요');
    return { ...scene, view };
  }

  it('모집 중 첫 곳을 크게, 나머지는 두 묶음으로 보인다', async () => {
    await showResult([
      recruiting(1, '볼링을 좋아하는 분'),
      recruiting(2),
      notRecruiting(3, '매주 볼링장에 가요'),
      // 마감된 모집은 모집 안 함이다 — 고르는 사이 끝날 수 있다.
      recruiting(4, null, { activeRecruitment: { recruitmentId: 40, displayStatus: 'CLOSED', startDate: '2026-01-01', endDate: '2026-01-02' } }),
    ]);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('지금 지원한다면 AI 추천');
    expect(screen.getByRole('link', { name: '동아리1 지원하러 가기' })).toHaveAttribute('href', '/clubs/1');
    const [open, closed] = screen.getAllByRole('list').map((list) => within(list).getAllByRole('listitem'));
    expect(open?.map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/clubs/2']);
    expect(open?.[0]).toHaveTextContent('D-5');
    expect(closed?.map((row) => within(row).getByRole('link').getAttribute('href'))).toEqual(['/clubs/3', '/clubs/4']);
    expect(closed?.[1]).not.toHaveTextContent('마감');
    expect(screen.getByText('매주 볼링장에 가요').tagName).toBe('Q');
    expect(screen.getByText('오늘 2번 더 할 수 있어요')).toBeInTheDocument();
  });

  it('근거 문장이 없으면 한 줄 소개를 보인다', async () => {
    await showResult([recruiting(1, null, { tagline: '함께 굴려요' })]);

    expect(await screen.findByText('함께 굴려요')).toBeInTheDocument();
  });

  it('모집 중이 한 곳이고 모집 안 하는 곳이 없으면 빈 묶음은 제목째 없다', async () => {
    await showResult([recruiting(1)]);

    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    expect(screen.queryByText('여기도 지금 지원할 수 있어요')).not.toBeInTheDocument();
    expect(screen.queryByText('지금은 모집 안 하지만 잘 맞아요')).not.toBeInTheDocument();
  });

  it('모집 중인 곳이 없으면 제목이 달라지고, 모집 안 하는 곳은 몇 곳이든 다 보인다', async () => {
    await showResult([3, 4, 5, 6, 7, 8].map((id) => notRecruiting(id)));

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('지금 모집하는 곳 중에는 딱 맞는 곳이 없어요');
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.queryByText('지원하러 가기')).not.toBeInTheDocument();
  });

  it('한 곳도 없으면 다시 적거나 카드로 찾게 한다 — 적은 글은 남아 있다', async () => {
    await showResult([]);

    expect(await screen.findByRole('heading', { name: '맞는 동아리를 찾지 못했어요' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 적기' }));
    expect(await screen.findByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('볼링 치고 싶어요');
  });

  it('한 곳도 없고 오늘 횟수도 다 썼으면 다시 적으라고 하지 않고 언제 채워지는지 알려 준다', async () => {
    await showResult([], 0);

    expect(await screen.findByRole('heading', { name: '맞는 동아리를 찾지 못했어요' })).toBeInTheDocument();
    expect(screen.getByText('오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);

    returnToTabNextDay();

    expect(screen.getByRole('button', { name: '다시 적기' })).toBeInTheDocument();
  });

  it('찜은 이동하지 않고 찜만 한다', async () => {
    await showResult([recruiting(1), notRecruiting(3)]);
    const row = await screen.findByRole('listitem');
    const heart = await within(row).findByRole('button', { name: '찜 추가' });
    await waitFor(() => expect(heart).toBeEnabled());

    fireEvent.click(heart);

    await waitFor(() => expect(favoriteRequests).toEqual(['3']));
    expect(capture).not.toHaveBeenCalledWith('ai_recommendation_club_opened', expect.anything());
  });

  it('오늘 횟수를 다 쓰면 다시 하기 대신 언제 채워지는지 알려 준다', async () => {
    await showResult([recruiting(1)], 0);

    expect(await screen.findByText('오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 해 보기' })).not.toBeInTheDocument();
  });

  it('다 쓴 결과라도 열어 둔 탭을 오전 9시가 지나 다시 보면 다시 할 수 있다', async () => {
    await showResult([recruiting(1)], 0);
    await screen.findByText(/오늘은 모두 썼어요/);
    returnToTabNextDay();

    expect(screen.getByRole('button', { name: '다시 해 보기' })).toBeInTheDocument();
    expect(screen.queryByText(/번 더 할 수 있어요/)).not.toBeInTheDocument();
  });

  it('"다시 해 보기"는 첫 카드로 돌아간다', async () => {
    await showResult([recruiting(1)]);
    fireEvent.click(await screen.findByRole('button', { name: '다시 해 보기' }));

    expect(await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' })).toHaveFocus();
  });

  it('"다시 해 보기"로 다시 찾아 실패해도 앞서 받은 추천을 볼 수 있고, 성공하면 새 추천으로 바뀐다', async () => {
    await showResult([recruiting(1)]);
    fireEvent.click(await screen.findByRole('button', { name: '다시 해 보기' }));
    await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' });
    failWith(502, 'AI_RECOMMENDATION_FAILED');
    await writeWish('별 보고 싶어요');
    fireEvent.click(await screen.findByRole('button', { name: '받은 추천 보기' }));
    expect(await screen.findByRole('link', { name: '동아리1 지원하러 가기' })).toBeInTheDocument();
    // 실패한 요청도 횟수를 썼을 수 있어, 추천을 받을 때의 남은 횟수는 이제 맞지 않다.
    expect(screen.queryByText(/번 더 할 수 있어요/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '다시 해 보기' }));
    await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' });
    answerWith([recruiting(2)], 1);
    await writeWish('별 보고 싶어요');

    expect(await screen.findByRole('link', { name: '동아리2 지원하러 가기' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '동아리1 지원하러 가기' })).not.toBeInTheDocument();
  });

  it('다시 찾은 결과가 한 곳도 없어도 앞서 받은 추천으로 돌아갈 수 있고, 남은 횟수는 마지막 요청의 것이다', async () => {
    await showResult([recruiting(1)], 1);
    fireEvent.click(await screen.findByRole('button', { name: '다시 해 보기' }));
    await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' });
    answerWith([], 0);
    await writeWish('재미있는 거');
    await screen.findByRole('heading', { level: 1, name: '맞는 동아리를 찾지 못했어요' });

    fireEvent.click(screen.getByRole('button', { name: '받은 추천 보기' }));

    expect(await screen.findByRole('link', { name: '동아리1 지원하러 가기' })).toBeInTheDocument();
    expect(screen.getByText('오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 해 보기' })).not.toBeInTheDocument();
  });

  it('탐색으로 가는 길이 있다', async () => {
    await showResult([recruiting(1)]);

    expect(await screen.findByRole('link', { name: '동아리 둘러보기' })).toHaveAttribute('href', '/clubs');
  });

  it('동아리 화면에 갔다 오면 다시 묻지 않고 보던 결과가 있다', async () => {
    const { view, visit } = await showResult([recruiting(1)]);
    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    view.unmount();
    visit();

    expect(screen.getByRole('link', { name: '동아리1 지원하러 가기' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
    expect(sentBodies).toHaveLength(1);
  });

  it('로그아웃하면 결과와 적은 글이 사라진다', async () => {
    const { queryClient, view, visit } = await showResult([recruiting(1)]);
    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    act(() => {
      useAuthStore.setState({ status: 'unauthenticated' });
      queryClient.clear();
    });
    expect(screen.getByRole('link', { name: '로그인' })).toBeInTheDocument();
    view.unmount();

    act(() => useAuthStore.setState({ status: 'authenticated' }));
    visit();
    fireEvent.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));

    expect(await screen.findByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('');
  });
});

describe('실패', () => {
  it.each([
    [400, 'AI_RECOMMENDATION_WISH_TOO_SHORT', '조금 더 적어 주세요', ['카드로 찾기', '다시 적기']],
    [429, 'AI_RECOMMENDATION_USER_LIMIT', '오늘은 모두 썼어요', []],
    [503, 'AI_RECOMMENDATION_QUOTA_EXHAUSTED', '준비된 AI 추천이 모두 쓰였어요', ['카드로 찾기', '다시 시도']],
    [503, 'AI_RECOMMENDATION_DISABLED', '지금은 AI 추천을 쓸 수 없어요', []],
    [502, 'AI_RECOMMENDATION_FAILED', '추천을 가져오지 못했어요', ['카드로 찾기', '다시 시도']],
  ])('%d %s — 할 수 있는 일만 보이고 탐색으로 갈 수 있다', async (status, code, title, buttons) => {
    failWith(status, code);
    setUp().visit();
    await writeWish('볼링 치고 싶어요');

    expect(await screen.findByRole('heading', { level: 1, name: title })).toHaveFocus();
    expect(screen.queryAllByRole('button').map((button) => button.textContent)).toEqual(buttons);
    expect(screen.getByRole('link', { name: '동아리 둘러보기' })).toHaveAttribute('href', '/clubs');
  });

  it('서버가 글의 길이를 거절하면(전용 코드 없는 400) 같은 글로 다시 시도하지 않고 고쳐 적게 한다', async () => {
    failWith(400, undefined, 'wish: 하고 싶은 것을 50자 이하로 적어 주세요.');
    setUp().visit();
    await writeWish('볼링 치고 싶어요');

    expect(await screen.findByRole('heading', { level: 1, name: '조금 줄여 주세요' })).toHaveFocus();
    expect(screen.getByText('하고 싶은 것을 50자 이하로 적어 주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다시 적기' }));
    expect(await screen.findByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('볼링 치고 싶어요');
  });

  it('글과 상관없는 400 은 길이 탓이라고 하지 않는다', () => {
    expect(describeFailure(new ApiError(400, '요청 본문을 해석할 수 없습니다.')).action).toBe('retry');
  });

  it('종교에 관한 글은 탐색의 종교 분류로 안내하고 고쳐 적을 수 있다. 막힌 이유는 측정에 보내지 않는다', async () => {
    failWith(400, 'AI_RECOMMENDATION_RELIGIOUS_WISH');
    setUp().visit();
    await writeWish('기독교 동아리 찾아요');

    expect(
      await screen.findByRole('heading', { level: 1, name: '종교에 관한 글은 AI로 보내지 않아요' }),
    ).toHaveFocus();
    expect(screen.getByRole('link', { name: '종교 동아리 보기' })).toHaveAttribute('href', '/clubs?category=RELIGION');
    expect(capture).not.toHaveBeenCalled();
    // 자동 수집은 글자를 가려도 누른 요소의 순번을 보낸다 — 이 화면의 링크는 막혔을 때만 있어 순번만으로 드러난다.
    expect(screen.getByRole('link', { name: '종교 동아리 보기' }).closest('.ph-no-capture')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '다시 적기' }));
    expect(await screen.findByRole('textbox', { name: '하고 싶은 것' })).toHaveValue('기독교 동아리 찾아요');
    // 창에서 누른 "찾아보기"만 남아도, 뒤따르는 이용 통계가 없어 막힌 것이 드러난다.
    expect(screen.getByRole('dialog')).toHaveClass('ph-no-capture');
  });

  it.each([
    'AI_RECOMMENDATION_RELIGIOUS_WISH',
    'AI_RECOMMENDATION_WISH_TOO_SHORT',
  ])('%s 로 거절된 뒤에도 카드로 찾을 수 있고, 받은 추천에는 남은 횟수가 그대로 있다', async (code) => {
    answerWith([recruiting(1)], 2);
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    fireEvent.click(screen.getByRole('button', { name: /다시 해 보기/ }));
    failWith(400, code);
    await writeWish('기독교 동아리 찾아요');
    fireEvent.click(await screen.findByRole('button', { name: '받은 추천 보기' }));
    expect(screen.getByText(/2번 더/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /다시 해 보기/ }));
    await writeWish('기독교 동아리 찾아요');
    fireEvent.click(await screen.findByRole('button', { name: '카드로 찾기' }));
    expect(await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' })).toBeInTheDocument();
  });

  it('직접 적기 전에 종교 같은 내 정보는 적지 말라고 알려 준다', async () => {
    setUp().visit();
    fireEvent.click(screen.getByRole('button', { name: '하고 싶은 걸 직접 적어도 돼요' }));

    expect(await screen.findByRole('dialog')).toHaveAccessibleDescription(
      '이름·연락처·건강 상태·종교 같은 내 정보는 적지 마세요.',
    );
  });

  it('다시 시도는 같은 글을 다시 보낸다', async () => {
    failWith(502, 'AI_RECOMMENDATION_FAILED');
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    answerWith([recruiting(1)]);
    fireEvent.click(retry);

    expect(await screen.findByRole('link', { name: '동아리1 지원하러 가기' })).toBeInTheDocument();
    expect(sentBodies).toEqual([{ wish: '볼링 치고 싶어요' }, { wish: '볼링 치고 싶어요' }]);
  });

  it('기다리다 다른 화면에 간 사이 실패해도, 돌아오면 이유를 알려 주고 같은 글로 다시 시도할 수 있다', async () => {
    let answer = () => {};
    server.use(
      http.post(`${BASE}/clubs/ai-recommendations`, async ({ request }) => {
        sentBodies.push(await request.json());
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json({ ok: false, data: null, message: '서버 문구', code: 'AI_RECOMMENDATION_FAILED' }, { status: 502 });
      }),
    );
    const { queryClient, visit } = setUp();
    const view = visit();
    await writeWish('볼링 치고 싶어요');
    await screen.findByRole('heading', { level: 1, name: /읽고 있어요/ });
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    view.unmount();
    answer();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    visit();

    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    await waitFor(() => expect(sentBodies).toEqual([{ wish: '볼링 치고 싶어요' }, { wish: '볼링 치고 싶어요' }]));
    expect(capture).toHaveBeenCalledWith('ai_recommendation_requested', {
      method: 'wish',
      result_count: null,
      failure: 'AI_RECOMMENDATION_FAILED',
    });
  });

  it('추천을 받아 둔 채 한도에 막혀도 받은 추천을 다시 볼 수 있다', async () => {
    answerWith([recruiting(1)], 1);
    const { visit, wrapper } = setUp();
    const firstVisit = visit();
    await writeWish('볼링 치고 싶어요');
    await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    firstVisit.unmount();
    function MissedSearch() {
      const write = useWriteRecommendationWish();
      return <button onClick={() => write('별 보는 동아리')}>넘기기</button>;
    }
    const explore = render(<MissedSearch />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: '넘기기' }));
    explore.unmount();
    failWith(429, 'AI_RECOMMENDATION_USER_LIMIT');
    visit();
    fireEvent.click(screen.getByRole('button', { name: '찾아보기' }));
    await screen.findByRole('heading', { level: 1, name: '오늘은 모두 썼어요' });

    fireEvent.click(screen.getByRole('button', { name: '받은 추천 보기' }));

    expect(await screen.findByRole('link', { name: '동아리1 지원하러 가기' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(screen.getByText('오늘은 모두 썼어요. 다음 오전 9시에 다시 채워져요.')).toBeInTheDocument();
  });

  it('맞는 동아리가 없던 결과는 "받은 추천 보기"로 보이지 않는다', async () => {
    answerWith([], 1);
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    fireEvent.click(await screen.findByRole('button', { name: '다시 적기' }));
    failWith(429, 'AI_RECOMMENDATION_USER_LIMIT');
    fireEvent.click(await screen.findByRole('button', { name: '찾아보기' }));
    await screen.findByRole('heading', { level: 1, name: '오늘은 모두 썼어요' });

    expect(screen.queryByRole('button', { name: '받은 추천 보기' })).not.toBeInTheDocument();
  });

  it('실패한 뒤 "카드로 찾기"는 첫 카드로 돌아간다', async () => {
    failWith(502, 'AI_RECOMMENDATION_FAILED');
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    fireEvent.click(await screen.findByRole('button', { name: '카드로 찾기' }));

    expect(await screen.findByRole('heading', { level: 1, name: '끌리는 활동을 모아요' })).toHaveFocus();
  });

  it('한도로 막힌 화면도 열어 둔 탭을 오전 9시가 지나 다시 보면 첫 카드로 돌아간다', async () => {
    failWith(429, 'AI_RECOMMENDATION_USER_LIMIT');
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    await screen.findByRole('heading', { level: 1, name: '오늘은 모두 썼어요' });
    returnToTabNextDay();

    expect(screen.getByRole('heading', { level: 1, name: '끌리는 활동을 모아요' })).toBeInTheDocument();
  });

  it('다른 탭에서 로그아웃해 막혔으면 인터넷 연결 탓이라고 하지 않는다', () => {
    const blocked = new ApiError(0, SESSION_ENDED_MESSAGE, undefined, 'NETWORK');

    expect(describeFailure(blocked)).toEqual({
      title: '추천을 가져오지 못했어요',
      description: '로그아웃되었어요. 이 화면에서는 저장되지 않아요. 새로고침한 뒤 다시 찾아 주세요.',
      action: null,
    });
    expect(describeFailure(new ApiError(0, '연결 실패', undefined, 'NETWORK')).action).toBe('retry');
  });
});

describe('측정', () => {
  it('방법·개수·누른 묶음만 보내고 적은 글과 고른 답은 보내지 않는다', async () => {
    answerWith([recruiting(1), notRecruiting(3)]);
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    const top = await screen.findByRole('link', { name: '동아리1 지원하러 가기' });
    for (const link of [top, screen.getByRole('link', { name: '동아리3' })]) {
      link.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(link);
    }

    expect(capture.mock.calls).toEqual([
      ['ai_recommendation_requested', { method: 'wish', result_count: 2, failure: null }],
      ['ai_recommendation_club_opened', { club_id: 1, group: 'top' }],
      ['ai_recommendation_club_opened', { club_id: 3, group: 'not_recruiting' }],
    ]);
  });

  it('실패하면 종류를 보낸다', async () => {
    failWith(502, 'AI_RECOMMENDATION_FAILED');
    setUp().visit();
    await writeWish('볼링 치고 싶어요');
    await screen.findByRole('button', { name: '다시 시도' });

    expect(capture.mock.calls).toEqual([
      ['ai_recommendation_requested', { method: 'wish', result_count: null, failure: 'AI_RECOMMENDATION_FAILED' }],
    ]);
  });
});
