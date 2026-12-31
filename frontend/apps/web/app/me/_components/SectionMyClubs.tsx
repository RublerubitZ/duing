'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';

import type { ClubStatus, MyClubSummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { clubMemberRoleLabel } from '@/app/_lib/clubMemberRoleLabel';
import { ArrowRight } from '@/components/duing/Icon';
import { ClubLogo } from '@/app/_components/ClubLogo';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

import { LeaveClubDialog } from './LeaveClubDialog';
import { SectionHeader } from './SectionHeader';

/**
 * 알려진 비 ACTIVE 상태 안내 문구. 백엔드(#591)가 마이페이지 목록을 ACTIVE 로 필터하고
 * status 를 내려주므로 정상 흐름에선 노출되지 않지만, FE-BE 정책 일치(심층 방어)를 위해
 * 상태 기반으로 액션을 가드한다.
 */
const STATUS_NOTICE: Record<Exclude<ClubStatus, 'ACTIVE'>, string> = {
  PENDING_APPROVAL: '승인 대기 중인 동아리입니다.',
  REJECTED: '거절된 동아리입니다.',
  INACTIVE: '운영 종료된 동아리입니다.',
};

type Props = {
  myClubs: MyClubSummary[];
  /** 조회 중 — 빈 상태 대신 스켈레톤(정적 HTML·조회 전에 거짓 "없어요"를 그리지 않는다, #1500). */
  isPending?: boolean;
  /** 첫 조회가 실패해 받은 목록이 없을 때만 넘긴다(실패 뒤 다시 받는 중에도) — 있으면 빈 안내 대신 실패 안내와 다시 시도(#1579). */
  onRetry?: () => void;
  /** 실패 뒤 다시 받는 중 — 실패 안내를 그대로 두고 다시 시도 버튼만 잠근다(누른 버튼의 포커스가 남게, #1756). onRetry 와 함께 넘긴다. */
  isRetrying?: boolean;
};

/** 부원 카드·운영진 카드가 함께 쓰는 동아리 안 동선 — 공지·회비·일정. */
function MemberQuickLinks({ club }: { club: MyClubSummary }) {
  return (
    <>
      <Link
        href={`/clubs/${club.clubId}/member/notices`}
        className="btn btn-ghost btn-sm tap-44"
        aria-label={`${club.clubName} 공지`}
      >
        공지
      </Link>
      <Link href="/me/fees" className="btn btn-ghost btn-sm tap-44" aria-label={`${club.clubName} 회비`}>
        회비
      </Link>
      <Link
        href={`/clubs/${club.clubId}/member/events`}
        className="btn btn-ghost btn-sm tap-44"
        aria-label={`${club.clubName} 일정`}
      >
        일정
      </Link>
    </>
  );
}

export function SectionMyClubs({ myClubs, isPending = false, onRetry, isRetrying = false }: Props) {
  // 다시 시도가 성공하면 누른 버튼이 실패 안내와 함께 사라진다 — 포커스를 이 섹션 제목으로 옮긴다(#1776).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRetry = useRetrySuccessFocus(headingRef, !isPending && onRetry !== undefined, isRetrying);
  const [leaveTarget, setLeaveTarget] = useState<MyClubSummary | null>(null);

  return (
    <section
      data-section="joined"
      id="sec-joined"
      className="pt-6 pb-6 md:pt-8 scroll-mt-[60px]"
    >
      <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10">
        <SectionHeader
          headingRef={headingRef}
          title={isPending || onRetry ? '가입한 동아리' : `가입한 동아리 · ${myClubs.length}`}
          hint="활동 중인 동아리와 다음 모임 일정을 확인해요."
        />

        {isPending ? (
          <ListRowsSkeleton rows={2} rowClassName="h-[88px] rounded-lg" label="가입한 동아리 불러오는 중" />
        ) : onRetry ? (
          <ListLoadError
            message="가입한 동아리를 불러오지 못했어요."
            onRetry={() => {
              markRetry();
              onRetry();
            }}
            isRetrying={isRetrying}
          />
        ) : myClubs.length === 0 ? (
          <div className="bg-paper forced-colors:border rounded-lg px-8 py-12 text-center text-charcoal-3 text-sm">
            아직 가입한 동아리가 없어요.{' '}
            <Link href="/clubs" className="text-ink font-semibold hover:underline">
              동아리 탐색하러 가기
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {myClubs.map((club) => {
              const isManager = club.myRole === 'LEADER' || club.myRole === 'OFFICER';
              const roleLabel = clubMemberRoleLabel(club.myRole);
              // BE(#591)가 status 를 내려주기 전(배포 전환기)이나 미지의 상태값에서는
              // 기존 동작(액션 노출)으로 폴백한다 — 비 ACTIVE 차단의 1차 방어선은 백엔드 필터다.
              const statusNotice = club.status === 'ACTIVE' ? null : STATUS_NOTICE[club.status];

              return (
                <div
                  key={club.clubId}
                  className={cn(
                    // 한 줄 배치는 xl 부터(버튼 줄의 xl:w-auto 와 한 쌍) — lg 에서 켜면 두 열 목록의 카드에서 버튼 줄에 밀려 정보 열이 눌린다.
                    'bg-paper rounded-[18px] px-5 py-5 flex flex-wrap xl:flex-nowrap items-center gap-x-4 gap-y-3',
                    'transition-[transform,box-shadow] duration-150',
                    'hover:-translate-y-0.5 hover:shadow-2',
                    isManager ? 'border-[1.5px] border-ink' : 'border border-transparent',
                  )}
                >
                  <div
                    className={cn(
                      'w-14 h-14 rounded-[14px] grid place-items-center text-[26px] shrink-0 relative overflow-hidden',
                      isManager ? 'bg-ink-deep text-white' : 'bg-sage-mist text-ink-deep',
                    )}
                  >
                    <ClubLogo logoUrl={club.logoUrl} alt={club.clubName}>
                      <span aria-hidden className="font-bold">{(club.clubName || '?').trim().charAt(0)}</span>
                    </ClubLogo>
                  </div>

                  {/* 띄어쓰기 없는 긴 이름도 카드 안에서 줄바꿈 — 이름은 flex 줄의 항목이라 min-w-0 이 있어야 열 폭까지 줄어든다. */}
                  <div className="flex-1 min-w-0 break-words">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <span className="min-w-0 font-bold text-[16px] text-ink-deep">{club.clubName}</span>
                      <span
                        className={cn(
                          'pill text-[11px]',
                          isManager && 'bg-ink text-white border-ink',
                        )}
                      >
                        {roleLabel}
                      </span>
                    </div>
                    {club.activeRecruitmentCount > 0 && (
                      <div className="text-[12.5px] text-charcoal-2">
                        <span className="font-semibold">모집 중</span> · {club.activeRecruitmentCount}개 공고
                      </div>
                    )}
                  </div>

                  {statusNotice ? (
                    <span className="text-[12px] text-charcoal-3 shrink-0">{statusNotice}</span>
                  ) : isManager ? (
                    // 운영진에게도 부원 동선(공지·회비·일정)이 필요하다 — "관리" 앞에 같은 3개를 둔다.
                    <div className="flex w-full justify-end xl:w-auto items-center gap-1.5 shrink-0">
                      <MemberQuickLinks club={club} />
                      <Link
                        href={`/manage?clubId=${club.clubId}`}
                        className="btn btn-primary btn-sm tap-44"
                        title="동아리 운영자 콘솔로 이동"
                      >
                        관리
                        <ArrowRight size={14} />
                      </Link>
                    </div>
                  ) : (
                    <div className="flex w-full justify-end xl:w-auto items-center gap-1.5 shrink-0">
                      <MemberQuickLinks club={club} />
                      <button
                        type="button"
                        onClick={() => setLeaveTarget(club)}
                        className="btn btn-sm tap-44 btn-danger-quiet"
                        aria-label={`${club.clubName} 탈퇴`}
                      >
                        탈퇴
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {leaveTarget && (
          <LeaveClubDialog
            key={leaveTarget.clubId}
            club={{ clubId: leaveTarget.clubId, clubName: leaveTarget.clubName }}
            onClose={() => setLeaveTarget(null)}
          />
        )}
      </div>
    </section>
  );
}
