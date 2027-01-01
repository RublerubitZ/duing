import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();
vi.mock('@sentry/nextjs', () => ({ captureException: (...args: unknown[]) => captureException(...args) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<'a'> & { href: string }) => (
    <a href={href} data-client-navigation="" {...rest}>{children}</a>
  ),
}));

import { RouteErrorView } from '@/app/_components/RouteErrorView';
import GlobalError from '@/app/global-error';

const reloadSpy = vi.fn();

// Turbopack 런타임이 조각을 못 받았을 때 던지는 오류 모양(운영 빌드를 Chromium·WebKit 에서 확인).
function chunkLoadError(): Error {
  const error = new Error('Failed to load chunk /_next/static/chunks/2nev5ggj9-qr7.js from module 41293');
  error.name = 'ChunkLoadError';
  return error;
}

beforeEach(() => {
  captureException.mockClear();
  reloadSpy.mockClear();
  vi.stubGlobal('location', { ...window.location, reload: reloadSpy });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RouteErrorView', () => {
  it('오류를 Sentry 로 보고하고 다시 시도·홈으로 를 제공한다', async () => {
    const error = new Error('boom');
    const reset = vi.fn();
    render(<RouteErrorView error={error} reset={reset} />);

    expect(captureException).toHaveBeenCalledWith(error);
    expect(screen.getByRole('heading', { level: 1, name: '잠시 문제가 생겼어요' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
  });

  it('조각을 못 받은 오류가 아니면 홈으로 는 앱 안 이동 그대로다', () => {
    render(<RouteErrorView error={new Error('boom')} reset={vi.fn()} />);

    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('data-client-navigation');
  });

  it('조각을 못 받은 오류면 홈으로 는 문서를 새로 받는다 — 홈 조각도 실패로 남아 있을 수 있다', () => {
    render(<RouteErrorView error={chunkLoadError()} reset={vi.fn()} />);

    const homeLink = screen.getByRole('link', { name: '홈으로' });
    expect(homeLink).toHaveAttribute('href', '/');
    expect(homeLink).not.toHaveAttribute('data-client-navigation');
  });
});

describe.each([
  ['구역 오류 화면', RouteErrorView],
  ['전체 오류 화면', GlobalError],
])('%s 의 다시 시도', (_screenName, ErrorScreen) => {
  it('조각과 무관한 오류면 경계만 되돌린다', async () => {
    const reset = vi.fn();
    render(<ErrorScreen error={new Error('boom')} reset={reset} />);

    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(reset).toHaveBeenCalledTimes(1);
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('조각을 못 받은 오류면 문서를 새로 받는다 — 경계만 되돌리면 조각을 다시 요청하지 않는다', async () => {
    const reset = vi.fn();
    render(<ErrorScreen error={chunkLoadError()} reset={reset} />);

    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it('아직 오프라인이면 새로고침하지 않고 오류 화면에 남는다 — 새로고침하면 브라우저 오류 페이지로 떨어진다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const reset = vi.fn();
    render(<ErrorScreen error={chunkLoadError()} reset={reset} />);

    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(reloadSpy).not.toHaveBeenCalled();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('누르지 않으면 저절로 새로고침하지 않는다', () => {
    const reset = vi.fn();
    render(<ErrorScreen error={chunkLoadError()} reset={reset} />);

    expect(reloadSpy).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
  });
});
