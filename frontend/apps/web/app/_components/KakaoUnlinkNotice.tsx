'use client';

import { useKakaoLinkQuery, useMeQuery } from '@duing/hooks';

import { isKakaoLoginEnabled } from '@/app/_lib/kakaoLogin';

const NOTICE_CLASS_NAME = 'text-xs leading-relaxed text-charcoal-3';

type Props = {
  /**
   * everyone — 연결 여부를 알려 주면 안 되는 화면(로그인 전의 비밀번호 재설정). 모두에게 조건부 문구로 안내한다.
   * linked-only — 로그인한 회원의 화면. 카카오를 연결한 회원에게만 안내한다.
   */
  audience: 'everyone' | 'linked-only';
};

/** 비밀번호를 바꾸면 카카오 연결이 해제된다는 안내. 카카오 로그인이 꺼져 있으면 그리지 않는다. */
export function KakaoUnlinkNotice({ audience }: Props) {
  if (!isKakaoLoginEnabled()) return null;
  if (audience === 'linked-only') return <LinkedMemberNotice />;
  return (
    <p className={NOTICE_CLASS_NAME}>
      카카오 로그인을 연결해 두셨다면 연결이 해제됩니다. 로그인할 때 카카오 버튼을 누르면 다시 연결할 수 있습니다.
    </p>
  );
}

// 조회 훅을 이 컴포넌트 안에 둔다 — 꺼져 있으면 마운트되지 않아 요청이 나가지 않는다.
function LinkedMemberNotice() {
  const kakaoLinkQuery = useKakaoLinkQuery();
  const { data: me } = useMeQuery();
  if (kakaoLinkQuery.data?.linked !== true) return null;
  return (
    <p className={NOTICE_CLASS_NAME}>
      비밀번호를 바꾸면 카카오 연결이 해제됩니다.
      {/* 관리자 계정은 서버가 다시 연결하는 것을 막는다. */}
      {me && me.role !== 'ADMIN' && ' 다시 로그인할 때 카카오 버튼을 누르면 다시 연결할 수 있습니다.'}
    </p>
  );
}
