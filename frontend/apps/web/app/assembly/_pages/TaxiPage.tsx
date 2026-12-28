'use client';

import { useState } from 'react';

import {
  useAssemblyVerificationQuery,
  useMyTaxiPotQuery,
  useSponsoredTaxiPotQuery,
  useTaxiPotListQuery,
} from '@duing/hooks';
import { parseKstInstant } from '@duing/hooks/datetime';
import type { MyTaxiPot, TaxiPot, TaxiPotSort } from '@duing/types';

import { runAfterOverlayTraversal } from '@/app/apply/[recruitmentId]/_lib/afterOverlayTraversal';
import { hasPendingSelfTraversal } from '@/app/_lib/backDismiss';
import { cn } from '@/app/_lib/cn';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { AssemblyBackLink } from '../_components/AssemblyBackLink';
import { MyTaxiPotCard, SPONSORED_TAXI_POT_HEADING_ID } from '../_components/MyTaxiPotCard';
import { QueryErrorNotice, StaleNotice } from '../_components/QueryErrorNotice';
import { SponsorDialog } from '../_components/SponsorDialog';
import { TaxiPathCards } from '../_components/TaxiPathCards';
import { TaxiPotForm } from '../_components/TaxiPotForm';
import { TaxiPotRoute } from '../_components/TaxiPotRoute';
import { TAXI_MONEY_NOTICE } from '../_lib/assemblyUi';

const SORT_OPTIONS: ReadonlyArray<{ value: TaxiPotSort; label: string }> = [
  { value: 'DEPARTURE', label: '출발 임박순' },
  { value: 'LATEST', label: '최신순' },
];

/** 마지막 조회 시각과 견준다 — 폴링마다 다시 판정된다. 출발이 지난 택시팟은 새로 올리기·후원을 막지 않는다. */
function isDeparted(taxiPot: MyTaxiPot | null, checkedAt: number): boolean {
  return taxiPot !== null && parseKstInstant(taxiPot.departAt).getTime() <= checkedAt;
}

