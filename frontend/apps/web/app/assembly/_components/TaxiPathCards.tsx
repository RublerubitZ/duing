import Link from 'next/link';
import type { ReactNode } from 'react';

import type { AssemblyRideDirection, AssemblyVerification } from '@duing/types';

import { toRoute } from '@/app/_lib/route';
import { SponsorIntentBox, SponsorIntentCount } from './SponsorIntent';
import { RIDE_DIRECTION_LABELS, RIDE_DIRECTIONS } from '../_lib/assemblyView';

type Props = {
  /** 아직 모르면 undefined — 버튼을 비워 두지 않고 잠가 둔다. */
  verifications: AssemblyVerification[] | undefined;
  /** 이미 글을 올린 방향 — 두 방향을 다 올렸으면 재학생 길은 감춘다(위의 내 택시팟 카드가 대신한다). */
  postedDirections: AssemblyRideDirection[];
  canCreate: boolean;
  onCreate: () => void;
};

/** 재학생(올리기)과 졸업생(후원하기)의 두 길을 나란히 안내한다. */
export function TaxiPathCards({ verifications, postedDirections, canCreate, onCreate }: Props) {
  const lanes = RIDE_DIRECTIONS.map((direction) => ({
    direction,
    posted: postedDirections.includes(direction),
    verification: verifications?.find((candidate) => candidate.direction === direction),
  }));
  const verifyLinkLabel = verifyLabel(lanes);
  // 인증됐는데 아직 못 올리는 순간(내 택시팟 확인 중)에도 버튼을 잠근 채 둔다.
  const showCreate =
    verifications === undefined || lanes.some(({ posted, verification }) => !posted && verification?.status === 'APPROVED');
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {lanes.some(({ posted }) => !posted) && (
        <PathCard id="taxi-student" title="재학생이에요">
          <p className="mt-2 break-keep text-[14px] text-charcoal-2">
            택시·기차·고속·시외버스를 탄 교통비를 졸업생이 후원해요. 학생증과 영수증으로 인증하면 방향마다 글을 하나씩 올릴
            수 있어요.
          </p>
          {verifications && verifications.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-[13.5px]">
              {lanes.map((lane) => (
                <li key={lane.direction} className="break-keep text-charcoal-2 [overflow-wrap:anywhere]">
                  <span className="font-semibold text-ink">{RIDE_DIRECTION_LABELS[lane.direction]}</span> · {laneState(lane)}
                </li>
              ))}
            </ul>
          )}
          <SponsorIntentCount />
          <div className="mt-auto space-y-2 pt-4">
            {showCreate && (
              <button
                type="button"
                onClick={onCreate}
                disabled={!canCreate}
                className="btn btn-primary min-h-11 w-full disabled:opacity-50"
              >
                택시팟 올리기
              </button>
            )}
            {verifications && verifyLinkLabel && (
              <Link
                href={toRoute('/assembly/verify')}
                className={`btn min-h-11 w-full ${showCreate || verifyLinkLabel === PENDING_LABEL ? 'btn-secondary' : 'btn-primary'}`}
              >
                {verifyLinkLabel}
              </Link>
            )}
          </div>
        </PathCard>
      )}
      <PathCard id="taxi-alumni" title="졸업생이에요">
        <p className="mt-2 flex-1 break-keep text-[14px] text-charcoal-2">
          아래 글에서 &lsquo;후원하기&rsquo;를 눌러 주세요. 인증 없이 이름과 연락처만 있으면 되고, 여러 명을 후원할 수 있어요.
        </p>
        <a href="#taxi-list" className="btn btn-secondary mt-4 min-h-11 w-full">
          후원할 글 보기
        </a>
        <SponsorIntentBox />
      </PathCard>
    </div>
  );
}

type Lane = { direction: AssemblyRideDirection; posted: boolean; verification: AssemblyVerification | undefined };

const PENDING_LABEL = '인증 상태 보기';

/** 인증 화면으로 갈 일이 있을 때의 버튼 이름 — 할 일이 급한 쪽(거절 → 신청 → 대기)을 먼저 말한다. */
function verifyLabel(lanes: Lane[]): string | null {
  if (lanes.some(({ verification }) => verification?.status === 'REJECTED')) return '인증 다시 신청';
  if (lanes.every(({ verification }) => verification === undefined)) return '택시팟 올리기';
  if (lanes.some(({ verification }) => verification?.status === 'PENDING')) return PENDING_LABEL;
  if (lanes.some(({ verification }) => verification === undefined)) return '다른 방향 인증하기';
  return null;
}

function laneState({ posted, verification }: Lane): string {
  if (posted) return '글을 올렸어요';
  switch (verification?.status) {
    case 'PENDING':
      return '승인을 기다리고 있어요';
    case 'REJECTED':
      return verification.rejectReason ? `거절됐어요. 사유: ${verification.rejectReason}` : '거절됐어요';
    case 'APPROVED':
      return '글을 올릴 수 있어요';
    default:
      return '아직 인증하지 않았어요';
  }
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
