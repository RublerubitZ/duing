import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';

/** 실제 QueryClient 로 감싸 그린다 — 대시보드 카드처럼 useQueryClient 를 부르는 컴포넌트용. rerender 도 같은 클라이언트로 감싼다. */
export function renderWithQueryClient(
  ui: ReactElement,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  // debug 를 빼고 고른다 — RenderResult 전체를 내보내면 debug 의 pretty-format 타입이 두 버전으로 갈려 타입 검사가 깨진다
): Pick<ReturnType<typeof render>, 'container' | 'rerender' | 'unmount'> & { queryClient: QueryClient } {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { container, rerender, unmount } = render(ui, { wrapper });
  return { container, rerender, unmount, queryClient };
}
