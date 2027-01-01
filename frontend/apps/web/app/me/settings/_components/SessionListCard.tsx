'use client';

import { useState } from 'react';

import { ApiError } from '@duing/api';
import {
  formatDateTimeKst,
  useLogoutAllMutation,
  useMySessionsQuery,
  useRevokeSessionMutation,
} from '@duing/hooks';
import type { MySession, SessionPlatform } from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { LOGOUT_BLOCKED_MESSAGE, sessionChangeMessageOf } from '@/app/_lib/authBoot';
import { skipNextOverlayReclaim } from '@/app/_lib/backDismiss';
import { deferKakaoLogoutNotice } from '@/app/_lib/kakaoLogoutNotice';
import { clearOperatorLocalState } from '@/app/_lib/operatorLocalState';
import { hasRecruitmentDraft } from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';

/**
 * 세션 폐기 실패를 사용자 문구로 옮긴다.
 *
 * 세션 폐기는 실패 사유마다 사용자가 할 일이 다르다 — 이미 만료된 세션이면 목록을 새로고침하면 되고,
 * 권한 문제면 재시도해도 계속 실패한다. 그래서 서버가 준 사유를 그대로 보여주고, 서버 응답 자체가
 * 아닌 실패(네트워크 끊김 등)에만 기본 안내로 떨어진다. 레포 다수 화면이 쓰는 형태와 같다.
 */
function sessionErrorMessage(error: unknown, fallback: string): string {
  // 다른 탭 때문에 막힌 요청은 서버에 닿지 않았다 — 막힌 문서에 고정된 첫 문구('로그아웃되었어요' 포함) 대신 못 했다고 알린다.
  if (sessionChangeMessageOf(error) !== null) return LOGOUT_BLOCKED_MESSAGE;
  return error instanceof ApiError ? error.message : `${fallback} 잠시 후 다시 시도해 주세요.`;
}

// 막힌 폐기는 닫을 때까지 남긴다(로그아웃 네 곳과 같다 — 공용 기기에서 '못 했다' 가 5초 뒤 사라지지 않게).
function sessionErrorToastOptions(error: unknown) {
  return sessionChangeMessageOf(error) !== null
    ? { variant: 'error' as const, durationMs: 0 }
    : { variant: 'error' as const };
}

const PLATFORM_LABEL: Record<SessionPlatform, string> = {
  WEB: '웹',
  IOS: 'iOS',
  ANDROID: 'Android',
  UNKNOWN: '기타',
};

function SessionRow({
  session,
  onRevoke,
  revoking,
}: {
  session: MySession;
  onRevoke: (sessionId: number) => void;
  revoking: boolean;
}) {
  const platformLabel = PLATFORM_LABEL[session.platform];
  const lastUsed = formatDateTimeKst(session.lastUsedAt);

  return (
    <div className="flex items-center gap-4 py-4 border-b border-line">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14.5px] font-semibold text-ink-deep truncate">
            {session.deviceLabel ?? platformLabel}
          </span>
          {session.current && (
            <span className="pill text-[11px] px-2.5 py-0.5">현재 기기</span>
          )}
        </div>
        <div className="text-[12.5px] text-charcoal-3 mt-0.5">
          {session.deviceLabel ? `${platformLabel} · ` : ''}마지막 사용 {lastUsed}
        </div>
      </div>
      {!session.current && (
        <button
          type="button"
          onClick={() => onRevoke(session.sessionId)}
          disabled={revoking}
          className="btn btn-ghost btn-sm tap-44 shrink-0"
        >
          로그아웃
        </button>
      )}
    </div>
  );
}

type SessionListCardProps = {
  /** 모든 기기 로그아웃이 함께 지울 임시저장이 있는지 볼 회원. 회원 정보를 받기 전이면 undefined. */
  userId: number | undefined;
};

