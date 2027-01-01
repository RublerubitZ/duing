'use client';

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';

import { formatDateKst, useKakaoLinkQuery, useUnlinkKakaoMutation } from '@duing/hooks';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import {
  KAKAO_FAILED_MESSAGE,
  clearKakaoLinkTicket,
  kakaoErrorMessage,
  readKakaoLinkTicket,
  startKakaoAuthorization,
  type StoredKakaoLinkTicket,
} from '@/app/_lib/kakaoLogin';
import { recordKakaoUse } from '@/app/_lib/kakaoLogoutNotice';

import { KakaoLinkPasswordDialog } from './KakaoLinkPasswordDialog';

const UNLINK_FAILED_MESSAGE = '카카오 연결을 해제하지 못했습니다. 다시 시도해 주세요.';
const ADMIN_BLOCKED_MESSAGE = '관리자 계정은 사용할 수 없습니다';

type Props = {
  /** 설정 화면의 행 컴포넌트 — 다른 행과 같은 모양으로 그리기 위해 받아 쓴다. */
  Row: ComponentType<{ label: string; value: ReactNode; action?: ReactNode }>;
  /** 총동연 관리자 계정은 서버가 카카오 로그인·연결을 막는다 — 이미 연결한 계정의 해제만 남긴다. 회원 정보를 받기 전이면 undefined. */
  isAdmin: boolean | undefined;
  /** 회원 정보 조회가 실패했는가 — 관리자인지 몰라 연결하기를 낼 수 없으니 그 사정을 알린다. */
  isMemberError: boolean;
};

/**
 * 설정의 "카카오 로그인" 행. 연결 전에는 연결하기(카카오를 다녀온 뒤 비밀번호 확인), 연결 뒤에는 연결일과 해제.
 * 해제는 접근 수단을 줄이는 쪽이라 비밀번호를 묻지 않고 확인만 받는다.
 */
export function KakaoLinkSetting({ Row, isAdmin, isMemberError }: Props) {
  const kakaoLinkQuery = useKakaoLinkQuery();
  const unlinkMutation = useUnlinkKakaoMutation();
  const { addToast } = useToast();
  const [pendingLink, setPendingLink] = useState<StoredKakaoLinkTicket | null>(null);
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  // 해제에 성공하면 확인 창을 연 "연결 해제" 버튼이 곧 사라진다 — 포커스를 버튼 자리(행의 동작 칸)로 돌려 잃지 않게 한다.
  const actionSlotRef = useRef<HTMLSpanElement>(null);
  const unlinkedRef = useRef(false);

  // 카카오를 다녀온 방문(?kakao=link)이면 보관해 둔 증표로 비밀번호 확인 창을 연다. 표시는 한 번 쓰고 주소에서 지운다 —
  // 새로고침할 때마다 창이 다시 열리지 않게. 증표가 없거나 지났으면 표시를 무시한다.
  useEffect(() => {
    const settingsParams = new URLSearchParams(window.location.search);
    if (settingsParams.get('kakao') !== 'link') return;
    // null 을 넘겨야 Next 라우터의 현재 주소도 함께 바뀐다(takeKakaoCallbackParams 와 같은 이유).
    window.history.replaceState(null, '', window.location.pathname);
    setPendingLink(readKakaoLinkTicket());
  }, []);

  const handleStartLink = () => {
    const started = startKakaoAuthorization({ intent: 'link', next: null, rememberMe: false });
    if (!started) addToast(KAKAO_FAILED_MESSAGE, { variant: 'error' });
  };

  const handleUnlink = () => {
    setUnlinkError(null);
    unlinkMutation.mutate(undefined, {
      onSuccess: () => {
        unlinkedRef.current = true;
        recordKakaoUse(false);
        setUnlinkConfirmOpen(false);
        addToast('카카오 연결을 해제했어요.');
      },
      // 확인 창 안에 사유를 보인다 — 본문에 그리면 창에 가려진다. 해제에는 전용 오류 코드가 없어,
      // 로그인 실패 폴백 문구만 해제 문구로 바꾼다(타임아웃·오프라인 등 사유가 있는 문구는 그대로).
      onError: (unlinkFailure) => {
        const failureMessage = kakaoErrorMessage(unlinkFailure);
        setUnlinkError(failureMessage === KAKAO_FAILED_MESSAGE ? UNLINK_FAILED_MESSAGE : failureMessage);
      },
    });
  };

  const linkStatus = kakaoLinkQuery.data;
  let value: ReactNode = '—';
  let action: ReactNode;
  if (kakaoLinkQuery.isError) {
    value = '확인하지 못했습니다';
  } else if (linkStatus?.linked) {
    value = linkStatus.linkedAt ? `연결됨 · ${formatDateKst(linkStatus.linkedAt)}` : '연결됨';
    if (isAdmin) value = `연결됨 · ${ADMIN_BLOCKED_MESSAGE}`;
    action = (
      <button type="button" onClick={() => setUnlinkConfirmOpen(true)} className="btn btn-ghost btn-sm tap-44">
        연결 해제
      </button>
    );
  } else if (linkStatus && isAdmin) {
    value = ADMIN_BLOCKED_MESSAGE;
  } else if (linkStatus && isAdmin === false) {
    value = '연결 안 됨';
    action = (
      <button type="button" onClick={handleStartLink} className="btn btn-secondary btn-sm tap-44">
        연결하기
      </button>
    );
  } else if (linkStatus && isMemberError) {
    value = '확인하지 못했습니다';
  }

  return (
    <>
      <Row
        label="카카오 로그인"
        value={value}
        action={
          // 관리자는 해제하면 버튼이 없어진다 — 포커스를 돌려받을 칸은 남긴다.
          action || (linkStatus && isAdmin) ? (
            <span ref={actionSlotRef} tabIndex={-1} className="outline-none">
              {action}
            </span>
          ) : undefined
        }
      />
      <KakaoLinkPasswordDialog
        pendingLink={pendingLink}
        onLinked={() => {
          setPendingLink(null);
          addToast('카카오 로그인을 연결했어요.');
        }}
        onCancel={() => {
          clearKakaoLinkTicket();
          setPendingLink(null);
        }}
        // 카카오에서 돌아와 저절로 열린 창이라 되돌아갈 여는 버튼이 없다 — 행의 동작 칸으로 보낸다(칸이 없으면 기본 동작).
        onCloseAutoFocus={(closeEvent) => {
          if (actionSlotRef.current === null) return;
          closeEvent.preventDefault();
          actionSlotRef.current.focus();
        }}
      />
      <ConfirmDialog
        open={unlinkConfirmOpen}
        title="카카오 연결 해제"
        description="해제하면 카카오로 로그인할 수 없습니다. 학번과 비밀번호 로그인은 그대로입니다."
        confirmLabel="해제"
        isPending={unlinkMutation.isPending}
        busyLabel="카카오 연결 해제 중"
        errorMessage={unlinkError}
        onCloseAutoFocus={(closeEvent) => {
          if (!unlinkedRef.current) return;
          unlinkedRef.current = false;
          closeEvent.preventDefault();
          actionSlotRef.current?.focus();
        }}
        onConfirm={handleUnlink}
        onCancel={() => {
          setUnlinkConfirmOpen(false);
          setUnlinkError(null);
        }}
      />
    </>
  );
}
