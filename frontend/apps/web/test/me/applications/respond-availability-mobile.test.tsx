import type { ReactNode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { ApplicantInterviewSelectableSlot } from '@duing/types';

import { RespondAvailabilityModal } from '@/app/me/applications/[applicationId]/_components/RespondAvailabilityModal';

import { settleHistory, unsavedConfirm } from '../../shared/formModalClose';
import { stubViewport } from '../../shared/mobileViewport';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const slot = (slotId: number, day: string, start: string, end: string, selected = false): ApplicantInterviewSelectableSlot => ({
  slotId,
  startTime: `2027-01-${day}T${start}:00`,
  endTime: `2027-01-${day}T${end}:00`,
  selected,
});
const SLOTS = [slot(1, '05', '17:00', '17:30'), slot(2, '05', '17:30', '18:00'), slot(3, '06', '18:00', '18:30')];

const server = setupServer();
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
let sentBodies: unknown[] = [];

function mockRespond(status = 200) {
  server.use(
    http.put('*/applications/42/interview-availability', async ({ request }) => {
      sentBodies.push(await request.json());
      return status === 200
        ? HttpResponse.json({ ok: true, data: null, message: null })
        : HttpResponse.json({ ok: false, data: null, message: '응답 기간이 종료되었습니다.' }, { status });
    }),
  );
}

function renderModal(slots = SLOTS) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientProvider>
  );
  const onClose = vi.fn();
  const modal = (latestSlots: ApplicantInterviewSelectableSlot[] | null) => (
    <RespondAvailabilityModal onClose={onClose} applicationId={42} clubName="코드브루" slots={latestSlots} />
  );
  const { rerender } = render(modal(slots), { wrapper });
  return Object.assign(onClose, {
    refetch: (latestSlots: ApplicantInterviewSelectableSlot[] | null) => rerender(modal(latestSlots)),
  });
}

const noSlotToggle = () => screen.getByRole('checkbox', { name: /되는 시간이 없어요/ });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  sentBodies = [];
  window.history.replaceState({ marker: 'prev' }, '', '/test-page');
  window.history.pushState({ marker: 'page' }, '', '/test-page');
});
afterEach(async () => {
  cleanup();
  await settleHistory();
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

describe('면접 가능한 시간 고르기 — 모바일', () => {
  it('제목과 동아리 이름, 많이 고르라는 안내와 한 번의 길이를 보여준다', () => {
    stubViewport(true);
    renderModal();
    expect(screen.getByRole('dialog', { name: '면접 가능한 시간 고르기' })).toHaveTextContent('코드브루');
    expect(screen.getByText(/되는 시간을 모두 골라 주세요\./)).toBeInTheDocument();
    expect(screen.getByText(/많이 고를수록 원하는 때에 잡히기 쉽습니다\. 한 번에 30분입니다\./)).toBeInTheDocument();
  });

  it('길이가 섞였으면 한 번의 길이를 적지 않는다', () => {
    stubViewport(true);
    renderModal([...SLOTS, slot(4, '06', '19:00', '20:00')]);
    expect(screen.getByText(/많이 고를수록 원하는 때에 잡히기 쉽습니다\./)).toBeInTheDocument();
    expect(screen.queryByText(/한 번에/)).not.toBeInTheDocument();
  });

  it('고른 수가 버튼에 보이고, 0개면 잠기고, 날짜 전체로 고른 그대로 보낸다', async () => {
    stubViewport(true);
    mockRespond();
    const user = userEvent.setup();
    const onClose = renderModal();
    expect(screen.getByRole('button', { name: '0개 보내기' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '1월 5일 (화) 이 날 모두' }));
    await user.click(screen.getByRole('button', { name: '18:00 ~ 18:30' }));
    await user.click(screen.getByRole('button', { name: '3개 보내기' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(sentBodies).toEqual([{ slotIds: [1, 2, 3] }]);
  });

  it('되는 시간이 없으면 적은 말만 보낸다(고른 시간은 싣지 않는다)', async () => {
    stubViewport(true);
    mockRespond();
    const user = userEvent.setup();
    const onClose = renderModal([slot(1, '05', '17:00', '17:30', true)]);

    await user.click(noSlotToggle());
    await user.type(screen.getByRole('textbox'), '평일 저녁 7시 이후만 가능합니다.');
    await user.click(screen.getByRole('button', { name: '되는 시간 없음 보내기' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(sentBodies).toEqual([{ noAvailableSlot: true, alternativeText: '평일 저녁 7시 이후만 가능합니다.' }]);
  });

  it('거절되면 서버 문구를 창 안에 보이고 고른 시간을 남긴다', async () => {
    stubViewport(true);
    mockRespond(409);
    const user = userEvent.setup();
    const onClose = renderModal();
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '1개 보내기' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('응답 기간이 종료되었습니다.');
    expect(screen.getByRole('button', { name: '1개 보내기' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('고른 시간이 그사이 지워져 거절되면, 다시 받은 목록에서 그 시간만 빠지고 나머지 선택과 문구는 남는다', async () => {
    stubViewport(true);
    mockRespond(400);
    const user = userEvent.setup();
    const onClose = renderModal();
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '18:00 ~ 18:30' }));
    await user.click(screen.getByRole('button', { name: '2개 보내기' }));
    await screen.findByRole('alert');

    onClose.refetch([slot(2, '05', '17:30', '18:00'), slot(3, '06', '18:00', '18:30')]);
    expect(screen.queryByRole('button', { name: '17:00 ~ 17:30' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '18:00 ~ 18:30' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '1개 보내기' }));
    await waitFor(() => expect(sentBodies).toEqual([{ slotIds: [1, 3] }, { slotIds: [3] }]));
  });

  it('배정이 시작돼 거절되고 고를 시간이 없어져도 창과 고른 시간은 남는다', async () => {
    stubViewport(true);
    mockRespond(409);
    const user = userEvent.setup();
    const onClose = renderModal();
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '1개 보내기' }));
    await screen.findByRole('alert');

    onClose.refetch(null);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '17:00 ~ 17:30' })).toHaveAttribute('aria-pressed', 'true');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('고른 것이 있으면 닫기 전에 묻고, 없으면 바로 닫는다', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    const onClose = renderModal();
    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '모달 닫기' }));
    expect(unsavedConfirm()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();

    await user.click(screen.getByRole('button', { name: '17:00 ~ 17:30' }));
    await user.click(screen.getByRole('button', { name: '모달 닫기' }));
    expect(unsavedConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('PC 는 제목·버튼·토글이 지금 그대로다', () => {
    renderModal();
    expect(screen.getByRole('dialog', { name: '면접 가능 시간 선택' })).not.toHaveTextContent('코드브루');
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '가능한 시간이 없어요' })).toBeInTheDocument();
  });
});
