import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { KakaoUnlinkNotice } from '@/app/_components/KakaoUnlinkNotice';

let memberRole: 'STUDENT' | 'ADMIN' = 'STUDENT';
let kakaoLinkData: { linked: boolean; linkedAt: string | null } | undefined;
vi.mock('@duing/hooks', () => ({
  useKakaoLinkQuery: () => ({ data: kakaoLinkData }),
  useMeQuery: () => ({ data: { role: memberRole } }),
}));

const RESET_NOTICE =
  '카카오 로그인을 연결해 두셨다면 연결이 해제됩니다. 로그인할 때 카카오 버튼을 누르면 다시 연결할 수 있습니다.';
const CHANGE_NOTICE =
  '비밀번호를 바꾸면 카카오 연결이 해제됩니다. 다시 로그인할 때 카카오 버튼을 누르면 다시 연결할 수 있습니다.';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
  kakaoLinkData = undefined;
  memberRole = 'STUDENT';
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('카카오 연결 해제 안내', () => {
  it('연결 여부를 모르는 화면에서는 모두에게 조건부 문구로 안내한다', () => {
    render(<KakaoUnlinkNotice audience="everyone" />);

    expect(screen.getByText(RESET_NOTICE)).toBeInTheDocument();
  });

  it('연결된 회원에게만 보이는 자리에서는 연결돼 있을 때만 안내한다', () => {
    kakaoLinkData = { linked: true, linkedAt: '2026-12-18T01:00:00Z' };

    render(<KakaoUnlinkNotice audience="linked-only" />);

    expect(screen.getByText(CHANGE_NOTICE)).toBeInTheDocument();
  });

  it('관리자에게는 다시 연결할 수 있다고 하지 않는다 — 서버가 관리자 계정의 연결을 막는다', () => {
    kakaoLinkData = { linked: true, linkedAt: '2026-12-18T01:00:00Z' };
    memberRole = 'ADMIN';

    const { container } = render(<KakaoUnlinkNotice audience="linked-only" />);

    expect(container).toHaveTextContent(/^비밀번호를 바꾸면 카카오 연결이 해제됩니다\.$/);
  });

  it('연결하지 않았거나 아직 모르면 안내하지 않는다', () => {
    kakaoLinkData = { linked: false, linkedAt: null };
    const { rerender } = render(<KakaoUnlinkNotice audience="linked-only" />);
    expect(screen.queryByText(CHANGE_NOTICE)).not.toBeInTheDocument();

    kakaoLinkData = undefined;
    rerender(<KakaoUnlinkNotice audience="linked-only" />);
    expect(screen.queryByText(CHANGE_NOTICE)).not.toBeInTheDocument();
  });

  it('카카오 로그인이 꺼져 있으면 어느 쪽도 안내하지 않는다', () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', '');
    kakaoLinkData = { linked: true, linkedAt: '2026-12-18T01:00:00Z' };

    const { container } = render(
      <>
        <KakaoUnlinkNotice audience="everyone" />
        <KakaoUnlinkNotice audience="linked-only" />
      </>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
