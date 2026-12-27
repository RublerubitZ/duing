'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { ApiError } from '@duing/api';
import type {
  DraftAnswer,
  RecruitmentDetail,
  RecruitmentQuestionItem,
  SubmitApplicationPayload,
} from '@duing/types';
import { kstDateTimeFormatter, parseKstInstant, useSubmitApplicationMutation } from '@duing/hooks';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useOptionalToast } from '@/app/_components/toast/ToastProvider';
import { cn } from '@/app/_lib/cn';
import { Spinner } from '@/components/loading/Spinner';
import { useAutosaveDraft } from '../_hooks/useAutosaveDraft';
import {
  ApplyAnswersStep,
  FOCUS_SCROLL_MARGIN_CLASS,
  PROGRAMMATIC_FOCUS_RING_CLASS,
  questionControlId,
  questionLegendId,
} from './ApplyAnswersStep';
import { ApplyClubCard } from './ApplyClubCard';
import { ApplyGuideCard } from './ApplyGuideCard';
import { ApplyProgressPanel } from './ApplyProgressPanel';
import { toRoute } from '../../../_lib/route';
import { captureEvent } from '../../../_lib/analytics';
import { runAfterOverlayTraversal } from '@/app/_lib/afterOverlayTraversal';
import { collectAnswerViolations, fieldErrorSummary } from '../_lib/applyAnswers';

type Props = {
  recruitment: RecruitmentDetail;
  recruitmentId: number;
  questionItems: RecruitmentQuestionItem[];
  initialAnswers: DraftAnswer[];
  /** 임시저장을 되살려 시드했는지 — 안내 배너 노출 조건(ApplyPage 가 판정). 마운트 때만 읽는다. */
  restoredDraft?: boolean;
  /** 임시저장 시각(오프셋 없는 KST 벽시계). 있으면 배너에 "· M월 D일 HH:mm 저장" 을 병기한다. 마운트 때만 읽는다. */
  draftUpdatedAt?: string | null;
};

