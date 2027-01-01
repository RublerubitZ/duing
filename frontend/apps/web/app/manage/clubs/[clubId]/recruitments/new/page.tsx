'use client';

import { use, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { requestGuardedNavigation } from '@/app/_lib/useUnsavedChangesGuard';
import {
  useClubRecruitmentsQuery,
  useCreateRecruitmentMutation,
  useMeQuery,
  useRecruitmentDetailQuery,
} from '@duing/hooks';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { isRecruitmentExpiredOpen } from '@/app/_lib/recruitmentDisplay';
import { isAiDraftEnabled } from '@/app/_lib/aiDraft';
import { captureEvent } from '@/app/_lib/analytics';
import { useFailedQueriesRetry } from '@/components/dashboard/useFailedQueriesRetry';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import {
  clearRecruitmentDraft,
  invalidatePendingRecruitmentDraftSaves,
  loadRecruitmentDraft,
} from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';
import {
  RecruitmentForm,
  RECRUITMENT_FORM_ID,
} from '@/app/manage/clubs/[clubId]/recruitments/_components/RecruitmentForm';
import type { CreateFormValues } from '@/app/manage/clubs/[clubId]/recruitments/_components/RecruitmentForm';

export default function NewRecruitmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string }>;
  searchParams: Promise<{ cloneFrom?: string }>;
}) {
  const { clubId: clubIdParam } = use(params);
  const { cloneFrom: cloneFromParam } = use(searchParams);
  const clubId = Number(clubIdParam);
  const router = useGuardedRouter();
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);

  // 양식 복제 진입 — ?cloneFrom={id} 가 있으면 해당 모집 상세를 새 작성 폼의 초기값으로 쓴다.
  // 별도 Clone API 없이 기존 상세 조회 + 생성 API 를 재사용한다(원본은 절대 수정하지 않음).
  // 생성 시 질문 id 는 서버가 무시하고 새로 발급하므로(QuestionItemPayload 스펙 §2.2) id 스트립 불필요.
  // 추후 백엔드 Clone API 가 생기면 이 fetch 만 바꾸면 된다 — RecruitmentForm 은 cloneSeed(RecruitmentDetail)만 받는다.
  const cloneFromId = cloneFromParam !== undefined ? Number(cloneFromParam) : undefined;
  const isValidCloneFromId = cloneFromId !== undefined && !isNaN(cloneFromId);
  const cloneSourceQuery = useRecruitmentDetailQuery(isValidCloneFromId ? cloneFromId : undefined);
  const cloneSourceCandidate = cloneSourceQuery.data;
  // 모집 상세는 공개 API 라 ?cloneFrom= 에 남의 동아리 모집 id 를 넣어도 조회된다. 이 동아리 소속이
  // 아니면 복제 씨앗으로 쓰지 않는다(복제 진입이 아닌 일반 신규 작성으로 떨어진다).
  const cloneSource =
    cloneSourceCandidate?.clubId === clubId ? cloneSourceCandidate : undefined;

  // 새 모집 등록은 마감일이 지난 채 OPEN 으로 남아 있는 기존 모집을 백엔드가 자동 마감한 뒤 진행된다
  // (GeneralRecruitmentService.create — 아직 진행 중인 모집이면 마감이 아니라 409 로 거부된다).
  // 마감되면 그 모집의 지원현황이 조회 전용으로 굳으므로(아카이브 스펙 §9) 제출 전에 고지한다.
  // 자동 마감 대상은 "마감일이 지난 OPEN"(isRecruitmentExpiredOpen) — 백엔드가 같은 today 기준으로
  // 계산해 내려준 displayStatus 를 쓰므로 FE 날짜 연산이 필요 없다.
  // 활성 모집은 동아리당 1건뿐이라(V38 부분 유니크 인덱스) 자동 마감 대상도 최대 1건이다.
  // 목록을 못 받았으면(실패) undefined — 확인 없이 기존 제출 그대로 진행한다(fail-open).
  const {
    data: clubRecruitments,
    isLoading: isClubRecruitmentsLoading,
    isFetchedAfterMount: isClubRecruitmentsFetched,
  } = useClubRecruitmentsQuery(isNaN(clubId) ? undefined : clubId);
  const activeRecruitment = clubRecruitments?.find((recruitment) => recruitment.status !== 'CLOSED');
  const closingRecruitment =
    activeRecruitment !== undefined && isRecruitmentExpiredOpen(activeRecruitment)
      ? activeRecruitment
      : undefined;
  // 아직 기간이 남은(또는 상시·예정) 모집이 있으면 백엔드가 생성을 409 로 거부한다. 모집 관리 화면은
  // 이 조건에서 CTA 를 숨기지만 대시보드 버튼·양식 복제 링크·직접 URL 로도 여기 올 수 있으므로,
  // 긴 폼을 다 채운 뒤 실패하지 않도록 진입 시점에 막는다(모든 진입 경로가 이 페이지로 모인다).
  const blockingRecruitment =
    activeRecruitment !== undefined && closingRecruitment === undefined ? activeRecruitment : undefined;

  const createRecruitment = useCreateRecruitmentMutation(clubId);

  // 임시저장은 사용자·동아리 쌍으로 보관한다 — 기기를 공유한 다른 운영진의 초안이 복원되지 않게.
  // 복제 진입은 원본이 곧 초안이라 임시저장을 쓰지 않는다 — 폼과 취소 경로가 같은 판정을 본다.
  // 폼의 자동 저장 useEffect 가 이 값을 의존값으로 쓰므로 참조를 고정한다.
  const meQuery = useMeQuery();
  const me = meQuery.data;
  const draftOwner = useMemo(
    () => (cloneSource !== undefined || me === undefined ? undefined : { userId: me.id, clubId }),
    [cloneSource, me, clubId],
  );
  const recruitmentsHref = toRoute(`/manage/clubs/${clubId}/recruitments`);

  // 내 정보나 복제 원본을 한 번도 못 받았다 — 끝없는 로딩이나 빈 새 폼 대신 알린다. 다시 시도는 실패한 조회(모집 목록 포함)를 함께 부른다.
  const isRequiredQueryFailed =
    (me === undefined && meQuery.isError) || (cloneSourceCandidate === undefined && cloneSourceQuery.isError);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { errorBranch, isRetrying, retry } = useFailedQueriesRetry(isRequiredQueryFailed ? 'failedEmpty' : null, headingRef);

  /**
   * 취소는 임시저장까지 정리해야 한다 — 그냥 나가면 자동 저장본이 남아, 취소했는데도 다음 진입에서
   * "작성 중이던 내용이 있어요" 배너가 뜬다. 지울 게 있을 때만 묻는다.
   */
  function handleCancel() {
    if (draftOwner !== undefined && loadRecruitmentDraft(draftOwner) !== null) {
      setIsCancelConfirmOpen(true);
      return;
    }
    // 양식 복제는 임시저장이 없어 고친 내용이 있으면 폼의 이탈 가드가 묻는다.
    if (requestGuardedNavigation(recruitmentsHref)) return;
    // 지울 저장본은 없어도, 걸려 있던 자동 저장이 떠나는 사이에 돌면 저장본이 새로 생긴다 — 그것만 끊는다.
    invalidatePendingRecruitmentDraftSaves();
    router.push(recruitmentsHref);
  }

  async function handleSubmit(values: CreateFormValues) {
    const newRecruitmentId = await createRecruitment.mutateAsync({
      title: values.title,
      content: values.content || undefined,
      startDate: values.startDate,
      endDate: values.endDate,
      capacity: values.capacity,
      applicationMode: values.applicationMode,
      externalFormUrl: values.applicationMode === 'EXTERNAL' ? values.externalFormUrl : undefined,
      useInterview: values.useInterview,
      targetRole: values.targetRole,
      questionItems: values.applicationMode === 'SELF' ? values.questionItems : undefined,
      interviewStartDate: values.interviewStartDate ?? undefined,
      interviewEndDate: values.interviewEndDate ?? undefined,
      showApplicantCount: values.showApplicantCount,
    });
    captureEvent('recruitment_created', {
      club_id: clubId,
      recruitment_id: newRecruitmentId,
      application_mode: values.applicationMode,
      use_interview: values.useInterview,
      cloned: Boolean(cloneFromParam),
      ai_draft: values.aiDraftUsage,
    });
    router.push(toRoute(`/manage/clubs/${clubId}/recruitments/${newRecruitmentId}`));
  }

  if (errorBranch !== null) {
    return (
      <div className="mx-auto max-w-[1240px] px-6 py-9">
        <h1 className="sr-only">{isValidCloneFromId ? '모집 양식 복제' : '신규 모집 작성'}</h1>
        <ListLoadError message="모집 작성에 필요한 정보를 불러오지 못했어요." onRetry={retry} isRetrying={isRetrying} />
      </div>
    );
  }

  if (isValidCloneFromId && cloneSourceCandidate === undefined) {
    return <LoadingGate label="복제할 모집 정보 불러오는 중" />;
  }

  // 폼을 먼저 보여줬다가 차단 안내로 바꾸면 작성 중이던 입력이 사라진다 — 목록 판정이 끝날 때까지 기다린다.
  // 첫 조회만 기다린다 — 목록이 실패해 폼을 연 뒤 다시 받을 때 로딩으로 폼을 내리면 쓰던 글이 사라진다.
  if (isClubRecruitmentsLoading && !isClubRecruitmentsFetched) {
    return <LoadingGate label="모집 정보 불러오는 중" />;
  }

  // 폼은 마운트 때 한 번만 임시저장을 읽으므로, 작성자 id 가 없는 채로 마운트하면 하드 리로드에서
  // 복원 배너가 영영 뜨지 않는다 — me 가 올 때까지 폼을 띄우지 않는다.
  if (me === undefined) {
    return <LoadingGate label="작성자 정보 불러오는 중" />;
  }

  if (blockingRecruitment !== undefined) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10">
        <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-ink-deep outline-none max-md:sr-only">신규 모집 작성</h1>
        <div
          role="status"
          className="mt-5 rounded-[13px] border border-line bg-sage-tint px-5 py-4 text-sm leading-relaxed text-charcoal-2 max-md:mt-0"
        >
          <p className="font-bold text-ink-deep">진행 중인 모집이 있어요</p>
          <p className="mt-1">
            모집은 한 번에 하나씩만 진행할 수 있어요. &apos;{blockingRecruitment.title}&apos; 모집을 마감한
            뒤 새 모집을 만들 수 있어요.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={toRoute(`/manage/clubs/${clubId}/recruitments/${blockingRecruitment.id}`)}
              className="btn btn-primary btn-sm"
            >
              진행 중인 모집 보기
            </Link>
            <Link href={toRoute(`/manage/clubs/${clubId}/recruitments`)} className="btn btn-secondary btn-sm">
              모집 관리로 이동
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const submitLabel = cloneSource ? '복제해서 공개하기' : '공개하기';

  return (
    <div className="mx-auto max-w-[1240px] px-6 py-9">
      {/* 모바일 헤더의 이름은 '신규 모집 작성' — 복제일 때만 본문 제목이 따로 필요하다. */}
      <header className={cn('mb-6 flex items-center justify-between gap-4', !cloneSource && 'max-md:justify-end')}>
        <h1 ref={headingRef} tabIndex={-1} className={cn('text-xl font-bold text-ink-deep outline-none', !cloneSource && 'max-md:sr-only')}>
          {cloneSource ? '모집 양식 복제' : '신규 모집 작성'}
        </h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleCancel} className="btn btn-secondary">
            취소
          </button>
          <button
            type="submit"
            form={RECRUITMENT_FORM_ID}
            disabled={createRecruitment.isPending}
            className="btn btn-primary disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </header>

      {cloneSource && (
        <div className="mb-5 rounded-[13px] border border-line bg-sage-tint px-4 py-3 text-[12.5px] leading-relaxed text-charcoal-2">
          <Link
            href={toRoute(`/manage/clubs/${clubId}/recruitments/${cloneSource.id}`)}
            className="font-bold text-ink-deep hover:underline"
          >
            {cloneSource.title}
          </Link>
          의 양식을 복제해 새 모집을 작성합니다. 원본 모집은 변경되지 않으며, 모집 기간은 새로 입력해주세요.
        </div>
      )}

      <RecruitmentForm
        mode="create"
        cloneSeed={cloneSource}
        draftOwner={draftOwner}
        aiDraftClubId={isAiDraftEnabled() ? clubId : undefined}
        closingRecruitmentTitle={closingRecruitment?.title}
        submitLabel={submitLabel}
        onSubmit={handleSubmit}
        isPending={createRecruitment.isPending}
      />

      <ConfirmDialog
        open={isCancelConfirmOpen}
        title="작성을 취소할까요?"
        description="작성 중이던 내용이 지워져요."
        confirmLabel="취소하고 나가기"
        onCancel={() => setIsCancelConfirmOpen(false)}
        onConfirm={() => {
          if (draftOwner !== undefined) clearRecruitmentDraft(draftOwner);
          setIsCancelConfirmOpen(false);
          router.push(recruitmentsHref);
        }}
      />
    </div>
  );
}
