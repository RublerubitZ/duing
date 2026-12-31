'use client';

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { ApiError, httpFallbackMessage } from '@duing/api';
import { useClubRegistrationNameCheckQuery, useMeQuery, useSubmitClubRegistrationMutation } from '@duing/hooks';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';
import { useHydrated } from '@/app/_lib/useHydrated';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { ArrowLeft } from '@/components/duing/Icon';
import { ProgressRail, type ProgressRailGuidance } from '@/components/progress/ProgressRail';
import { ApplicantInfoNotice } from '../_components/ApplicantInfoNotice';
import { BasicInfoSection } from '../_components/BasicInfoSection';
import { IntroSection } from '../_components/IntroSection';
import { RegistrationPreviewCard } from '../_components/RegistrationPreviewCard';
import { RegistrationSkeleton } from '../_components/RegistrationSkeleton';
import { RepresentativeSection } from '../_components/RepresentativeSection';
import { ReviewMaterialsSection } from '../_components/ReviewMaterialsSection';
import {
  NAME_TAKEN_MESSAGE,
  applyRegistrationPatch,
  collectRegistrationIssues,
  emptyRegistrationValues,
  isNameTaken,
  lockedApplicantFieldsOf,
  registrationSectionHeadingId,
  syncApplicantRow,
  toSubmitPayload,
} from '../_lib/registrationForm';
import { detailToRegistrationValues, prefillNotice } from '../_lib/registrationPrefill';
import { REGISTRATION_STATUS_LABELS, computeRegistrationProgress } from '../_lib/registrationProgress';
import { toPreviewClub } from '../_lib/registrationPreview';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { MyClubRegistrationDetail, User } from '@duing/types';
import type { NameCheckState } from '../_components/BasicInfoSection';
import type { RegistrationIssues, RegistrationPatch } from '../_lib/registrationForm';

type Props = {
  onSubmitted: (clubName: string) => void;
  /** '다시 신청' — 반려된 신청의 제출 내용으로 채운다. 없으면 빈 신청서. */
  prefill?: MyClubRegistrationDetail | null;
  /** 현황에서 열었을 때만 — '신청 현황으로' 버튼을 보인다. */
  onBack?: () => void;
};

type RegistrationFormProps = {
  applicant: User;
  onSubmitted: (clubName: string) => void;
  prefill: MyClubRegistrationDetail | null;
  onBack: (() => void) | undefined;
};

const NAME_CHECK_DEBOUNCE_MS = 400;
const SUBMIT_FAILED_MESSAGE = '신청서를 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
const LOGO_UPLOADING_GUIDANCE: ProgressRailGuidance = {
  long: '로고를 올리는 중이에요. 다 올라가면 보낼 수 있어요.',
  short: '로고 올리는 중',
  tone: 'pending',
};

function withNameTakenIssue(issues: RegistrationIssues, nameTaken: boolean): RegistrationIssues {
  return nameTaken ? { ...issues, name: issues.name ?? NAME_TAKEN_MESSAGE } : issues;
}

const MEMBER_FIELD_KEY = /^members\.(\d+)\.(.+)$/;

/** 명단 칸의 건드림 표시는 행 키로 적는다 — 위 행을 지워도 아래 행의 표시가 한 칸씩 밀리지 않게. 그 밖의 칸은 키 그대로. */
function touchKeyOf(fieldKey: string, members: ClubRegistrationFormValues['members']): string {
  const memberField = MEMBER_FIELD_KEY.exec(fieldKey);
  const row = memberField ? members[Number(memberField[1])] : undefined;
  return row && memberField ? `members.${row.rowKey}.${memberField[2]}` : fieldKey;
}

function focusSection(sectionId: string) {
  document.getElementById(registrationSectionHeadingId(sectionId))?.focus();
}

export function RegistrationFormContainer({ onSubmitted, prefill = null, onBack }: Props) {
  // 명단 1행·④ 대표자는 me 로 그린다 — 서버 HTML 은 me 없이 그려지므로 하이드레이션 뒤에만 분기한다(AGENTS.md 하이드레이션).
  const hydrated = useHydrated();
  // 새 탭의 설정에서 내 정보를 고치고 돌아오면 다시 받는다.
  const meQuery = useMeQuery({ refetchOnWindowFocus: 'always' });
  // 데이터가 없을 때만 오류·스켈레톤으로 바꾼다 — 재조회가 실패해도(isError 인데 data 는 남는다) 적던 신청서를 내리지 않는다.
  if (!hydrated || meQuery.data === undefined) {
    if (hydrated && meQuery.isError) {
      return (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg bg-paper p-6 text-sm text-charcoal-2 forced-colors:border"
        >
          내 계정 정보를 불러오지 못했어요.
          <button type="button" onClick={() => meQuery.refetch()} className="btn btn-secondary btn-sm min-h-11">
            다시 시도
          </button>
        </div>
      );
    }
    return <RegistrationSkeleton label="신청서를 준비하는 중" />;
  }
  return <RegistrationForm applicant={meQuery.data} onSubmitted={onSubmitted} prefill={prefill} onBack={onBack} />;
}