export function TaxiPage() {
  const [sort, setSort] = useState<TaxiPotSort>('DEPARTURE');
  const [formOpen, setFormOpen] = useState(false);
  // 닫히는 동안에도 내용이 남도록 대상과 열림을 나눠 둔다.
  const [sponsorTarget, setSponsorTarget] = useState<TaxiPot | null>(null);
  const [sponsorOpen, setSponsorOpen] = useState(false);
  const [sponsorSession, setSponsorSession] = useState(0);

  const verificationQuery = useAssemblyVerificationQuery();
  const isApproved = verificationQuery.data?.status === 'APPROVED';
  const myTaxiPotQuery = useMyTaxiPotQuery({ enabled: isApproved });
  // 승인이 취소되면 조회가 꺼져도 캐시가 남는다 — 승인 상태일 때만 본다.
  const myTaxiPot = isApproved ? (myTaxiPotQuery.data ?? null) : null;
  const myTaxiPotDeparted = isDeparted(myTaxiPot, myTaxiPotQuery.dataUpdatedAt);
  const hasActiveTaxiPot = myTaxiPot !== null && !myTaxiPotDeparted;
  // 올린 택시팟이 있는지 확인한 뒤에만(undefined = 아직 모름) 올리기를 연다 — 한 번에 하나만 올릴 수 있다.
  const canCreate = isApproved && myTaxiPotQuery.data !== undefined && !hasActiveTaxiPot;

  const sponsoredQuery = useSponsoredTaxiPotQuery();
  const sponsoredTaxiPot = sponsoredQuery.data ?? null;
  const sponsoredDeparted = isDeparted(sponsoredTaxiPot, sponsoredQuery.dataUpdatedAt);
  // 후원 중인지 확인하지 못해도 막지 않는다 — 한 명당 한 건은 서버가 409 로 알려 준다.
  const canSponsor = sponsoredTaxiPot === null || sponsoredDeparted;

  const listQuery = useTaxiPotListQuery(sort);

  const openSponsor = (taxiPot: TaxiPot) => {
    setSponsorSession((session) => session + 1);
    setSponsorTarget(taxiPot);
    setSponsorOpen(true);
  };
  // 매칭된 뒤 창을 닫으면 맨 위 '내가 후원한 택시팟'으로 데려간다 — 오픈채팅 버튼을 목록 아래에서 찾지 않게 한다.
  // 창이 닫히며 되돌리는 히스토리의 스크롤 복원이 늦게 오므로 그 뒤에 올린다.
  const showSponsoredCard = (event: Event) => {
    if (sponsorTarget === null || sponsoredTaxiPot?.id !== sponsorTarget.id) return;
    event.preventDefault();
    document.getElementById(SPONSORED_TAXI_POT_HEADING_ID)?.focus({ preventScroll: true });
    runAfterOverlayTraversal(() => window.scrollTo({ top: 0 }), !hasPendingSelfTraversal());
  };

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-2 sm:px-6 md:pb-24 md:pt-6">
      <AssemblyBackLink href="/assembly" label="학생총회" />
      <h1 className="mt-1 text-[28px] md:text-[40px]">택시팟</h1>
      <p className="mt-2.5 break-keep text-[15px] font-semibold text-ink-deep md:text-[17px]">
        재학생의 귀갓길 택시비를 졸업생이 1:1로 후원해요.
      </p>
      <p className="mt-1.5 break-keep text-[13px] text-charcoal-3">{TAXI_MONEY_NOTICE}</p>

      <div className="mt-5 space-y-3">
        {verificationQuery.isError && verificationQuery.data === undefined && (
          <QueryErrorNotice
            message="인증 상태를 확인하지 못했어요."
            onRetry={() => void verificationQuery.refetch()}
          />
        )}
        {isApproved && myTaxiPotQuery.isError && myTaxiPotQuery.data === undefined && (
          <QueryErrorNotice
            message="내가 올린 택시팟을 불러오지 못했어요."
            onRetry={() => void myTaxiPotQuery.refetch()}
          />
        )}
        {sponsoredQuery.isError && sponsoredQuery.data === undefined && (
          <QueryErrorNotice
            message="내가 후원한 택시팟을 불러오지 못했어요."
            onRetry={() => void sponsoredQuery.refetch()}
          />
        )}
        {sponsoredTaxiPot && (
          <MyTaxiPotCard
            key={`sponsored-${sponsoredTaxiPot.id}`}
            taxiPot={sponsoredTaxiPot}
            hasDeparted={sponsoredDeparted}
          />
        )}
        {myTaxiPot && (
          <MyTaxiPotCard key={`created-${myTaxiPot.id}`} taxiPot={myTaxiPot} hasDeparted={myTaxiPotDeparted} />
        )}
        {formOpen && canCreate ? (
          <TaxiPotForm onClose={() => setFormOpen(false)} />
        ) : (
          <TaxiPathCards
            verification={verificationQuery.data}
            showStudentPath={!hasActiveTaxiPot}
            showAlumniPath={canSponsor}
            canCreate={canCreate}
            onCreate={() => setFormOpen(true)}
          />
        )}
      </div>

      <section id="taxi-list" aria-labelledby="taxi-list-title" className="scroll-mt-4 pt-9">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="taxi-list-title" className="text-[20px]">
            택시팟 목록
          </h2>
          <div role="group" aria-label="정렬" className="flex gap-1">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={sort === option.value}
                onClick={() => setSort(option.value)}
                className={cn(
                  'min-h-11 rounded-md px-3 text-[13.5px] font-semibold transition-colors',
                  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink',
                  sort === option.value ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-graysoft',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {listQuery.data ? (
          <>
            {listQuery.isError && <StaleNotice />}
            {listQuery.data.length === 0 ? (
              <p className="card p-6 text-center text-[14px] text-charcoal-2">아직 올라온 택시팟이 없어요.</p>
            ) : (
              <ul className="space-y-3">
                {listQuery.data.map((taxiPot) => (
                  <li key={taxiPot.id} className="card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <TaxiPotRoute taxiPot={taxiPot} />
                      </div>
                      <span
                        className={cn(
                          'pill shrink-0',
                          taxiPot.status === 'MATCHED' && 'bg-paper text-charcoal-2 ring-1 ring-inset ring-line',
                        )}
                      >
                        {taxiPot.status === 'MATCHED' ? '매칭 완료' : '후원 기다리는 중'}
                      </span>
                    </div>
                    {myTaxiPot?.id === taxiPot.id ? (
                      <p className="mt-3 text-[13.5px] font-semibold text-ink">내가 올린 글이에요.</p>
                    ) : sponsoredTaxiPot?.id === taxiPot.id ? (
                      <p className="mt-3 text-[13.5px] font-semibold text-ink">내가 후원한 글이에요.</p>
                    ) : (
                      canSponsor &&
                      taxiPot.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => openSponsor(taxiPot)}
                          aria-label={`${taxiPot.origin}에서 ${taxiPot.destination} 택시팟 후원하기`}
                          className="btn btn-primary mt-4 min-h-11 w-full"
                        >
                          후원하기
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : listQuery.isError ? (
          <QueryErrorNotice
            message="택시팟 목록을 불러오지 못했어요."
            onRetry={() => void listQuery.refetch()}
          />
        ) : (
          <ListRowsSkeleton rows={3} rowClassName="h-[120px]" label="택시팟 목록 불러오는 중" />
        )}
      </section>

      {sponsorTarget && (
        // 열 때마다 새로 그려 앞서 적은 이름·연락처와 오류가 남지 않게 한다.
        <SponsorDialog
          key={sponsorSession}
          taxiPot={sponsorTarget}
          sponsoredTaxiPot={sponsoredTaxiPot}
          open={sponsorOpen}
          onClose={() => setSponsorOpen(false)}
          onCloseAutoFocus={showSponsoredCard}
        />
      )}
    </main>
  );
}