// 임시저장 시각 표시 "M월 D일 HH:mm" — 로케일 패턴 대신 formatToParts 로 조립한다(sv-SE 등 로케일 패턴 함정).
// 인스턴스 생성 비용이 있어 모듈 레벨에 둔다.
const DRAFT_SAVED_AT_FORMATTER = kstDateTimeFormatter({
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// 자동 저장 시각 "HH:mm:ss" — 기기 시간대가 아니라 한국 시간으로 읽는다(TIMEZONE.md).
const AUTOSAVE_TIME_FORMATTER = kstDateTimeFormatter({
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

// 짧은 상태(마지막 저장·저장 중)는 줄지 않고 이름 오른쪽에 붙는다 — 줄어드는 쪽은 이름(말줄임)이다.
const SAVE_STATUS_CLASS = 'inline-flex shrink-0 items-center gap-1.5 text-right text-[12.5px] tabular-nums';
// 모바일에서 긴 상태를 상단 바 둘째 줄(가로 꽉 참·왼쪽 정렬)로 내린다.
const SAVE_STATUS_OWN_LINE_CLASS = 'max-lg:min-w-0 max-lg:shrink max-lg:basis-full max-lg:pb-2 max-lg:text-left';

// 마감 배너를 다시 들이기 전 사용자가 직접 스크롤·조작한 신호. 키는 스크롤 키에 한하지 않는다 — Tab 등으로 포커스를 옮긴 뒤에 배너로 끌어오지 않게.
const USER_SCROLL_INPUT_EVENTS = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;

// 상단 바가 흐름에 놓이는 화면(아래 header 의 max-lg:[@media(max-height:400px)]:static 과 같은 조건)인가. matchMedia 가 없는 환경은 아니라고 본다.
const isStaticHeaderViewport = () =>
  typeof window.matchMedia === 'function' &&
  !window.matchMedia('(min-width: 1024px)').matches &&
  window.matchMedia('(max-height: 400px)').matches;

function draftSavedAtLabelOf(updatedAt: string | null): string | null {
  if (updatedAt === null) return null;
  const parsed = parseKstInstant(updatedAt);
  if (Number.isNaN(parsed.getTime())) return null;
  const formattedParts = DRAFT_SAVED_AT_FORMATTER.formatToParts(parsed);
  const partValue = (partType: Intl.DateTimeFormatPartTypes): string =>
    formattedParts.find((part) => part.type === partType)?.value ?? '';
  return `${partValue('month')}월 ${partValue('day')}일 ${partValue('hour')}:${partValue('minute')}`;
}

export function ApplyForm({ recruitment, recruitmentId, questionItems, initialAnswers, restoredDraft = false, draftUpdatedAt = null }: Props) {
  const router = useGuardedRouter();
  const submit = useSubmitApplicationMutation(recruitmentId);
  const addToast = useOptionalToast();

  const [answers, setAnswers] = useState<DraftAnswer[]>(initialAnswers);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  // 제출 시점에 마감(409 RECRUITMENT_CLOSED)·시작 전(409 RECRUITMENT_NOT_STARTED)이면 자동저장 410 과 같은
  // 지원 불가 UI 로 수렴시킨다 — 문구만 사유별로 다르다. 시작 전은 폼을 연 뒤 운영진이 시작일을 미룬 경우다.
  const [blockedBySubmit, setBlockedBySubmit] = useState<'closed' | 'notStarted' | null>(null);
  // 복원 안내는 폼을 열 때의 저장본으로 한 번 정한다 — 자동저장·재조회가 캐시를 바꿔도 다시 계산하지 않는다(닫기는 세션 안에서만).
  const [restoredNoticeVisible, setRestoredNoticeVisible] = useState(restoredDraft);
  const [draftSavedAtLabel] = useState(() => draftSavedAtLabelOf(draftUpdatedAt));
  // 제출 확인 — 제출 후 수정 API 가 없어 되돌릴 수 없는 행동이라 검증 통과 후 한 번 묻는다.
  const [confirmOpen, setConfirmOpen] = useState(false);
  // 제출 검증 요약 낭독 — attempt 를 안쪽 글 요소의 key 로 써 같은 문장으로 연달아 실패해도 새 노드로 다시 읽히게 한다.
  const [validationAnnouncement, setValidationAnnouncement] = useState<{ attempt: number; violatedCount: number } | null>(
    null,
  );
  const formId = useId();
  const closedBannerRef = useRef<HTMLDivElement>(null);
  const guideHeadingRef = useRef<HTMLHeadingElement>(null);
  // 확인 창 닫힘 뒤 배너를 다시 들이려고 건 popstate 리스너·폴백 타이머·프레임·조작 감시를 걷는다 — 다시 걸기 직전·언마운트 때 부른다.
  const cancelBannerRevealRef = useRef<() => void>(() => {});

  // 제출 중·제출 뒤(늦은 PUT 이 제출하며 지운 서버 저장본을 되살린다)와 제출로 지원 불가가 확정되면 끈다 — enabled 가 effect deps 라 보류 중인 타이머도 취소된다.
  const autosaveStatus = useAutosaveDraft(answers, {
    recruitmentId,
    enabled: blockedBySubmit === null && !submit.isPending && !submit.isSuccess,
  });

  const isClosed = autosaveStatus.kind === 'closed' || blockedBySubmit !== null;
  const isNotStarted = blockedBySubmit === 'notStarted';
  // 렌더 밖(확인 창 닫힘 포커스·blur 콜백)에서 그 순간의 마감 여부를 읽는다.
  const isClosedRef = useRef(isClosed);
  isClosedRef.current = isClosed;

  // 저장 중에는 직전 문구(마지막 저장 시각·오류)를 그대로 두고 점 자리에 스피너만 띄운다.
  const settledAutosaveStatus =
    autosaveStatus.kind === 'saving' ? autosaveStatus.previous : autosaveStatus;
  // 자동저장 실패는 이 문구로만 알린다 — 저장 중에도 직전 문구라 오류 → 재시도 → 오류 동안 글이 그대로여서 다시 읽히거나 토스트가 다시 뜨지 않는다.
  // 마감은 배너(role="alert")가 알리므로 여기서는 비운다(두 번 읽힘 방지).
  const autosaveFailure =
    !isClosed && settledAutosaveStatus.kind === 'error' ? settledAutosaveStatus.message : '';
  // 상단 바가 흐름에 있으면 스크롤한 자리에서 실패 문구가 안 보여 토스트로 알린다. 토스트도 스스로 읽히므로(role="alert") 이때 낭독 영역은 비운다.
  // 실패로 바뀐 순간의 화면으로 정한다 — 렌더마다 재면 화면을 돌렸을 때 이미 알린 실패가 낭독 영역으로 또 읽힌다.
  const isFailureToasted = useMemo(
    () => addToast !== null && autosaveFailure !== '' && isStaticHeaderViewport(),
    [addToast, autosaveFailure],
  );
  useEffect(() => {
    if (isFailureToasted) addToast?.(autosaveFailure, { variant: 'error' });
  }, [isFailureToasted, autosaveFailure, addToast]);

  useEffect(() => () => cancelBannerRevealRef.current(), []);

  function handleAnswersChange(next: DraftAnswer[]) {
    // 답변이 바뀐 질문의 안내만 걷어낸다 — 아직 손대지 않은 다른 위반은 그대로 남긴다.
    const changedQuestionIds = next
      .filter((nextAnswer) => {
        const previous = answers.find((answer) => answer.questionId === nextAnswer.questionId);
        return (
          previous === undefined ||
          JSON.stringify(previous.values) !== JSON.stringify(nextAnswer.values)
        );
      })
      .map((nextAnswer) => nextAnswer.questionId);

    setAnswers(next);

    if (changedQuestionIds.length > 0) {
      setFieldErrors((current) => {
        const remaining = { ...current };
        changedQuestionIds.forEach((questionId) => {
          delete remaining[questionId];
        });
        return remaining;
      });
    }
  }

  const submitDisabled = submit.isPending || submit.isSuccess || isClosed;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const violations = collectAnswerViolations(questionItems, answers);
    setFieldErrors(violations);
    const violatedCount = Object.keys(violations).length;
    setValidationAnnouncement((current) =>
      violatedCount === 0 ? null : { attempt: (current?.attempt ?? 0) + 1, violatedCount },
    );
    const firstViolatedQuestion = questionItems.find(
      (question) => violations[question.id] !== undefined,
    );
    if (firstViolatedQuestion !== undefined) {
      focusQuestion(firstViolatedQuestion.id);
      return;
    }

    setConfirmOpen(true);
  }

  // 안내가 붙는 컨트롤(주관식 textarea / 선택형 그룹 컨테이너)로 포커스를 옮긴다 — 첫 위반과 레일·시트 이동이 같은 길을 쓴다.
  function focusQuestion(questionId: string) {
    const control = document.getElementById(questionControlId(questionId));
    // 마감으로 비활성인 주관식은 포커스를 받지 않는다 — 문항 제목으로 보내 위치를 잃지 않게 한다(보내지 않으면 시트 경로는 포커스가 body 로 빠진다).
    const target = control?.matches(':disabled') ? document.getElementById(questionLegendId(questionId)) : control;
    target?.focus();
  }

  // 확인 창이 마감·시작 전 상태로 닫히면(제출 409, 창이 열린 동안 자동저장 410 뒤 취소) 복귀 자리인 제출 버튼이 비활성이라
  // 포커스가 body 로 빠진다 — 마감 배너로 보낸다. 배너는 고정 바 scroll-margin 을 가져 포커스 스크롤이 바에 가리지 않는다.
  function handleConfirmCloseAutoFocus(event: Event) {
    const closedBanner = closedBannerRef.current;
    if (!isClosedRef.current || closedBanner === null) return;
    event.preventDefault();
    closedBanner.focus();
    // 확인 창도 닫히며 history.back() 을 회수한다 — 그 popstate 의 스크롤 복원이 이 포커스보다 늦으면 포커스 스크롤을 덮어
    // 배너가 화면 밖에 남으므로, 복원 뒤에 한 번 더 들인다(이미 보이면 nearest 라 움직이지 않는다). popstate 는 대개 이 포커스보다
    // 먼저 와 지나가 있다 — 그때는 기다리지 않고 다음 프레임에 들인다(기다리면 400ms 폴백이 사용자가 그새 내린 화면을 끌어올린다).
    cancelBannerRevealRef.current();
    const cancelReveal = () => {
      cancelTraversalWait();
      for (const type of USER_SCROLL_INPUT_EVENTS) window.removeEventListener(type, cancelReveal, true);
    };
    const cancelTraversalWait = runAfterOverlayTraversal(() => {
      cancelReveal();
      closedBanner.scrollIntoView({ block: 'nearest' });
    }, !hasPendingSelfTraversal());
    // 들이기 전에 사용자가 직접 스크롤·조작하면 그 자리를 두고 다시 들이지 않는다.
    for (const type of USER_SCROLL_INPUT_EVENTS) {
      window.addEventListener(type, cancelReveal, { capture: true, passive: true });
    }
    cancelBannerRevealRef.current = cancelReveal;
  }

  // 평소 포커스를 받지 않는 제목(상시 tabIndex 면 글자를 누를 때 포커스가 옮겨진다)에 이때만 tabindex=-1 을 달고, 떠나면 걷는다.
  function focusWithTemporaryTabIndex(target: HTMLElement) {
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
      target.addEventListener(
        'blur',
        () => {
          // 그사이 마감되면 legend 의 -1 은 React 가 단 값이다(마감 뒤 문항 이동이 제목으로 간다) — 지우지 않는다.
          if (isClosedRef.current && target instanceof HTMLLegendElement) return;
          target.removeAttribute('tabindex');
        },
        { once: true },
      );
    }
    target.focus();
  }

  // 안내가 사라지며 포커스가 body 로 빠지지 않게 바로 아래 제목(모집 안내, 없으면 첫 문항)으로 보낸다.
  function handleRestoredNoticeClose() {
    setRestoredNoticeVisible(false);
    const firstQuestion = questionItems[0];
    const nextHeading =
      guideHeadingRef.current ??
      (firstQuestion === undefined ? null : document.getElementById(questionLegendId(firstQuestion.id)));
    if (nextHeading !== null) focusWithTemporaryTabIndex(nextHeading);
  }

  async function submitApplication() {
    // 확인 버튼의 disabled 는 RQ 알림이 한 태스크 뒤에 전파돼 걸린다 — 같은 틱의 재진입을 동기적으로 막는다.
    if (submit.isPending) return;
    setError(null);
    try {
      // 면접 가능시간 응답은 지원 시점이 아니라 선정 후 라운드 발송을 받고 나서 한다 (재설계 §3).
      const payload: SubmitApplicationPayload = {
        answerItems: answers.map(({ questionId, values }) => ({ questionId, values })),
      };
      const applicationId = await submit.mutateAsync(payload);
      captureEvent('club_application_submitted', {
        recruitment_id: recruitmentId,
        club_name: recruitment.clubName,
        application_id: applicationId,
      });
      setConfirmOpen(false);
      router.push(toRoute(`/me/applications/${applicationId}`));
    } catch (submitError) {
      if (
        submitError instanceof ApiError &&
        (submitError.code === 'RECRUITMENT_CLOSED' || submitError.code === 'RECRUITMENT_NOT_STARTED')
      ) {
        // 제출 직전에 지원 불가가 된 경우 — 모달을 닫고 배너·입력 비활성으로 전환한다.
        setConfirmOpen(false);
        setBlockedBySubmit(submitError.code === 'RECRUITMENT_CLOSED' ? 'closed' : 'notStarted');
        return;
      }
      // 그 외 실패는 모달 안에 남긴다(공통 규칙) — 취소하면 아래 인라인 알림이 같은 메시지를 이어받는다.
      if (submitError instanceof ApiError) {
        setError(submitError.message || '지원에 실패했습니다.');
        return;
      }
      setError(submitError instanceof Error ? submitError.message : '지원에 실패했습니다.');
    }
  }

  // 긴 상태(자동저장 오류·마감)는 모바일 상단 바에서 이름 옆에 들어가지 않는다 — 문구는 테스트가 전문을 고정하므로 줄이지 않고 같은 요소를 둘째 줄로 내린다.
  const saveStatus = isClosed ? (
    <span className={cn(SAVE_STATUS_CLASS, 'text-coral-deep', SAVE_STATUS_OWN_LINE_CLASS)}>
      {isNotStarted ? '모집 시작 전' : '모집 마감'} — 임시저장·제출 불가
    </span>
  ) : (
    <span
      className={cn(
        SAVE_STATUS_CLASS,
        'text-charcoal-3',
        settledAutosaveStatus.kind === 'error' && SAVE_STATUS_OWN_LINE_CLASS,
      )}
    >
      {/* 점·스피너 자리는 폭을 고정한다 — 둘이 바뀌어도 이름 말줄임 폭·오류 문구 줄바꿈이 그대로다.
          스피너는 시각 전용(svg aria-hidden) — 저장마다 붙었다 떨어지는 status 는 낭독이 들쭉날쭉해 두지 않는다. */}
      <span className="inline-flex w-3 shrink-0 justify-center">
        {autosaveStatus.kind === 'saving' ? (
          <Spinner size={12} />
        ) : (
          settledAutosaveStatus.kind === 'saved' && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink-soft ring-[3px] ring-ink-soft/20" />
          )
        )}
      </span>
      {settledAutosaveStatus.kind === 'saved' && (
        <>마지막 저장 {AUTOSAVE_TIME_FORMATTER.format(settledAutosaveStatus.at)}</>
      )}
      {settledAutosaveStatus.kind === 'error' && (
        <span className="text-coral-deep">{settledAutosaveStatus.message}</span>
      )}
    </span>
  );

  return (
    <div className="apply-paper min-h-dvh text-charcoal">
      {/* 모바일은 스크롤해도 붙어 있는 반투명 상단 바(콘텐츠가 뒤로 지나가 헤어라인), 데스크톱은 정적 머리줄(선 없음).
          짧은 화면(1024 미만이면서 높이 400 이하 — 400% 확대·휴대폰 가로)에서는 고정 바 둘이 화면 절반을 덮어 흐름에 둔다.
          높이 조건은 max-lg: 에 겹친다 — max-width:1023px 를 따로 쓰면 확대 배율에서 1023.x px 틈이 생긴다. */}
      <header data-apply-sticky-header className="sticky top-0 z-20 bg-cream/95 pt-[env(safe-area-inset-top)] backdrop-blur max-lg:border-b max-lg:border-line max-lg:[@media(max-height:400px)]:static lg:static lg:bg-transparent lg:pt-0 lg:backdrop-blur-none">
        <div className="mx-auto flex min-h-[52px] max-w-layout flex-wrap items-center justify-between gap-x-3 px-4 py-1 sm:px-6 md:px-10 lg:min-h-0 lg:flex-nowrap lg:py-4">
          {/* 남는 폭은 감싸개가 차지한다 — 링크(누르는 영역·포커스 외곽선)는 이름 길이만큼만. */}
          <div className="flex min-w-0 flex-1 lg:flex-initial">
            <Link
              href={toRoute(`/clubs/${recruitment.clubId}`)}
              aria-label={`${recruitment.clubName} 동아리 페이지로`}
              className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-1 rounded-md px-2 text-[15px] font-semibold text-ink-deep transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink lg:ml-0 lg:px-0 lg:text-sm lg:text-ink lg:hover:text-ink-deep"
            >
              <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
              <span className="truncate">{recruitment.clubName}</span>
            </Link>
          </div>
          {saveStatus}
        </div>
      </header>

      {/* 항상 붙어 있는 낭독 영역 — 내용과 함께 삽입되는 라이브 영역은 읽히지 않을 수 있다. 검증 요약과 자동저장 실패는 따로 둔다.
          문항 오류를 모두 고치면 요약을 비운다(지우는 변화는 읽히지 않는다). 일부만 고쳤을 때는 다시 읽히지 않게 글을 바꾸지 않는다. */}
      <div data-testid="apply-validation-announcer" aria-live="polite" className="sr-only">
        {validationAnnouncement !== null && Object.keys(fieldErrors).length > 0 && (
          <p key={validationAnnouncement.attempt}>{fieldErrorSummary(validationAnnouncement.violatedCount)}</p>
        )}
      </div>
      <div data-testid="apply-autosave-announcer" aria-live="polite" className="sr-only">
        {isFailureToasted ? '' : autosaveFailure}
      </div>

      {/* 모바일 하단 여백 = 고정 바 높이(약 4.5rem) + 여유 + 홈 표시줄 — 마지막 질문·제출 오류 알림이 바에 가리지 않게. 바가 흐름에 있는 짧은 화면은 0.
          데스크톱 아래 여백(lg:pb-24)은 레일 최대 높이(ProgressRail)가 같은 값을 뺀다 — 바꾸면 함께 바꾼다. */}
      <main className="mx-auto grid max-w-layout grid-cols-1 gap-3 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-3 max-lg:[@media(max-height:400px)]:pb-0 sm:px-6 md:px-10 lg:grid-cols-[340px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:gap-y-4 lg:pb-24 lg:pt-1">
        <div className="lg:col-start-1 lg:row-start-1">
          <ApplyClubCard recruitment={recruitment} isClosed={isClosed} />
        </div>

        <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:gap-4">
          {isClosed && (
            // 제출 실패로 동적 삽입되는 경로가 있어 role="alert" 로 스크린리더에 알린다. tabIndex=-1 은 확인 창이 마감 상태로 닫힐 때 포커스를 받는 자리.
            <div
              ref={closedBannerRef}
              role="alert"
              tabIndex={-1}
              className={cn(
                'rounded-md border border-coral/50 bg-coral/10 px-4 py-3',
                FOCUS_SCROLL_MARGIN_CLASS,
                PROGRAMMATIC_FOCUS_RING_CLASS,
              )}
            >
              <p className="break-keep text-sm text-coral-deep">
                {isNotStarted
                  ? '아직 모집이 시작되지 않아 임시저장과 제출을 할 수 없어요.'
                  : '모집이 마감되어 임시저장과 제출을 할 수 없어요.'}
              </p>
            </div>
          )}

          {/* 임시저장 복원 안내 — 답변이 미리 채워진 이유를 알린다. 닫기는 세션 내 useState. */}
          {restoredNoticeVisible && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-md border border-sage/40 bg-sage-tint py-1.5 pl-4 pr-1.5"
            >
              <p className="text-sm text-ink">
                임시저장한 답변을 불러왔어요
                {draftSavedAtLabel && <span className="text-charcoal-3"> · {draftSavedAtLabel} 저장</span>}
              </p>
              <button
                type="button"
                onClick={handleRestoredNoticeClose}
                aria-label="임시저장 안내 닫기"
                className="btn btn-ghost btn-sm min-h-11 shrink-0 focus-visible:scroll-mb-28 focus-visible:scroll-mt-28 max-lg:[@media(max-height:400px)]:focus-visible:scroll-m-0"
              >
                닫기
              </button>
            </div>
          )}

          {/* 모집 안내문 — 모집 정보(카드) → 안내문 → 지원서 질문 순서 정책. content 없으면 미표시 */}
          {recruitment.content && <ApplyGuideCard content={recruitment.content} headingRef={guideHeadingRef} />}

          <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 lg:gap-4">
            <ApplyAnswersStep
              questions={questionItems}
              answers={answers}
              errors={fieldErrors}
              onChange={handleAnswersChange}
              disabled={isClosed}
            />

            {error && !confirmOpen && (
              <p role="alert" className="rounded-md bg-coral/10 px-4 py-3 text-sm text-coral-deep">
                {error}
              </p>
            )}
          </form>
        </div>

        {/* sticky 는 이 감싸개(그리드 항목, 2행 높이로 늘어남) 안의 패널에 준다 — 그리드 항목 자신을 sticky 로 두면 늘어나서 붙지 않는다. */}
        <div className="lg:col-start-1 lg:row-start-2">
          <ApplyProgressPanel
            questions={questionItems}
            answers={answers}
            fieldErrorQuestionIds={new Set(Object.keys(fieldErrors))}
            closedLabel={isClosed ? (isNotStarted ? '모집 시작 전' : '모집 마감') : null}
            formId={formId}
            submitDisabled={submitDisabled}
            isSubmitting={submit.isPending}
            onJumpToQuestion={focusQuestion}
          />
        </div>
      </main>

      <ConfirmDialog
        open={confirmOpen}
        title="지원서를 제출할까요?"
        description={`${recruitment.title} · 문항 ${questionItems.length}개 · 제출 후에는 수정할 수 없어요.`}
        confirmLabel="제출"
        confirmVariant="primary"
        isPending={submit.isPending}
        busyLabel="지원서 제출 중"
        errorMessage={error}
        onCloseAutoFocus={handleConfirmCloseAutoFocus}
        onConfirm={submitApplication}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
