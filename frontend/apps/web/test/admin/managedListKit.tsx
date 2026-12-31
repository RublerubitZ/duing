import type { ReactElement } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HttpResponse } from 'msw';
import { expect, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';

/** 공지·FAQ·이벤트·배너 목록의 모바일 테스트가 함께 쓰는 틀 — 응답 봉투, 쪽 나누기, 폭 바꾸기, 시트 열기. */
export const NOW = new Date('2026-12-15T12:00:00+09:00');
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

export const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
export const failure = (message: string, status: number) =>
  HttpResponse.json({ ok: false, message, data: null }, { status });
export const noContent = () => new HttpResponse(null, { status: 204 });

/** 백엔드 PageResponse 와 같은 모양 — 주소의 page·size 로 자른다. */
export function pageOf<TItem>(items: TItem[], request: Request) {
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page') ?? 0);
  const size = Number(params.get('size') ?? 20);
  return json({
    content: items.slice(page * size, (page + 1) * size),
    page,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
    hasNext: items.length > (page + 1) * size,
  });
}

let isDesktop = false;
const widthListeners = new Set<() => void>();

/** 닫힌 시트가 되돌리는 history.back() 은 jsdom 에서 늦게 도착한다 — 그 전에 새 시트를 열면 새 시트가 닫힌다. */
const overlayHistorySettled = () => waitFor(() => expect(hasPendingSelfTraversal()).toBe(false));

/** 휴대폰 폭과 멈춘 시계로 시작한다 — 시계만 가짜다(타이머까지 바꾸면 msw 가 멈춘다). */
export async function stubPhone() {
  await overlayHistorySettled();
  // 앞 테스트가 남긴 두 번 두드리기 막기를 뗀다 — 때가 지난 뒤 첫 누름에서 떨어지는데, 시계가 되감기면 이번 누름을 삼킨다.
  window.dispatchEvent(new Event('click'));
  isDesktop = false;
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
}

export function restorePhone() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

export function setDesktop(next: boolean) {
  isDesktop = next;
  act(() => widthListeners.forEach((notify) => notify()));
}

export function renderPage(page: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>
    </ApiClientProvider>,
  );
  return queryClient;
}

/** 시트와 확인 창은 막 열리거나 닫힌 뒤 300ms 동안 누름을 흘려보낸다. */
export const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

export async function openSheet(title: string) {
  await userEvent.click(await screen.findByRole('button', { name: `${title} 관리` }));
  const sheet = await screen.findByRole('dialog', { name: title });
  passDoubleTapWindow();
  return sheet;
}

export async function closeSheet(sheet: HTMLElement) {
  await press(sheet, '창 닫기');
  await waitFor(() => expect(sheet).not.toBeInTheDocument());
  await overlayHistorySettled();
  passDoubleTapWindow();
}

/** 시트의 삭제를 눌러 확인 창을 띄운다. */
export async function openDelete(sheet: HTMLElement, confirmTitle: string) {
  await userEvent.click(within(sheet).getByRole('button', { name: /^삭제/ }));
  return screen.findByRole('dialog', { name: confirmTitle });
}

export const press = (container: HTMLElement, name: string | RegExp) =>
  userEvent.click(within(container).getByRole('button', { name }));
