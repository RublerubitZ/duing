import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { BankMatchingClub } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { BankMatchingClubs } from '@/app/admin/bank-matching/_components/BankMatchingClubs';

/** 자동매칭 관리의 모바일(768px 미만) 모양 — 카드 값과 등록 불가 까닭. 오류 문구·검색은 bank-matching-clubs.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeClub = (overrides: Partial<BankMatchingClub> = {}): BankMatchingClub => ({
  clubId: 1, clubName: '들꽃', bank: 'KB', accountHolder: '정하늘', maskedAccountNumber: '****7890', eligible: true,
  ineligibleReason: null, registered: false, ...overrides,
});

let clubs: BankMatchingClub[] = [];
let changes: Array<{ clubId: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/admin/clubs/bank-matching', () =>
    json({ clubs, registeredCount: clubs.filter((club) => club.registered).length }),
  ),
  http.put('*/admin/clubs/:clubId/bank-matching', async ({ params, request }) => {
    changes.push({ clubId: String(params.clubId), body: await request.json() });
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  clubs = [];
  changes = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderClubs = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <BankMatchingClubs />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
const findCard = async (clubName: string) => within((await screen.findByText(clubName)).closest('li')!);

describe('자동매칭 관리 — 모바일', () => {
  it('등록 수는 상단 바가 적으므로 화면의 상자는 감추고, 카드 버튼으로 등록·해제한다', async () => {
    clubs = [
      makeClub({ registered: true }),
      makeClub({ clubId: 2, clubName: '새벽별', bank: 'NH', maskedAccountNumber: null }),
    ];
    const user = userEvent.setup();
    renderClubs();

    const registered = await findCard('들꽃');
    expect(registered.getByText('KB국민 · 정하늘 · ****7890')).toBeInTheDocument();
    expect(registered.getByText('자동매칭 활성')).toBeInTheDocument();
    expect(screen.getByText('자동매칭 등록 1개 동아리').parentElement).toHaveClass('max-md:hidden');
    const unregistered = await findCard('새벽별');
    expect(unregistered.getByText('NH농협 · 정하늘 · 계좌 확인 불가')).toBeInTheDocument();

    await user.click(registered.getByRole('button', { name: '해제' }));
    await user.click(unregistered.getByRole('button', { name: '등록' }));

    await waitFor(() =>
      expect(changes).toEqual([
        { clubId: '1', body: { active: false } },
        { clubId: '2', body: { active: true } },
      ]),
    );
  });

  it('등록할 수 없는 까닭은 서버가 준 문구를 한 번만 글로 적는다', async () => {
    clubs = [
      makeClub({
        bank: 'SHINHAN', eligible: false, ineligibleReason: '지원하지 않는 은행입니다(농협·KB국민·우리·기업만 가능).',
      }),
    ];
    renderClubs();

    const card = await findCard('들꽃');
    expect(card.getByText(/^자동매칭 비활성/)).toHaveTextContent(
      /^자동매칭 비활성 · 지원하지 않는 은행입니다\(농협·KB국민·우리·기업만 가능\)\.$/,
    );
    expect(card.getByRole('button', { name: '등록' })).toBeDisabled();
  });

  // 지금 서버는 부적격이면 까닭을 꼭 채운다 — 타입이 허용하는 빈 까닭에서도 비활성 버튼만 남지 않게 한다.
  it('까닭이 비어 오면 데스크탑에서 title 로만 보이던 문구를 글로 적는다', async () => {
    clubs = [makeClub({ eligible: false, ineligibleReason: null })];
    renderClubs();

    const status = (await findCard('들꽃')).getByText(/^자동매칭 비활성/);
    expect(status).toHaveTextContent('자동매칭 비활성 · 등록할 수 없는 동아리예요');

    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));
    expect(status).toHaveTextContent(/^자동매칭 비활성$/);
  });
});
