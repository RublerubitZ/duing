'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';

import {
  useFavoriteListQuery,
  useLogout,
  useMeQuery,
  useMyApplicationsQuery,
  useMyClubsQuery,
  useProfileCheckQuery,
} from '@duing/hooks';
import { COLLEGE_DISPLAY_NAME, GRADE_DISPLAY_NAME, isCollege, type Grade } from '@duing/types';

import { logoutBlockedMessageOf } from '@/app/_lib/authBoot';
import { skipNextOverlayReclaim } from '@/app/_lib/backDismiss';
import { isKakaoLoginEnabled } from '@/app/_lib/kakaoLogin';
import { deferKakaoLogoutNotice } from '@/app/_lib/kakaoLogoutNotice';
import { clearOperatorLocalState } from '@/app/_lib/operatorLocalState';
import { hasRecruitmentDraft } from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';
import { toRoute } from '@/app/_lib/route';
import { useHydrated } from '@/app/_lib/useHydrated';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { HomeNav } from '@/app/_components/HomeNav';
import { ProfileEditDialog } from '@/app/_components/ProfileEditDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { ArrowLeft, ArrowRight } from '@/components/duing/Icon';
import { SparkleFull } from '@/components/duing/Sparkle';

import { MyPageHeader } from '../../_components/MyPageHeader';
import { partitionApplications } from '../../_lib/partitionApplications';
import { KakaoLinkSetting } from '../_components/KakaoLinkSetting';
import { SessionListCard } from '../_components/SessionListCard';
import { PasswordChangeDialog } from '../_components/PasswordChangeDialog';
import { PhoneChangeDialog } from '../_components/PhoneChangeDialog';
import { WithdrawAccountDialog } from '../_components/WithdrawAccountDialog';

/* ── Settings Row ── */
type SettingsRowProps = {
  label: string;
  value: React.ReactNode;
  action?: React.ReactNode;
};

