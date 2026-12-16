'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { clubRegistrationQueryKeys, useMyClubRegistrationQuery } from '@duing/hooks';
import { HomeNav } from '@/app/_components/HomeNav';
import { cn } from '@/app/_lib/cn';
import { RegistrationSkeleton } from '../_components/RegistrationSkeleton';
import { RegistrationSubmitted } from '../_components/RegistrationSubmitted';
import { RegistrationFormContainer } from '../_containers/RegistrationFormContainer';
import { RegistrationStatusContainer } from '../_containers/RegistrationStatusContainer';
import type { MyClubRegistrationDetail } from '@duing/types';

// 'auto' = 요약 조회로 신청서/현황을 가른다. 'form' = 현황에서 연 신청서(다시 신청·다른 동아리), 'submitted' = 완료 화면.
// 주소를 나누지 않고 화면 상태로 든다 — 제출 뒤 요약이 '심사 중'으로 바뀌어도 사용자가 '신청 현황 보기'를 누를 때까지 완료 화면이 남는다.
// openedOverRegistrationId = 신청서를 연 순간 요약의 신청 번호 — 그 뒤 다른 신청이 심사 중으로 보이면 서버가 이 신청서를 받은 것이다.
type PageView =
  | { kind: 'auto' }
  | { kind: 'form'; prefill: MyClubRegistrationDetail | null; openedOverRegistrationId: number | null }
  | { kind: 'submitted'; clubName: string };

// 시안의 단계 칩(장식용 정적 목록). 넷째는 시안의 '소개 채우고 공개' 대신 '소개 꾸미기' —
// 승인되면 바로 공개된다(D3, 현행 확정).
const REGISTRATION_STEPS = ['신청서 제출', '총동연 심사', '승인 · 회장 등록', '소개 꾸미기'] as const;

