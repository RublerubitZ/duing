/**
 * @vitest-environment node
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

vi.mock('next/navigation', () => ({ usePathname: () => '/events', useSelectedLayoutSegment: () => null }));

import { EventsPage } from '@/app/events/_pages/EventsPage';

afterEach(() => vi.restoreAllMocks());

// 정적 HTML 은 빌드한 날의 것이다 — 날짜에 따라 바뀌는 글이 실리면 다음 날부터 거짓이고 첫 렌더와 어긋난다.
describe('/events — 서버 렌더', () => {
  it('제목과 로딩 뼈대만 담고, 날짜에 따라 바뀌는 글은 없다', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
          <EventsPage />
        </ApiClientProvider>
      </QueryClientProvider>,
    );

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(html).toMatch(/<h1[^>]*>행사<\/h1>/);
    expect(html).toContain('행사 불러오는 중');
    expect(html).not.toMatch(/오늘|D-|진행 중|종료/);
  });
});
