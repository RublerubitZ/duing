'use client';

import { useEffect, useState } from 'react';

import { ApiError } from '@duing/api';
import { useLinkKakaoMutation } from '@duing/hooks';

import { captureEvent } from '@/app/_lib/analytics';
import {
  clearKakaoLinkTicket,
  kakaoErrorMessage,
  kakaoLinkNotice,
  type StoredKakaoLinkTicket,
} from '@/app/_lib/kakaoLogin';
import { recordKakaoUse } from '@/app/_lib/kakaoLogoutNotice';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

type Props = {
  /** 카카오를 다녀와 받은 증표. null 이면 창이 닫혀 있다. */
  pendingLink: StoredKakaoLinkTicket | null;
  onLinked: () => void;
  onCancel: () => void;
  /** 닫힐 때 포커스를 어디로 보낼지 — 여는 버튼 없이(카카오에서 돌아와) 열리는 창이라 소비처가 정한다. */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * 카카오 연결의 마지막 단계 — 현재 비밀번호로 두잉 계정의 주인임을 확인한다.
 * 잠깐 빌린 로그인 화면에서 남이 자기 카카오를 붙이지 못하게 하는 장치라, 비밀번호 없이 연결하는 길은 두지 않는다.
 */
export function KakaoLinkPasswordDialog({ pendingLink, onLinked, onCancel, onCloseAutoFocus }: Props) {
  const linkMutation = useLinkKakaoMutation();
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  // 증표를 더 쓸 수 없게 된 뒤(만료, 이미 연결됨)에는 제출을 막는다 — 취소하고 '연결하기'부터 다시 한다.
  const [ticketSpent, setTicketSpent] = useState(false);
  const open = pendingLink !== null;

  // 열릴 때와 닫힐 때 모두 비운다 — 입력만 하고 닫은 비밀번호도 state 에 남기지 않는다.
  useEffect(() => {
    setCurrentPassword('');
    setError(null);
    setTicketSpent(false);
  }, [open]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pendingLink === null) return;
    // 공백만이면 서버 검증(400)에 걸려 증표가 버려진다 — 빈 값으로 본다. 보내는 값은 trim 하지 않는다.
    if (!currentPassword.trim()) {
      setError('현재 비밀번호를 입력해 주세요.');
      return;
    }
    setError(null);
    // 보낸 뒤에는 성공·실패 모두 평문 비밀번호를 화면 상태에 남기지 않는다(요청은 이 시점의 값을 쓴다).
    setCurrentPassword('');
    linkMutation.mutate(
      { linkTicket: pendingLink.linkTicket, currentPassword },
      {
        onSuccess: () => {
          clearKakaoLinkTicket();
          captureEvent('kakao_linked', { source: 'settings' });
          recordKakaoUse(true);
          onLinked();
        },
        onError: (linkError) => {
          // 타임아웃·오프라인·5xx(저장 뒤 프록시 오류 등)는 서버에서 연결됐을 수도 있다 — "연결하지 못했다"고 단정하지 않는다.
          // 연결 상태는 훅이 실패에도 다시 조회한다. 같은 쌍의 재연결은 서버에서 멱등이라 같은 증표로 다시 보내도 안전하다.
          const linkOutcomeUnknown =
            linkError instanceof ApiError &&
            (linkError.code === 'TIMEOUT' || linkError.code === 'NETWORK' || linkError.status >= 500);
          if (linkOutcomeUnknown) recordKakaoUse(true);
          // 그 밖에는 비밀번호가 틀린 것만 다시 넣어 볼 수 있다. 증표 만료·이미 연결됨은 같은 증표로 다시 보내도 같은 결과다.
          const canRetryWithSameTicket =
            linkOutcomeUnknown ||
            (linkError instanceof ApiError && linkError.code === 'INVALID_CURRENT_PASSWORD');
          if (!canRetryWithSameTicket) {
            clearKakaoLinkTicket();
            setTicketSpent(true);
          }
          setError(
            linkOutcomeUnknown
              ? '카카오 연결 결과를 확인하지 못했습니다. 다시 시도하거나, 창을 닫고 연결 상태를 확인해 주세요.'
              : kakaoErrorMessage(linkError),
          );
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        // 요청 중에는 뒤로가기로도 닫지 않는다 — 닫히면 증표를 지우는데 요청은 그대로 간다(ESC·바깥 클릭은 busy 가 막는다).
        if (!nextOpen && !linkMutation.isPending) onCancel();
      }}
    >
      <DialogContent busy={linkMutation.isPending} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogTitle>카카오 로그인 연결</DialogTitle>
        <DialogDescription className="text-[12.5px]">
          {kakaoLinkNotice(pendingLink?.kakaoNickname ?? null)}
        </DialogDescription>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-charcoal-2">현재 비밀번호</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(changeEvent) => setCurrentPassword(changeEvent.target.value)}
              autoComplete="current-password"
              className="w-full rounded-lg border border-field px-3 py-2 text-base text-ink-deep focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15 sm:text-sm"
            />
          </label>
          {error && <p role="alert" className="text-[12.5px] text-coral-deep">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={linkMutation.isPending}
              className="btn btn-ghost btn-sm tap-44"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={linkMutation.isPending || ticketSpent}
              className="btn btn-primary btn-sm tap-44"
            >
              {linkMutation.isPending && <ButtonSpinner />}연결하기
            </button>
          </div>
          <span role="status" className="sr-only">{linkMutation.isPending ? '카카오 연결 중' : null}</span>
        </form>
      </DialogContent>
    </Dialog>
  );
}