function RegistrationForm({ applicant, onSubmitted, prefill, onBack }: RegistrationFormProps) {
  const submit = useSubmitClubRegistrationMutation();
  const formId = useId();
  // 불러온 내용은 처음 그릴 때 한 번만 채운다 — 그 뒤로는 사용자가 고친 값이 기준이다.
  const [values, setValues] = useState<ClubRegistrationFormValues>(() =>
    prefill === null ? emptyRegistrationValues(applicant) : detailToRegistrationValues(prefill, applicant),
  );
  // 붙여넣기는 행을 더한 같은 이벤트에서 새 행을 건드림으로 적는다 — 다시 그리기 전이라 지금 값을 ref 로 따라간다.
  const valuesRef = useRef(values);
  const lockedApplicantFields = useMemo(() => lockedApplicantFieldsOf(applicant), [applicant]);
  // 설정에서 고친 내 정보를 명단 1행에 옮긴다 — 사용자가 이 화면에서 적은 것이 아니라 이탈 경고(isDirty)는 켜지 않는다.
  useEffect(() => {
    valuesRef.current = syncApplicantRow(valuesRef.current, applicant, lockedApplicantFields);
    setValues(valuesRef.current);
  }, [applicant, lockedApplicantFields]);
  // 명단 칸은 touchKeyOf 로 행 키 기준으로 적는다.
  const [touchedKeys, setTouchedKeys] = useState<ReadonlySet<string>>(new Set());
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  // 로고는 다 올라가야 값에 담긴다 — 그 전에 보내면 로고 없이 접수되고, 보낸 뒤에는 고칠 수 없다.
  const [isLogoUploading, setIsLogoUploading] = useState(false);
  // 확인 창이 열려 있는 동안 보낼 값 — 지금 값으로 검사를 통과한 그 값만 담는다(열림 여부도 이것으로 본다).
  const [confirmedValues, setConfirmedValues] = useState<ClubRegistrationFormValues | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // 확인 버튼의 disabled 는 RQ 알림이 한 태스크 뒤에 전파돼 걸린다 — 같은 틱의 두 번째 누름을 동기적으로 막는다.
  const submittingRef = useRef(false);
  const [leaveToStatusOpen, setLeaveToStatusOpen] = useState(false);
  // 이탈 확인에서 '돌아가기'를 골랐는가 — 화면 전환은 확인 창이 닫힌 뒤(onCloseAutoFocus)에 한다.
  const leavingRef = useRef(false);
  // 뒤로가기도 묻는다 — 화면 전환(완료·현황으로)은 상태로 하므로 가드 엔트리는 언마운트 때 회수된다.
  const { leaveDialog } = useUnsavedChangesGuard(isDirty, { guardBack: true });
  const prefillMessage = prefill === null ? null : prefillNotice(prefill);

  // 300행 명단에서 칸을 칠 때마다 전체 검사·미리보기를 다시 하지 않게 — 입력은 바로, 검사·진행·미리보기는 한 박자 늦게 따라온다.
  const deferredValues = useDeferredValue(values);
  const schemaIssues = useMemo(() => collectRegistrationIssues(deferredValues), [deferredValues]);
  const previewClub = useMemo(() => toPreviewClub(deferredValues), [deferredValues]);

  const debouncedName = useDebouncedValue(values.name, NAME_CHECK_DEBOUNCE_MS);
  // 이름 규칙(빈 값·길이·제어 문자)을 통과한 이름만 서버에 묻는다 — 규칙은 스키마 하나를 따른다(빈 신청서라 명단 검사 비용은 없다).
  const debouncedNameValid = useMemo(
    () => collectRegistrationIssues({ ...emptyRegistrationValues(applicant), name: debouncedName }).name === undefined,
    [applicant, debouncedName],
  );
  const nameCheck = useClubRegistrationNameCheckQuery(debouncedNameValid ? debouncedName : '');
  const nameTaken = isNameTaken(values.name, debouncedName, nameCheck.data?.available);
  const trimmedName = values.name.trim();
  let nameCheckState: NameCheckState = 'idle';
  if (nameTaken) nameCheckState = 'taken';
  else if (trimmedName !== '' && (debouncedName.trim() !== trimmedName || nameCheck.isFetching)) nameCheckState = 'checking';
  // 받은 답(키 = 디바운스한 이름)이 지금 이름에 대한 것일 때만 — 바로 위 분기가 두 이름이 다르면 걸러 낸다.
  else if (trimmedName !== '' && nameCheck.data?.available === true) nameCheckState = 'available';

  const issues = withNameTakenIssue(schemaIssues, nameTaken);
  const progress = computeRegistrationProgress(issues, submitAttempted, deferredValues.centralClub !== null);

  const isOnlyLogoLeft = isLogoUploading && progress.firstIncompleteSectionId === null;

  function errorOf(fieldKey: string): string | undefined {
    // 이름 중복은 입력을 멈춘 뒤 바로 알린다 — 칸을 떠나기 전이라도 다른 이름을 고를 수 있게.
    if (fieldKey === 'name' && nameTaken) return issues.name;
    return submitAttempted || touchedKeys.has(touchKeyOf(fieldKey, values.members)) ? issues[fieldKey] : undefined;
  }

  // 명단 행(memo)에 그대로 내려가는 콜백 — 렌더마다 새로 만들지 않는다.
  const handleChange = useCallback((patch: RegistrationPatch) => {
    valuesRef.current = applyRegistrationPatch(valuesRef.current, patch);
    setValues(valuesRef.current);
    setIsDirty(true);
  }, []);

  const handleTouch = useCallback((fieldKeys: string | readonly string[]) => {
    const touchKeys = (typeof fieldKeys === 'string' ? [fieldKeys] : fieldKeys).map((fieldKey) =>
      touchKeyOf(fieldKey, valuesRef.current.members),
    );
    setTouchedKeys((current) =>
      touchKeys.every((touchKey) => current.has(touchKey)) ? current : new Set([...current, ...touchKeys]),
    );
  }, []);

  // '신청 현황으로' 는 링크가 아니라 화면 상태 전환이라 이탈 경고(앵커 클릭 가로채기)가 잡지 못한다 — 여기서 묻는다.
  function handleBack() {
    if (onBack === undefined) return;
    if (isDirty) {
      setLeaveToStatusOpen(true);
      return;
    }
    onBack();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitAttempted(true);
    // 미뤄 둔 검사는 한 박자 늦을 수 있다 — 제출 판단은 지금 값으로 다시 검사한다.
    const currentProgress = computeRegistrationProgress(
      withNameTakenIssue(collectRegistrationIssues(values), nameTaken),
      true,
      values.centralClub !== null,
    );
    if (currentProgress.firstIncompleteSectionId !== null) {
      focusSection(currentProgress.firstIncompleteSectionId);
      return;
    }
    if (isLogoUploading) {
      focusSection('intro');
      return;
    }
    // 여기까지 왔으면 지금 값의 스키마 검사(safeParse)에 이슈가 없다 — 모든 이슈는 어느 섹션에 속해 미완료로 잡힌다.
    setSubmitError(null);
    setConfirmedValues(values);
  }

  async function submitRegistration() {
    if (confirmedValues === null || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitError(null);
    try {
      // 확인 창을 연 뒤 설정에서 내 정보를 고치고 돌아왔을 수 있다 — 보내는 순간의 계정 값으로 1행을 맞춘다.
      await submit.mutateAsync(toSubmitPayload(syncApplicantRow(confirmedValues, applicant, lockedApplicantFields)));
      setConfirmedValues(null);
      onSubmitted(confirmedValues.name.trim());
    } catch (submitFailure) {
      // 실패는 창을 닫지 않고 창 안에서 알린다(공용 ConfirmDialog 정책).
      // 서버 사유·연결 안내(ApiError)만 그대로 보인다 — 합성 문구('요청 실패 (500)')와 ApiError 가 아닌 예외의 원문은 사유가 아니다.
      setSubmitError(
        submitFailure instanceof ApiError &&
          submitFailure.message &&
          submitFailure.message !== httpFallbackMessage(submitFailure.status)
          ? submitFailure.message
          : SUBMIT_FAILED_MESSAGE,
      );
    } finally {
      submittingRef.current = false;
    }
  }

  const sectionProps = { values, errorOf, onChange: handleChange, onTouch: handleTouch };

  return (
    <>
      {(onBack !== undefined || prefill !== null) && (
        <div className="mb-5 flex flex-col gap-3">
          {onBack !== undefined && (
            <button type="button" onClick={handleBack} className="btn btn-ghost btn-sm min-h-11 self-start">
              <ArrowLeft size={14} />
              신청 현황으로
            </button>
          )}
          {prefill !== null && (
            <div className="rounded-md border border-warm/60 bg-warm/10 px-4 py-3 text-sm text-warm-deep">
              <p>반려된 신청 내용을 불러왔어요. 고쳐서 다시 보내면 반려된 신청은 취소돼요.</p>
              {prefillMessage !== null && <p className="mt-1">{prefillMessage}</p>}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        {/* 입력(macOS 계열은 select 도)의 Enter 로 제출되지 않게 한다 — 신청은 버튼으로만(ClubInfoForm 과 같다). */}
        <form
          id={formId}
          onSubmit={handleSubmit}
          onKeyDown={preventEnterSubmit}
          noValidate
          className="flex min-w-0 flex-col gap-5"
        >
          <ApplicantInfoNotice applicant={applicant} />
          <BasicInfoSection {...sectionProps} nameCheckState={nameCheckState} />
          <IntroSection {...sectionProps} onLogoUploadingChange={setIsLogoUploading} />
          <ReviewMaterialsSection
            {...sectionProps}
            issues={issues}
            lockedApplicantFields={lockedApplicantFields}
            errorFilterAvailable={submitAttempted}
          />
          <RepresentativeSection {...sectionProps} applicant={applicant} />
        </form>
        {/* 오른쪽 열(그리드 항목)은 폼 높이로 늘어난다. 카드 미리보기는 흐름에 두고 진행 레일만 그 안에서 sticky 로 붙는다 —
            레일 최대 높이(창 높이 − 6rem)가 main 아래 여백(lg:pb-24)과 맞물리는 지원서 화면의 전제를 그대로 쓴다. 모바일에서 레일은 아래 고정 바다. */}
        <div className="flex min-w-0 flex-col gap-4">
          <RegistrationPreviewCard club={previewClub} />
          <ProgressRail
            items={progress.items}
            statusLabels={REGISTRATION_STATUS_LABELS}
            doneCount={progress.doneCount}
            countSuffix="완료"
            progressLabel="완료한 섹션"
            progressSpeech={progress.speech}
            guidance={isOnlyLogoLeft ? LOGO_UPLOADING_GUIDANCE : progress.guidance}
            blockedMessage={null}
            formId={formId}
            submitLabel="신청서 제출"
            submitDisabled={submit.isPending}
            submitAriaDisabled={progress.firstIncompleteSectionId !== null || isLogoUploading}
            isSubmitting={submit.isPending}
            onJumpToItem={focusSection}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmedValues !== null}
        title="총동연에 신청서를 보낼까요?"
        // 올리기에 실패한 로고를 모르고 빠뜨리지 않게, 로고가 없으면 먼저 알린다.
        description={`${values.logoUrl === '' ? '로고 없이 보내요. ' : ''}보낸 뒤에는 심사가 끝날 때까지 내용을 고칠 수 없어요. 결과가 나오기 전에는 언제든 신청을 취소할 수 있어요.`}
        confirmLabel="보내기"
        cancelLabel="더 볼게요"
        confirmVariant="primary"
        isPending={submit.isPending}
        busyLabel="등록 신청 보내는 중"
        errorMessage={submitError}
        onConfirm={submitRegistration}
        onCancel={() => {
          setConfirmedValues(null);
          setSubmitError(null);
        }}
      />
      {/* 창이 열려 있는 동안(포커스 트랩) 화면을 바꾸면 페이지 제목으로 옮긴 포커스가 창 안으로 되돌아갔다가, 폼이 사라지며 body 로 빠진다 —
          창만 먼저 닫고, 닫힘 포커스 복귀 시점에 기본 복귀를 막고 전환한다(현황의 신청 취소 확인 창과 같은 방식). */}
      <ConfirmDialog
        open={leaveToStatusOpen}
        title="적은 내용이 사라져요"
        description="신청 현황으로 돌아가면 지금 적은 내용은 저장되지 않아요."
        confirmLabel="돌아가기"
        onConfirm={() => {
          leavingRef.current = true;
          setLeaveToStatusOpen(false);
        }}
        onCancel={() => setLeaveToStatusOpen(false)}
        onCloseAutoFocus={(event) => {
          if (!leavingRef.current) return;
          leavingRef.current = false;
          event.preventDefault();
          onBack?.();
        }}
      />
      {leaveDialog}
    </>
  );
}
