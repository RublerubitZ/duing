'use client';

import { use, useRef } from 'react';
import Link from 'next/link';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { useRecruitmentDetailQuery, useUpdateRecruitmentMutation } from '@duing/hooks';
import { toRoute } from '@/app/_lib/route';
import { LoadingGate } from '@/components/loading/LoadingGate';
import {
  RecruitmentForm,
  RECRUITMENT_FORM_ID,
} from '@/app/manage/clubs/[clubId]/recruitments/_components/RecruitmentForm';
import type { EditFormValues } from '@/app/manage/clubs/[clubId]/recruitments/_components/RecruitmentForm';

export default function EditRecruitmentPage({
  params,
}: {
  params: Promise<{ clubId: string; recruitmentId: string }>;
}) {
  const { clubId: clubIdParam, recruitmentId: recruitmentIdParam } = use(params);
  const clubId = Number(clubIdParam);
  const recruitmentId = Number(recruitmentIdParam);
  const router = useGuardedRouter();

  const recruitmentQuery = useRecruitmentDetailQuery(isNaN(recruitmentId) ? undefined : recruitmentId);
  const recruitment = recruitmentQuery.data;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailure = useLoadFailure(recruitmentQuery, headingRef);
  const updateRecruitment = useUpdateRecruitmentMutation(recruitmentId);

  if (loadFailure.isShown) {
    return (
      <div className="mx-auto max-w-[1240px] px-6 py-9">
        <h1 className="sr-only">모집 수정</h1>
        <ListLoadError message="모집 정보를 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />
      </div>
    );
  }

  if (!recruitment) {
    return <LoadingGate label="모집 정보 불러오는 중" />;
  }

  // 수정 차단은 raw status 기준 — 마감일이 지났어도 수동 마감 전이면 백엔드가 수정을 허용한다
  // (displayStatus 로 막으면 기간 종료 직후 오탈자 하나 못 고친다).
  if (recruitment.status === 'CLOSED') {
    return (
      <div className="mx-auto max-w-2xl px-6 py-10">
        <div className="rounded-md bg-graysoft px-4 py-3 text-sm text-charcoal-2">
          마감된 모집은 수정할 수 없습니다.
        </div>
      </div>
    );
  }

  const isSelfMode = recruitment.applicationMode === 'SELF';

  async function handleSubmit(values: EditFormValues) {
    await updateRecruitment.mutateAsync({
      title: values.title,
      content: values.content || null,
      startDate: values.startDate,
      endDate: values.endDate,
      capacity: values.capacity,
      useInterview: values.useInterview,
      questionItems: isSelfMode ? values.questionItems : undefined,
      interviewStartDate: values.interviewStartDate ?? undefined,
      interviewEndDate: values.interviewEndDate ?? undefined,
      showApplicantCount: values.showApplicantCount,
    });
    router.push(toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}`));
  }

  return (
    <div className="mx-auto max-w-[1240px] px-6 py-9">
      <header className="mb-6 flex items-center justify-between gap-4 max-md:justify-end">
        <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-ink-deep outline-none max-md:sr-only">모집 수정</h1>
        <div className="flex items-center gap-2">
          <Link
            href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}`)}
            className="btn btn-secondary"
          >
            취소
          </Link>
          <button
            type="submit"
            form={RECRUITMENT_FORM_ID}
            disabled={updateRecruitment.isPending}
            className="btn btn-primary disabled:opacity-50"
          >
            수정 저장
          </button>
        </div>
      </header>

      <RecruitmentForm
        mode="edit"
        initialValues={recruitment}
        submitLabel="수정 저장"
        onSubmit={handleSubmit}
        isPending={updateRecruitment.isPending}
      />
    </div>
  );
}
