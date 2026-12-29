'use client';

/* a-apply-status-page.jsx → TypeScript 변환: DetailRow + ApplyDetailModal */

import type React from 'react';
import { useEffect, useState } from 'react';

import Link from 'next/link';

import type { MyApplicationDetail } from '@duing/types';
import { ApiError } from '@duing/api';
import { useMyInterviewQuery, useWithdrawApplicationMutation } from '@duing/hooks';

import { useToast } from '@/app/_components/toast/ToastProvider';
import { isRecruitmentClosed } from '@/app/_constants/application-status';
import { useBackDismiss } from '@/app/_lib/backDismiss';
import { toRoute } from '@/app/_lib/route';
import { useIsMobileExplore } from '@/app/clubs/_lib/useIsMobileExplore';
import { TextLinesSkeleton } from '@/components/loading/Skeleton';

import { ApplicationStepper } from '../[applicationId]/_components/ApplicationStepper';
import { ApplicantInterviewCard } from '../[applicationId]/_components/ApplicantInterviewCard';
import { InterviewScheduledHero } from '../[applicationId]/_components/InterviewScheduledHero';
import type { App } from '../_constants/data';

import { ClubLogo } from './ClubLogo';
import { ButtonSpinner } from '@/components/loading/Spinner';

/* ============================================================
   DetailRow
   ============================================================ */
type DetailRowProps = {
  label: string;
  value: React.ReactNode;
  multiline?: boolean;
};

export function DetailRow({ label, value, multiline = false }: DetailRowProps) {
  if (multiline) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 0',
        borderBottom: '1px solid var(--gray-line)',
        fontSize: 13.5,
      }}>
        <div className="[overflow-wrap:anywhere]" style={{ color: 'var(--charcoal-3)', fontWeight: 600, wordBreak: 'keep-all' }}>{label}</div>
        {/* 주관식 답변의 줄바꿈을 살리고, 공백 없는 긴 URL 이 sm 격자 트랙을 늘리지 않게 min-content 까지 줄여 접는다. */}
        <div className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{
          color: 'var(--ink-deep)',
          fontWeight: 500,
          lineHeight: 1.6,
          wordBreak: 'keep-all',
        }}>
          {value}
        </div>
      </div>
    );
  }

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '82px 1fr',
      gap: 10,
      padding: '8px 0',
      borderBottom: '1px solid var(--gray-line)',
      alignItems: 'center',
      fontSize: 13.5,
    }}>
      <div style={{ color: 'var(--charcoal-3)', fontWeight: 500, whiteSpace: 'nowrap' }}>{label}</div>
      <div style={{
        color: 'var(--ink-deep)',
        fontWeight: 500,
        lineHeight: 1.4,
        wordBreak: 'keep-all',
      }}>
        {value}
      </div>
    </div>
  );
}

/* ============================================================
   ApplyDetailModal
   ============================================================ */
type ApplyDetailModalProps = {
  app: App | null;
  detail?: MyApplicationDetail | null;
  onClose: () => void;
};