function SettingsRow({ label, value, action }: SettingsRowProps) {
  return (
    <div className="flex items-center gap-4 py-4 border-b border-line">
      <div className="w-20 shrink-0 text-[13px] font-semibold text-charcoal-2 sm:w-[140px]">{label}</div>
      <div className="min-w-0 flex-1 text-[14.5px] text-ink-deep font-medium">{value}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ── Settings Card ── */
type SettingsCardProps = {
  title: string;
  hint?: string;
  children: React.ReactNode;
  danger?: boolean;
  id?: string;
};

function SettingsCard({ title, hint, children, danger = false, id }: SettingsCardProps) {
  return (
    <section id={id} className="bg-paper rounded-lg forced-colors:border mb-4 overflow-hidden scroll-mt-24">
      <div
        className={danger ? 'px-7 py-5 bg-coral/5' : 'px-7 py-5'}
      >
        <h3 className="text-[17px] font-body font-bold text-ink-deep">{title}</h3>
        {hint && <p className="text-[12.5px] text-charcoal-3 mt-1">{hint}</p>}
      </div>
      <div className="px-7 py-2">{children}</div>
    </section>
  );
}

/* ── Settings Page tabs ── */
const TAB_LABELS = ['프로필 정보', '계정 보안', '알림 설정', '계정'] as const;

// 탭 클릭 시 스크롤할 대상 카드 id. 스크롤 스파이(스크롤→탭 동기화)는 하지 않는다.
const TAB_TARGET_IDS: Record<(typeof TAB_LABELS)[number], string> = {
  '프로필 정보': 'settings-profile',
  '계정 보안': 'settings-security',
  '알림 설정': 'settings-notifications',
  '계정': 'settings-account',
};

function SettingsPageTabs() {
  const [activeTab, setActiveTab] = useState<(typeof TAB_LABELS)[number]>('프로필 정보');

  return (
    <nav className="pt-4">
      <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 flex gap-6 flex-wrap items-center">
        <Link
          href="/me"
          className="btn btn-ghost btn-sm tap-44 px-2.5 py-1.5 text-[13px] flex items-center gap-1"
        >
          <ArrowLeft size={14} aria-hidden />
          마이페이지로
        </Link>
        {TAB_LABELS.map((tab) => {
          const isActive = tab === activeTab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                document
                  .getElementById(TAB_TARGET_IDS[tab])
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={`tap-44 py-4 bg-transparent border-none text-[15px] font-semibold cursor-pointer transition-colors duration-150 ${
                isActive
                  ? 'text-ink border-b-[2.5px] border-ink'
                  : 'text-charcoal-3 border-b-[2.5px] border-transparent hover:text-charcoal'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/* ── Settings Page ── */
export function SettingsPage() {
  const meQuery = useMeQuery();
  const applicationsQuery = useMyApplicationsQuery();
  const myClubsQuery = useMyClubsQuery();
  const favoriteListQuery = useFavoriteListQuery(0, 20);
  const profileCheckQuery = useProfileCheckQuery();
  const logout = useLogout();
  const { addToast } = useToast();
  const hydrated = useHydrated();

  // 하이드레이션 프레임은 서버처럼 비운다 — 부팅 세션 복원(me 선요청)이 본문보다 먼저 끝나면 첫 렌더가 서버 HTML("—")과 어긋난다.
  const user = hydrated ? meQuery.data : undefined;
  // 머리글은 마이페이지와 같은 숫자여야 한다(#1499) — 지원 중은 진행 중 지원만, 가입은 가입한 동아리(운영 동아리 아님).
  const applyCount = useMemo(
    () => partitionApplications(applicationsQuery.data ?? []).inProgress.length,
    [applicationsQuery.data],
  );
  const joinedCount = myClubsQuery.data?.length ?? 0;
  // 찜 수는 받은 페이지 길이가 아니라 전체 수다 — 첫 페이지(20)만 받는다(#1580).
  const savedCount = favoriteListQuery.data?.totalElements ?? 0;
  // 받은 목록이 없으면(조회 중 또는 첫 조회 실패) 거짓 0 대신 "—"(#1500·#1579) — 하이드레이션 프레임도 서버처럼 모름으로 둔다.
  // 옛 목록을 든 채 재조회가 실패하면 마지막 숫자를 둔다(#1549 와 같은 기준).
  const headerCount = (count: number, isUnknown: boolean) => (!hydrated || isUnknown ? null : count);

  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  // 계정 카드의 안내("한 번 더 확인 후 진행")대로 늘 확인 모달을 거친다. 헤더·콘솔의 로그아웃은
  // 사라질 글이 있을 때만 묻는다(useLogoutConfirm).
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  // "수정"을 누르는 순간의 정보 확인 제안 학년 — 창이 열린 동안 바꾸지 않는다. 수정 창은 열린 동안 학년 prop 이 바뀌면 입력을
  // 모두 다시 채우므로, 늦게 도착한 조회가 입력 중이던 이름·전공을 지우지 않게 한다. 로딩·실패·꺼짐이면 현재 학년이다.
  const [suggestedGradeSeed, setSuggestedGradeSeed] = useState<Grade | null>(null);

  const openProfileEdit = () => {
    // 다시 받는 중·실패면 남은 캐시를 믿지 않는다(팝업과 같은 가드) — 방금 저장해 확인된 학기의 옛 제안으로 채우지 않게.
    const profileCheck =
      profileCheckQuery.isFetching || profileCheckQuery.isError ? undefined : profileCheckQuery.data;
    setSuggestedGradeSeed(profileCheck?.pending === true ? profileCheck.suggestedGrade : null);
    setProfileOpen(true);
  };

  const handleLogout = async () => {
    setLogoutPending(true);
    try {
      await logout();
      clearOperatorLocalState();
      deferKakaoLogoutNotice();
      // 문서 하드 이동 — 라우터 캐시에 남은 인증 트리(/me·/manage, staleTimes.dynamic 180초)를 버리고
      // 메모리 상태를 통째로 비운다(공용 단말). router.replace 는 캐시를 남겨 로그아웃 직후 MY 탭이
      // 미들웨어 대신 옛 셸을 재생했다(#1225 의 반대 방향).
      // 하드 이동은 응답이 커밋될 때까지 문서가 살아 있다 — 그 사이 확인 모달·드로어가 닫히며 내보내는 회수
      // back() 이 진행 중인 이동을 취소할 수 있으므로(#855 실측 경합), 다음 닫힘 1회의 회수를 건너뛴다.
      skipNextOverlayReclaim();
      window.location.replace('/');
    } catch (logoutError) {
      // 다른 탭의 로그인 상태 바뀜으로 막혔으면 네트워크가 아니라 누를 때의 상태(로그아웃됨·못 함)를 보인다(오프라인·타임아웃은 아래 문구 그대로).
      const blockedMessage = logoutBlockedMessageOf(logoutError);
      // 막혔으면 닫을 때까지 남긴다 — 공용 기기에서 로그아웃됐는지·못 했는지가 5초 뒤 사라지지 않게.
      if (blockedMessage !== null) {
        addToast(blockedMessage, { variant: 'error', durationMs: 0 });
      } else {
        addToast(
          '로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도하고 이 기기를 떠나지 마세요.',
          { variant: 'error' },
        );
      }
    } finally {
      setLogoutPending(false);
      // 실패 안내는 토스트라 모달을 닫아야 오버레이·aria-hidden 뒤에 갇히지 않는다.
      setLogoutConfirmOpen(false);
    }
  };

  return (
    <div className="duing bg-cream min-h-dvh">
      <HomeNav slimOnMobile />
      <MyPageHeader
        name={user?.name ?? '—'}
        studentId={user?.studentId ?? '—'}
        applyCount={headerCount(applyCount, applicationsQuery.data === undefined)}
        joinedCount={headerCount(joinedCount, myClubsQuery.data === undefined)}
        savedCount={headerCount(savedCount, favoriteListQuery.data === undefined)}
      />
      <SettingsPageTabs />

      <section className="px-4 sm:px-6 md:px-10 py-8 pb-20">
        <div className="max-w-[880px] mx-auto">

          <SettingsCard
            id="settings-profile"
            title="프로필 정보"
            hint="공개 프로필과 운영자 알림에 사용됩니다."
          >
            <SettingsRow
              label="이름"
              value={user?.name ?? '—'}
              action={
                <button
                  type="button"
                  onClick={openProfileEdit}
                  disabled={!user}
                  className="btn btn-ghost btn-sm tap-44"
                >
                  수정
                </button>
              }
            />
            <SettingsRow label="학번" value={user?.studentId ?? '—'} />
            <SettingsRow label="학년" value={user?.grade ? GRADE_DISPLAY_NAME[user.grade] : '—'} />
            <SettingsRow
              label="단과대학"
              value={user?.college && isCollege(user.college) ? COLLEGE_DISPLAY_NAME[user.college] : '—'}
            />
            <SettingsRow label="전공" value={user?.major || '—'} />
            <SettingsRow
              label="전화번호"
              value={user?.phone ?? '—'}
              action={
                <button
                  type="button"
                  onClick={() => setPhoneOpen(true)}
                  disabled={!user}
                  className="btn btn-ghost btn-sm tap-44"
                >
                  변경
                </button>
              }
            />
          </SettingsCard>

          <SettingsCard id="settings-security" title="계정 보안">
            <SettingsRow
              label="비밀번호"
              value={
                <span className="tabular-nums tracking-[0.2em]">••••••••</span>
              }
              action={
                <button
                  type="button"
                  onClick={() => setPasswordOpen(true)}
                  className="btn btn-secondary btn-sm tap-44"
                >
                  변경하기
                </button>
              }
            />
            {isKakaoLoginEnabled() && (
              <KakaoLinkSetting
                Row={SettingsRow}
                isAdmin={user && user.role === 'ADMIN'}
                isMemberError={hydrated && meQuery.isError}
              />
            )}
          </SettingsCard>

          <SessionListCard userId={user?.id} />

          <SettingsCard id="settings-notifications" title="알림 설정">
            <div className="py-6 text-center">
              <p className="text-sm font-semibold text-ink-deep">알림 설정은 준비 중이에요</p>
              <p className="mt-1 text-[12.5px] text-charcoal-3">
                지금은 앱 안에서 알림을 확인할 수 있어요. 채널별 알림 설정은 곧 제공할게요.
              </p>
            </div>
          </SettingsCard>

          <SettingsCard id="settings-account" title="계정" danger hint="세션 종료와 계정 삭제는 한 번 더 확인 후 진행됩니다.">
            <div className="py-5 flex gap-3">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="btn btn-secondary btn-big flex-1 rounded-[14px] justify-center"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                로그아웃
              </button>
              <button
                type="button"
                onClick={() => setWithdrawOpen(true)}
                className="btn btn-big rounded-[14px] btn-danger-quiet border border-danger/30"
              >
                회원 탈퇴
              </button>
            </div>
          </SettingsCard>

          {/* 1:1 문의 CTA */}
          <div
            className="relative overflow-hidden rounded-[24px] px-6 py-6 sm:px-8 sm:py-7 flex flex-wrap items-center gap-5 justify-between"
            style={{ background: 'linear-gradient(120deg, var(--ink) 0%, var(--ink-deep) 100%)' }}
          >
            <div className="relative z-[1] min-w-0">
              <div className="text-[19px] font-bold text-white mb-1">
                궁금한 점이나 불편한 점이 있나요?
              </div>
              <div className="text-[12.5px] text-white/70">
                총동연에 1:1 문의를 남기면 확인 후 답변을 드려요.
              </div>
            </div>
            <div className="relative z-[1] flex items-center gap-3">
              <SparkleFull
                size={44}
                color="var(--sage)"
                className="opacity-[0.35] pointer-events-none hidden sm:block"
              />
              <Link
                href={toRoute('/me/inquiries/new')}
                className="btn btn-primary px-[22px] whitespace-nowrap"
              >
                1:1 문의하기
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <ProfileEditDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        currentName={user?.name ?? ''}
        currentGrade={suggestedGradeSeed ?? user?.grade ?? 'FRESHMAN'}
        gradeFromSuggestion={suggestedGradeSeed !== null && suggestedGradeSeed !== user?.grade}
        currentCollege={user?.college}
        currentMajor={user?.major}
      />
      <PasswordChangeDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <PhoneChangeDialog open={phoneOpen} onClose={() => setPhoneOpen(false)} />
      <WithdrawAccountDialog open={withdrawOpen} onClose={() => setWithdrawOpen(false)} />
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="로그아웃할까요?"
        description={`이 기기에서 로그아웃돼요.${hasRecruitmentDraft(user?.id) ? ' 임시저장한 모집 글도 지워져요.' : ''}`}
        confirmLabel="로그아웃"
        isPending={logoutPending}
        busyLabel="로그아웃 중"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