export function SessionListCard({ userId }: SessionListCardProps) {
  const sessionsQuery = useMySessionsQuery();
  const revokeMutation = useRevokeSessionMutation();
  const logoutAllMutation = useLogoutAllMutation();
  const { addToast } = useToast();

  const sessions = sessionsQuery.data;
  // 로그아웃은 되돌릴 수 없다 — 어느 대상을 확인받는 중인지 한 상태로 들고 있는다.
  // 'all' = 현재 기기를 포함한 모든 기기, 객체 = 그 기기 하나, null = 확인 중 아님.
  const [confirmTarget, setConfirmTarget] = useState<
    'all' | { sessionId: number; label: string } | null
  >(null);

  const handleRevoke = (sessionId: number) => {
    revokeMutation.mutate(sessionId, {
      onSuccess: () => addToast('해당 기기에서 로그아웃했어요.'),
      onError: (revokeError) =>
        addToast(
          sessionErrorMessage(revokeError, '기기를 로그아웃하지 못했어요.'),
          sessionErrorToastOptions(revokeError),
        ),
    });
  };

  const handleLogoutAll = async () => {
    try {
      // mutate 의 콜백으로 받지 않는다 — 세션이 정리되면 /me 가드가 이 화면을 먼저 내려 콜백이 불리지 않는다.
      await logoutAllMutation.mutateAsync();
    } catch (logoutError) {
      addToast(
        sessionErrorMessage(logoutError, '로그아웃하지 못했어요.'),
        sessionErrorToastOptions(logoutError),
      );
      return;
    }
    clearOperatorLocalState();
    deferKakaoLogoutNotice();
    // 문서 하드 이동 — 라우터 캐시에 남은 인증 트리(/me·/manage, staleTimes.dynamic 180초)를 버리고
    // 메모리 상태를 통째로 비운다(공용 단말). router.replace 는 캐시를 남겨 로그아웃 직후 MY 탭이
    // 미들웨어 대신 옛 셸을 재생했다(#1225 의 반대 방향).
    // 하드 이동은 응답이 커밋될 때까지 문서가 살아 있다 — 그 사이 확인 모달·드로어가 닫히며 내보내는 회수
    // back() 이 진행 중인 이동을 취소할 수 있으므로(#855 실측 경합), 다음 닫힘 1회의 회수를 건너뛴다.
    skipNextOverlayReclaim();
    window.location.replace('/');
  };

  return (
    <section className="bg-paper rounded-lg forced-colors:border mb-4 overflow-hidden">
      <div className="px-7 py-5">
        <h3 className="text-[17px] font-body font-bold text-ink-deep">로그인된 기기</h3>
        <p className="text-[12.5px] text-charcoal-3 mt-1">
          이 계정으로 로그인된 세션 목록이에요. 낯선 기기가 있다면 로그아웃하세요.
        </p>
      </div>
      <div className="px-7 py-2">
        {sessionsQuery.isPending ? (
          <div className="py-2">
            <ListRowsSkeleton rows={2} rowClassName="h-[52px]" label="기기 목록 불러오는 중" />
          </div>
        ) : sessionsQuery.isError ? (
          <p className="py-6 text-center text-[13px] text-charcoal-3">
            기기 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
          </p>
        ) : !sessions || sessions.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-charcoal-3">표시할 기기가 없어요.</p>
        ) : (
          <>
            {sessions.map((session) => (
              <SessionRow
                key={session.sessionId}
                session={session}
                onRevoke={(sessionId) =>
                  setConfirmTarget({
                    sessionId,
                    label:
                      sessions.find((s) => s.sessionId === sessionId)?.deviceLabel ?? '이 기기',
                  })
                }
                revoking={revokeMutation.isPending && revokeMutation.variables === session.sessionId}
              />
            ))}
            <div className="py-4">
              <button
                type="button"
                onClick={() => setConfirmTarget('all')}
                disabled={logoutAllMutation.isPending}
                className="btn btn-sm tap-44 btn-danger-quiet"
              >
                모든 기기에서 로그아웃
              </button>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmTarget !== null}
        title={
          confirmTarget === 'all' ? '모든 기기에서 로그아웃할까요?' : '이 기기에서 로그아웃할까요?'
        }
        description={
          confirmTarget === 'all'
            ? `이 기기를 포함한 모든 기기에서 로그아웃돼요. 다시 로그인해야 해요.${hasRecruitmentDraft(userId) ? ' 임시저장한 모집 글도 지워져요.' : ''}`
            : confirmTarget
              ? `${confirmTarget.label}에서 로그아웃돼요.`
              : undefined
        }
        confirmLabel={confirmTarget === 'all' ? '모두 로그아웃' : '로그아웃'}
        isPending={logoutAllMutation.isPending || revokeMutation.isPending}
        busyLabel="로그아웃 중"
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget === 'all') {
            void handleLogoutAll();
          } else if (confirmTarget) {
            handleRevoke(confirmTarget.sessionId);
          }
          setConfirmTarget(null);
        }}
      />
    </section>
  );
}