export function ApplyDetailModal({ app, detail, onClose }: ApplyDetailModalProps) {
  // 면접 진행 phase 조회 — detail 이 확정된 후에만 fetch (enabled 조건).
  // phase 는 stepper 활성 단계·문구와 ApplicantInterviewCard 에 주입된다.
  // 면접을 쓰지 않는 모집은 서버가 400(InterviewNotUsed)으로 거절하고 stepper 도 phase 를 보지 않아 부르지 않는다.
  const applicationId = detail?.id;
  const { data: interviewView } = useMyInterviewQuery(
    applicationId ?? 0,
    { enabled: applicationId !== undefined && detail?.useInterview === true },
  );

  const isMobile = useIsMobileExplore();
  const { addToast } = useToast();
  const withdrawMutation = useWithdrawApplicationMutation();
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);

  // 다른 지원을 열면 철회 확인 상태를 초기화한다.
  useEffect(() => {
    setConfirmingWithdraw(false);
  }, [app?.id]);

  useBackDismiss(app !== null, onClose);

  if (!app) return null;

  const phase = interviewView?.phase ?? null;
  // 마감된 모집·면접을 끈 모집의 일정은 다가올 일정처럼 보이면 안 된다 — 아래 면접 카드·목록과 같은 규칙.
  const showsInterview = detail != null && detail.useInterview && !isRecruitmentClosed(detail.recruitmentStatus);
  const scheduledInterview = showsInterview && phase === 'SCHEDULED' ? interviewView?.scheduledInterview : null;
  // 심사 중(SUBMITTED·ON_HOLD)에서 본인이 철회할 수 있다 — BE 가드와 동형.
  // 보류는 지원자에게 SUBMITTED 와 동일하게 동작해야 하므로 버튼 노출도 같다 (스펙 §1-1).
  // 마감된 모집은 BE 가 철회를 409 로 막는데, 여기서는 별도 분기 없이 걸러진다 —
  // 마감 + 미결은 toAppStatus 가 'closed-unresolved' 로 파생하므로 'applied' 가 될 수 없다.
  const canWithdraw = app.status === 'applied';
  const withdrawApplicationId = Number(app.id);

  const handleWithdraw = () => {
    withdrawMutation.mutate(withdrawApplicationId, {
      onSuccess: () => {
        addToast('지원을 철회했어요.');
        onClose();
      },
      onError: (error) => {
        addToast(
          error instanceof ApiError
            ? error.message
            : '철회에 실패했어요. 잠시 후 다시 시도해 주세요.',
          { variant: 'error' },
        );
      },
    });
  };

  return (
    <>
      {/* 백드롭은 두지 않고 카드만 떠 있도록 — 시안 느낌 살리기 */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(20, 48, 37, 0.18)',
          backdropFilter: 'blur(2px)',
          // 50 — 상단바(z-50)·하단 탭바(z-40)까지 덮는다. 상단바와 동률이지만 문서 순서상 나중이라 이긴다.
          zIndex: 50,
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-detail-title"
        style={{
          position: 'fixed',
          ...(isMobile
            ? { inset: 0, background: 'var(--paper)' }
            : {
                top: '50%', left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 693,
                maxWidth: 'calc(100vw - 48px)',
                maxHeight: 'calc(100vh - 48px)',
                background: 'var(--paper)',
                borderRadius: 18,
                boxShadow: 'var(--shadow-3)',
                border: '1px solid var(--gray-line)',
              }),
          // 백드롭과 같은 50 — 바로 뒤 형제라 문서 순서로 위. 안에서 띄우는 면접 응답 모달은 body 포털이라 이보다 위다.
          zIndex: 50,
          overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: isMobile ? 'calc(16px + env(safe-area-inset-top)) 20px 12px' : '16px 20px 12px',
        }}>
          <h2 id="apply-detail-title" style={{
            fontSize: 15, fontWeight: 700,
            color: 'var(--ink-deep)',
            fontFamily: 'var(--font-body)',
            margin: 0,
            whiteSpace: 'nowrap',
          }}>
            지원 상세 정보
          </h2>
          <button onClick={onClose} aria-label="닫기" className="tap-44" style={{
            width: 28, height: 28, borderRadius: 999,
            border: 'none', background: 'transparent',
            cursor: 'pointer', color: 'var(--charcoal-2)',
            display: 'grid', placeItems: 'center',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div style={{ padding: '0 20px 60px', overflowY: 'auto', ...(isMobile && { flex: 1, overscrollBehavior: 'contain' }) }}>
          {isMobile && detail && scheduledInterview && (
            <InterviewScheduledHero
              applicationId={detail.id}
              clubId={detail.clubId}
              clubName={detail.clubName}
              interview={scheduledInterview}
            />
          )}
          {/* 전체 funnel stepper — phase 기반으로 재배선.
              detail 도착 후에만 마운트. phase=null 이면 status fallback 사용. */}
          {detail && (
            <div style={{ marginBottom: 16 }}>
              <ApplicationStepper detail={detail} phase={phase} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-[1fr_1.65fr]">
            {/* Left — club brief + timeline */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <ClubLogo logo={app.logo} size={52} />
                <div>
                  <div style={{
                    display: 'inline-block',
                    fontSize: 11, fontWeight: 700,
                    color: 'var(--sage-deep)',
                    background: 'var(--sage-tint)',
                    padding: '2px 7px', borderRadius: 999,
                    marginBottom: 4,
                    whiteSpace: 'nowrap',
                  }}>{app.cat}</div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--ink-deep)', lineHeight: 1.2 }}>
                    {app.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--charcoal-3)', marginTop: 2 }}>{app.tag}</div>
                </div>
              </div>

              {/* 상세가 아직 안 왔으면 링크를 걸지 않는다 — 갈 곳 없는 링크보다 없는 편이 낫다. */}
              {detail && (
                <Link href={toRoute(`/clubs/${detail.clubId}`)} className="tap-44" style={{
                  fontSize: 11, color: 'var(--charcoal-2)',
                  textDecoration: 'underline', textUnderlineOffset: 3,
                  display: 'inline-block', marginBottom: 16,
                  whiteSpace: 'nowrap',
                }}>
                  동아리 소개 바로가기
                </Link>
              )}
              {/* mock data 기반 StepTimeline 은 상단 ApplicationStepper 와 중복 노출되어 제거.
                  funnel 진행 표시는 detail 기반 ApplicationStepper 가 authoritative 다. */}
            </div>

            {/* Right — detail table (모바일은 위쪽 그리드 gap 으로 구분, sm 이상은 좌측 구분선) */}
            <div className="sm:border-l sm:border-line sm:pl-[22px]">
              <DetailRow label="지원일" value={app.appliedAt} />
              {detail ? (
                detail.questions.length > 0 ? (
                  detail.questions.map((question, i) => (
                    <DetailRow key={i} label={`Q${i + 1}. ${question}`} value={detail.answers[i] ?? '-'} multiline />
                  ))
                ) : (
                  <DetailRow label="지원 내용" value="별도 지원서 없음" />
                )
              ) : (
                <TextLinesSkeleton lines={3} label="지원 내용 불러오는 중" className="py-5" />
              )}

              {/* 면접 카드 — applicantPhase 소비 (InterviewScheduleCard 대체).
                  recruitmentId 가 확정된 detail 도착 후에만 마운트.
                  마감된 모집은 라운드 진행 자체가 불가능하므로(생성이 409) 회차 준비 안내·시간 선택 CTA 를
                  통째로 접는다 — 도달할 수 없는 미래를 약속하지 않는다.
                  면접을 쓰지 않는 모집은 카드의 조회 자체가 400 이라 올리지 않는다. */}
              {detail && showsInterview && (
                <ApplicantInterviewCard applicationId={detail.id} clubName={detail.clubName} />
              )}
            </div>
          </div>
        </div>

        {/* 푸터 — 심사 중 지원은 본인이 철회할 수 있다. */}
        {canWithdraw && (
          <div style={{
            borderTop: '1px solid var(--gray-line)',
            padding: isMobile ? '12px 20px calc(12px + env(safe-area-inset-bottom))' : '12px 20px',
            display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10,
            flexWrap: 'wrap',
          }}>
            {confirmingWithdraw ? (
              <>
                <span style={{
                  fontSize: 12, color: 'var(--charcoal-2)', marginRight: 'auto',
                  wordBreak: 'keep-all', lineHeight: 1.4,
                }}>
                  {/* 재지원은 모집이 아직 지원 가능할 때만 된다 — 마감일이 지난 모집도 있으므로 단정하지 않는다. */}
                  철회하면 되돌릴 수 없어요. 모집이 진행 중이면 다시 지원할 수 있어요.
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmingWithdraw(false)}
                  disabled={withdrawMutation.isPending}
                  className="tap-44"
                  style={{
                    fontSize: 13, fontWeight: 600, padding: '8px 14px', borderRadius: 10,
                    border: '1px solid var(--gray-line)', background: 'var(--paper)',
                    color: 'var(--charcoal-2)', cursor: 'pointer',
                  }}
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleWithdraw}
                  disabled={withdrawMutation.isPending}
                  className="tap-44"
                  style={{
                    fontSize: 13, fontWeight: 700, padding: '8px 16px', borderRadius: 10,
                    border: 'none', background: 'var(--danger)', color: 'var(--paper)',
                    cursor: withdrawMutation.isPending ? 'not-allowed' : 'pointer',
                    opacity: withdrawMutation.isPending ? 0.6 : 1,
                  }}
                >
                  {withdrawMutation.isPending && <ButtonSpinner className="mr-1.5 inline-block align-[-2px]" />}철회하기
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingWithdraw(true)}
                className="tap-44"
                style={{
                  fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 10,
                  border: '1px solid var(--coral)', background: 'transparent',
                  color: 'var(--coral)', cursor: 'pointer',
                }}
              >
                지원 철회
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
