import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { KakaoLogoutNotice } from '@/app/_components/KakaoLogoutNotice';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { deferKakaoLogoutNotice, recordKakaoUse } from '@/app/_lib/kakaoLogoutNotice';

const NOTICE =
  '공용 PC라면 카카오 계정에서도 로그아웃해 주세요. 남아 있으면 다음 사람이 내 계정으로 들어올 수 있어요.';

// 로그아웃한 뒤 새로 열린 문서.
function openNextDocument() {
  return render(
    <StrictMode>
      <ToastProvider>
        <KakaoLogoutNotice />
      </ToastProvider>
    </StrictMode>,
  );
}

beforeEach(() => vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key'));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('카카오 로그아웃 안내', () => {
  it('카카오를 쓴 회원이 로그아웃하면 다음 문서에서 한 번만, 닫을 때까지 알린다', () => {
    vi.useFakeTimers();
    recordKakaoUse(true);
    deferKakaoLogoutNotice();

    const { unmount } = openNextDocument();

    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText(NOTICE)).toBeInTheDocument();

    unmount();
    openNextDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('안내에서 카카오계정 화면을 새 탭으로 연다', async () => {
    const openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    recordKakaoUse(true);
    deferKakaoLogoutNotice();
    openNextDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: '카카오계정 열기' }));

    expect(openSpy).toHaveBeenCalledWith('https://accounts.kakao.com/', '_blank', 'noopener');
  });

  it('학번으로만 쓴 회원에게는 알리지 않는다', () => {
    recordKakaoUse(true);
    recordKakaoUse(false);
    deferKakaoLogoutNotice();

    openNextDocument();

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('로그아웃하지 않은 다른 탭이 새로고침해도 안내를 가져가지 않는다', () => {
    recordKakaoUse(true);
    deferKakaoLogoutNotice();
    // 넘긴 표시는 탭마다 따로인 저장소에만 있고, 함께 쓰는 저장소에는 아무것도 남지 않는다.
    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(1);
  });

  it('카카오 로그인을 끈 빌드에서는 남은 표시가 있어도 알리지 않는다', () => {
    recordKakaoUse(true);
    deferKakaoLogoutNotice();
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');

    openNextDocument();

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('저장소를 쓸 수 없어도 로그인·로그아웃을 막지 않는다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(() => {
      recordKakaoUse(true);
      deferKakaoLogoutNotice();
    }).not.toThrow();
    openNextDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});