export function ClubRegistrationPage() {
  const [view, setView] = useState<PageView>({ kind: 'auto' });
  const summaryQuery = useMyClubRegistrationQuery();
  const queryClient = useQueryClient();
  const pageHeadingRef = useRef<HTMLHeadingElement>(null);
  const showsAutoForm = view.kind === 'auto' && summaryQuery.data === null;
  const showsAutoStatus = view.kind === 'auto' && summaryQuery.data !== null && summaryQuery.data !== undefined;
  // 신청서를 그리는 화면(처음 신청·다시 신청·다른 동아리)에서만 시안의 제목·부제·단계 칩을 둔다 — 현황·완료·불러오는 중에는 화면 이름만.
  const isFormView = view.kind === 'form' || showsAutoForm;
  // 직전에 그린 것이 신청서(처음 신청·현황에서 연 신청서)였는가 — 완료 화면을 거치지 않고 현황으로 바뀌는 순간을 알아챈다.
  const showedFormRef = useRef(isFormView);
  // 현황에서 연 신청서를 보낸 것이 실패로 보였는데 서버는 받았으면(재조회가 연 뒤에 생긴 신청을 심사 중으로 준다) 현황으로 옮긴다 — 다시 보내면 409 뿐이다.
  // 같은 신청이 심사 중으로 돌아온 것(반려 건 재심사)은 옮기지 않는다 — 적던 신청서를 두고, 보내면 서버가 409 로 알린다.
  const summary = summaryQuery.data;
  const formAcceptedByServer =
    view.kind === 'form' &&
    summary !== null &&
    summary !== undefined &&
    summary.status === 'PENDING_APPROVAL' &&
    summary.registrationId !== view.openedOverRegistrationId;

  useEffect(() => {
    if (formAcceptedByServer) setView({ kind: 'auto' });
  }, [formAcceptedByServer]);

  // 신청서가 완료 화면 없이 현황으로 바뀌면(보내기가 실패·시간 초과로 보였는데 서버는 받아 재조회가 현황을 준 경우 등)
  // 다른 전환처럼 맨 위로 올리고 제목에 포커스를 둔다 — 누르던 버튼·확인 창이 신청서와 함께 사라져 포커스가 body 로 빠지지 않게.
  // 신청서가 내려간 뒤(이 effect)에 옮긴다 — 확인 창이 열린 채 옮기면 포커스 가둠이 창 안으로 되돌린다.
  useEffect(() => {
    if (showedFormRef.current && showsAutoStatus) {
      window.scrollTo(0, 0);
      pageHeadingRef.current?.focus();
    }
    showedFormRef.current = isFormView;
  }, [isFormView, showsAutoStatus]);

  // 화면 상태가 바뀌면 맨 위로 올리고 페이지 제목에 포커스를 둔다 — 누른 버튼이 사라져 포커스가 body 로 빠지지 않게.
  // 제목은 화면 상태와 무관하게 늘 그려져 있어, 바뀐 내용이 그려지기 전에 옮겨도 된다.
  function moveToPageTop() {
    window.scrollTo(0, 0);
    pageHeadingRef.current?.focus();
  }

  // 취소가 성공한 뒤 요약 재조회가 실패했으면 캐시의 요약은 취소 전 값이다(옛 현황) — 그대로 그리면 틀린 화면이 된다.
  // 비우고 다시 받는다: 받는 동안 스켈레톤, 또 실패하면 '신청 현황을 불러오지 못했어요' + 다시 시도.
  // 취소 훅은 재조회가 끝난 뒤에 돌아오므로 이 시점의 상태는 확정값이다(제출은 기다리지 않아 showSubmitted 에서 바로 비운다).
  // 취소가 실패한 경로에서는 부르지 않는다 — 그때 캐시의 요약은 여전히 맞고, 현황 카드를 남겨야 한다.
  function dropSummaryIfRefetchFailed() {
    if (queryClient.getQueryState(clubRegistrationQueryKeys.mine)?.status === 'error') {
      void queryClient.resetQueries({ queryKey: clubRegistrationQueryKeys.mine });
    }
  }

  function showSubmitted(clubName: string) {
    // 제출이 성공한 순간 캐시의 요약은 성공 전 값이다(신청 없음·옛 현황) — 바로 비우고 다시 받는다.
    // 재조회가 실패한 뒤에만 비우면, 재조회가 도는 동안(재시도 대기 1초·탭 가림) '신청 현황 보기'를 누른 사용자에게
    // 낡은 요약이 그려지고 실패 뒤에도 남는다. 받는 동안 스켈레톤, 실패하면 '신청 현황을 불러오지 못했어요' + 다시 시도.
    // 제출이 실패한 경로에서는 불리지 않는다 — 그때 캐시의 요약은 여전히 맞고, 적던 신청서를 남겨야 한다.
    void queryClient.resetQueries({ queryKey: clubRegistrationQueryKeys.mine });
    // 완료 화면은 자기 제목에 포커스를 둔다(RegistrationSubmitted) — 여기서는 맨 위로만 올린다.
    window.scrollTo(0, 0);
    setView({ kind: 'submitted', clubName });
  }

  function changeView(nextView: PageView) {
    setView(nextView);
    moveToPageTop();
  }

  function openFormFromStatus(prefill: MyClubRegistrationDetail | null) {
    changeView({ kind: 'form', prefill, openedOverRegistrationId: summaryQuery.data?.registrationId ?? null });
  }

  function renderContent() {
    if (view.kind === 'submitted') {
      return <RegistrationSubmitted clubName={view.clubName} onViewStatus={() => changeView({ kind: 'auto' })} />;
    }
    if (view.kind === 'form') {
      // 처음 신청서와 같은 자리라 key 로 가른다 — 돌아간 뒤 요약이 비어 있어도 고치던 값·안내가 빈 신청서로 이어지지 않게.
      return (
        <RegistrationFormContainer
          key="from-status"
          prefill={view.prefill}
          onBack={() => changeView({ kind: 'auto' })}
          onSubmitted={showSubmitted}
        />
      );
    }
    // 받아 둔 요약이 없을 때만 오류·스켈레톤을 그린다 — 제출·취소 뒤 재조회가 실패하면 isError 가 되지만 data 는 남는다.
    // isError 를 먼저 보면 그 순간 적던 신청서(명단 포함)가 내려가 버린다.
    if (summaryQuery.data === undefined) {
      if (summaryQuery.isError) {
        return (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg bg-paper p-6 text-sm text-charcoal-2 forced-colors:border"
          >
            신청 현황을 불러오지 못했어요.
            <button type="button" onClick={() => summaryQuery.refetch()} className="btn btn-secondary btn-sm min-h-11">
              다시 시도
            </button>
          </div>
        );
      }
      return <RegistrationSkeleton label="신청 현황을 불러오는 중" />;
    }
    if (summaryQuery.data === null) return <RegistrationFormContainer onSubmitted={showSubmitted} />;
    return (
      <RegistrationStatusContainer
        summary={summaryQuery.data}
        onCancelled={() => {
          dropSummaryIfRefetchFailed();
          moveToPageTop();
        }}
        onReapply={(detail) => openFormFromStatus(detail)}
        onStartNew={() => openFormFromStatus(null)}
      />
    );
  }

  // 문의 작성 화면처럼 페이지가 상단바를 품는다. 아래 여백은 모바일 고정 진행 바(약 4.5rem)와 데스크톱 레일 최대 높이(ProgressRail, lg:pb-24)에 맞춘다.
  return (
    <div className="duing min-h-dvh bg-cream">
      <HomeNav slimOnMobile />
      <main className="mx-auto max-w-layout px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-6 max-lg:[@media(max-height:400px)]:pb-0 sm:px-6 md:px-10 lg:pb-24">
        <header className="mb-6">
          {/* 제목 요소는 하나다(화면 상태가 바뀌어도 포커스 대상이 유지된다) — 글만 화면에 맞춘다. */}
          <h1 ref={pageHeadingRef} tabIndex={-1} className="break-keep text-2xl font-bold text-ink-deep outline-none">
            {isFormView ? '우리 동아리를 두잉에 올려 보세요' : '동아리 등록 신청'}
          </h1>
          {isFormView && (
            <>
              <p className="mt-1 break-keep text-sm text-charcoal-3">
                총동연 심사를 거쳐 승인되면, 신청한 분이 회장이 되어 동아리를 직접 운영해요.
              </p>
              <ol aria-label="등록 절차" className="mt-4 flex flex-wrap gap-2">
                {REGISTRATION_STEPS.map((stepLabel, stepIndex) => (
                  <li
                    key={stepLabel}
                    aria-current={stepIndex === 0 ? 'step' : undefined}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-[13px] font-semibold',
                      stepIndex === 0 ? 'bg-ink text-paper' : 'bg-paper text-charcoal-2',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-5 place-items-center rounded-full text-[11px] tabular-nums',
                        stepIndex === 0 ? 'bg-paper text-ink' : 'bg-graysoft text-charcoal-2',
                      )}
                    >
                      {stepIndex + 1}
                    </span>
                    {stepLabel}
                  </li>
                ))}
              </ol>
            </>
          )}
        </header>
        {renderContent()}
      </main>
    </div>
  );
}
