'use client';

import { useState } from 'react';

import { useAssemblyVerificationsQuery } from '@duing/hooks';

import { TextLinesSkeleton } from '@/components/loading/Skeleton';
import { AssemblyBackLink } from '../_components/AssemblyBackLink';
import { QueryErrorNotice } from '../_components/QueryErrorNotice';
import { RecoverForm } from '../_components/RecoverForm';
import { RecoveryCodePanel } from '../_components/RecoveryCodePanel';
import { VerificationForm } from '../_components/VerificationForm';
import { VerificationStatusCard } from '../_components/VerificationStatusCard';
import { RIDE_DIRECTIONS } from '../_lib/assemblyView';

export function VerifyPage() {
  const verificationQuery = useAssemblyVerificationsQuery();
  // 복구 코드는 신청 응답에만 있다 — 상태 조회가 PENDING 으로 바뀌어도 학생이 닫을 때까지 페이지가 들고 있는다.
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const verifications = verificationQuery.data;
  const applicableDirections = RIDE_DIRECTIONS.filter((direction) => {
    const verification = verifications?.find((candidate) => candidate.direction === direction);
    return verification === undefined || verification.status === 'REJECTED';
  });

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-2 sm:px-6 md:pb-24 md:pt-6">
      <AssemblyBackLink href="/assembly/taxi" label="택시팟" />
      <h1 className="mt-1 text-[28px] md:text-[40px]">재학생 인증</h1>
      <p className="mt-2.5 break-keep text-[14px] text-charcoal-2 md:text-[16px]">
        교통비 후원을 받고 싶은 재학생만 필요해요. 두잉 회원이 아니어도 신청할 수 있어요. 후원하는 졸업생은 인증하지 않아도 돼요.
      </p>
      <p className="mt-2 break-keep text-[13px] text-charcoal-3">
        카카오톡·에브리타임 안에서 연 화면과 사파리·크롬은 인증이 따로 저장돼요. 계속 쓸 브라우저에서 신청해 주세요.
      </p>

      <div className="mt-5 space-y-3">
        {recoveryCode !== null ? (
          <RecoveryCodePanel recoveryCode={recoveryCode} onDone={() => setRecoveryCode(null)} />
        ) : verifications ? (
          <>
            {verifications.map((verification) => (
              <VerificationStatusCard
                key={verification.direction}
                verification={verification}
                isStale={verificationQuery.isError}
              />
            ))}
            {applicableDirections.length > 0 && (
              <>
                <VerificationForm directions={applicableDirections} onSubmitted={setRecoveryCode} />
                <RecoverForm />
              </>
            )}
          </>
        ) : verificationQuery.isError ? (
          <QueryErrorNotice
            message="인증 상태를 확인하지 못했어요."
            onRetry={() => void verificationQuery.refetch()}
          />
        ) : (
          <TextLinesSkeleton lines={4} label="인증 상태 불러오는 중" className="card p-6" />
        )}
      </div>
    </main>
  );
}
