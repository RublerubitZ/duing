import Link from 'next/link';
import type { ReactNode } from 'react';

import type { AssemblyVerification } from '@duing/types';

import { toRoute } from '@/app/_lib/route';

type Props = {
  /** 아직 모르면 undefined — 버튼을 비워 두지 않고 잠가 둔다. */
  verification: AssemblyVerification | undefined;
  /** 이미 올린 택시팟이 있으면 재학생 길은 감춘다(위의 내 택시팟 카드가 대신한다). */
  showStudentPath: boolean;
  /** 이미 후원 중이면 후원하기 버튼이 없으므로 졸업생 길도 감춘다. */
  showAlumniPath: boolean;
  canCreate: boolean;
  onCreate: () => void;
};

/** 재학생(올리기)과 졸업생(후원하기)의 두 길을 나란히 안내한다. */
export function TaxiPathCards({ verification, showStudentPath, showAlumniPath, canCreate, onCreate }: Props) {
  if (!showStudentPath && !showAlumniPath) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {showStudentPath && (
        <PathCard id="taxi-student" title="재학생이에요">
          <p className="mt-2 flex-1 break-keep text-[14px] text-charcoal-2 [overflow-wrap:anywhere]">
            {studentGuide(verification)}
          </p>
          {verification === undefined || verification.status === 'APPROVED' ? (
            <button
              type="button"
              onClick={onCreate}
              disabled={!canCreate}
              className="btn btn-primary mt-4 min-h-11 w-full disabled:opacity-50"
            >
              택시팟 올리기
            </button>
          ) : (
            <Link
              href={toRoute('/assembly/verify')}
              className={`btn mt-4 min-h-11 w-full ${verification.status === 'PENDING' ? 'btn-secondary' : 'btn-primary'}`}
            >
              {verification.status === 'PENDING'
                ? '인증 상태 보기'
                : verification.status === 'REJECTED'
                  ? '인증 다시 신청'
                  : '택시팟 올리기'}
            </Link>
          )}
        </PathCard>
      )}
      {showAlumniPath && (
        <PathCard id="taxi-alumni" title="졸업생이에요">
          <p className="mt-2 flex-1 break-keep text-[14px] text-charcoal-2">
            아래 글에서 &lsquo;후원하기&rsquo;를 눌러 주세요. 인증 없이 이름과 연락처만 있으면 돼요.
          </p>
          <a href="#taxi-list" className="btn btn-secondary mt-4 min-h-11 w-full">
            후원할 글 보기
          </a>
        </PathCard>
      )}
    </div>
  );
}

function PathCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col p-5">
      <h2 id={id} className="text-[17px]">
        {title}
      </h2>
      {children}
    </section>
  );
}

function studentGuide(verification: AssemblyVerification | undefined): string {
  switch (verification?.status) {
    case 'PENDING':
      return '재학생 인증 승인을 기다리고 있어요. 승인되면 이 화면에서 바로 올릴 수 있어요.';
    case 'REJECTED':
      return verification.rejectReason
        ? `재학생 인증이 거절됐어요. 사유: ${verification.rejectReason}`
        : '재학생 인증이 거절됐어요. 신청 내용을 확인하고 다시 신청해 주세요.';
    case 'APPROVED':
      return '탄 구간을 올리면 졸업생이 교통비를 후원해요.';
    default:
      return '택시·기차·고속·시외버스를 탄 교통비를 졸업생이 후원해요. 먼저 학생증과 영수증으로 인증해 주세요.';
  }
}
