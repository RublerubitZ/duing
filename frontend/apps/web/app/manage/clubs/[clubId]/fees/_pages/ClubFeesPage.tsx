'use client';

import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import { useClubBankMatchingStatusQuery, useClubFeeAccountQuery } from '@duing/hooks';
import type { FeeStatus } from '@duing/types';

import { RetryButton } from '@/app/_components/RetryButton';
import { cn } from '@/app/_lib/cn';
import { bankLabel } from '@/app/_lib/feeLabels';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';

import { FEE_TABS, type FeeTab } from '../_lib/feeTabs';
import { BankReviewQueue } from '../_components/BankReviewQueue';
import { BankSyncDialog } from '../_components/BankSyncDialog';
import { BillList } from '../_components/BillList';
import { CashbookPanel } from '../_components/CashbookPanel';
import { CreatePolicyDialog } from '../_components/CreatePolicyDialog';
import { FeeAccountSection } from '../_components/FeeAccountSection';
import { FeeSummaryCards } from '../_components/FeeSummaryCards';
import { GenerateBillsDialog } from '../_components/GenerateBillsDialog';
import { PolicyList } from '../_components/PolicyList';
import { LoadingGate } from '@/components/loading/LoadingGate';

type ClubFeesPageProps = {
  clubId: number;
  /** 주소 `?tab=` 로 고른 처음 탭(fees/page.tsx). 없으면 정책 탭. */
  initialTab?: FeeTab;
  /** 청구 탭 목록의 처음 상태 필터(`?status=`). 없으면 전체. */
  initialBillStatus?: FeeStatus | '';
};

export function ClubFeesPage({ clubId, initialTab = 'policy', initialBillStatus = '' }: ClubFeesPageProps) {
  const [activeTab, setActiveTab] = useState<FeeTab>(initialTab);
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isGenerateOpen, setGenerateOpen] = useState(false);
  // 정책·청구·계좌·장부 탭 안에는 제목이 없다 — 목록 다시 시도가 성공하거나(#1776) 확인 창이 요청을 보내 누른 버튼이 사라지면 가장 가까운 제목인 화면 제목으로 포커스를 옮긴다.
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-10 max-md:space-y-4 max-md:px-4 max-md:pb-8 max-md:!pt-2">
      <header>
        <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none max-md:sr-only">
          회비 관리
        </h1>
        <p className="mt-1 text-sm text-charcoal-2 max-md:hidden">
          회비 정책을 만들고, 부원에게 청구서를 발행해요.
        </p>
      </header>

      <div role="tablist" aria-label="회비 관리 탭" className="flex gap-1 max-md:!mt-0 max-md:gap-0 max-md:border-b max-md:border-line">
        {FEE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`fee-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`fee-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors max-md:-mb-px max-md:min-h-11 max-md:flex-1 max-md:px-0',
              activeTab === tab.id
                ? 'border-ink text-ink'
                : 'border-transparent text-charcoal-3 hover:text-charcoal-2',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'policy' && (
        <section
          id="fee-panel-policy"
          role="tabpanel"
          aria-labelledby="fee-tab-policy"
          className="space-y-4"
        >
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-deep max-md:min-h-11"
            >
              정책 추가
            </button>
          </div>

          <PolicyList clubId={clubId} headingRef={headingRef} />

          {isCreateOpen && (
            <CreatePolicyDialog clubId={clubId} onClose={() => setCreateOpen(false)} />
          )}
        </section>
      )}

      {activeTab === 'bill' && (
        <section
          id="fee-panel-bill"
          role="tabpanel"
          aria-labelledby="fee-tab-bill"
          className="space-y-4"
        >
          <FeeSummaryCards clubId={clubId} headingRef={headingRef} />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-deep max-md:min-h-11"
            >
              청구 발행
            </button>
          </div>

          <BillList clubId={clubId} initialStatusFilter={initialBillStatus} headingRef={headingRef} />

          {isGenerateOpen && (
            <GenerateBillsDialog clubId={clubId} onClose={() => setGenerateOpen(false)} />
          )}
        </section>
      )}

      {activeTab === 'account' && (
        <section
          id="fee-panel-account"
          role="tabpanel"
          aria-labelledby="fee-tab-account"
          className="space-y-4"
        >
          <FeeAccountSection clubId={clubId} headingRef={headingRef} />
        </section>
      )}

      {activeTab === 'bank' && (
        <section
          id="fee-panel-bank"
          role="tabpanel"
          aria-labelledby="fee-tab-bank"
          className="space-y-4"
        >
          <BankTabPanel clubId={clubId} headingRef={headingRef} />
        </section>
      )}

      {activeTab === 'cashbook' && (
        <section
          id="fee-panel-cashbook"
          role="tabpanel"
          aria-labelledby="fee-tab-cashbook"
          className="space-y-4"
        >
          <CashbookPanel clubId={clubId} headingRef={headingRef} />
        </section>
      )}
    </div>
  );
}

type BankTabPanelProps = {
  clubId: number;
  /** 자동매칭 상태 안내에는 제목이 없다 — 다시 시도가 성공하면 포커스를 받을 화면 제목. */
  headingRef: RefObject<HTMLHeadingElement | null>;
};

// 거래 탭에서 동기화 버튼 대신 보여주는 안내 카드(로딩·오류·미사용 상태 공용).
function BankTabNotice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-graysoft px-6 py-12 text-center">
      {children}
    </div>
  );
}

// 거래 탭 본문. BANK 자동매칭 사용 가능 여부를 먼저 조회해, 미사용 동아리는 동기화를 눌러보기 전에
// 안내 카드만 노출하고 동기화 버튼·검토 큐는 숨긴다. fee_account 가 등록돼 있으면 동기화 모달에 그 은행 라벨을 넘긴다.
function BankTabPanel({ clubId, headingRef }: BankTabPanelProps) {
  const [isSyncOpen, setSyncOpen] = useState(false);
  const statusFailureId = useId();
  const matchingStatusQuery = useClubBankMatchingStatusQuery(clubId);
  const statusFailure = useLoadFailure(withoutStaleData(matchingStatusQuery), headingRef);
  const { data: feeAccount, isPending: isFeeAccountPending } = useClubFeeAccountQuery(clubId);

  // 사용 가능 여부가 확정되기 전에는 동기화 버튼을 노출하지 않는다 — 미연동인데 잠깐 버튼이 보였다 사라지는 깜빡임 방지.
  if (!statusFailure.isShown && matchingStatusQuery.isPending) {
    return (
      <BankTabNotice>
        <LoadingGate label="자동매칭 상태 확인 중" className="min-h-0" />
      </BankTabNotice>
    );
  }

  // 조회 실패 시에는 미사용으로 단정하지 않는다 — 정상 연동 동아리가 일시 오류로 "미사용" 안내를 받지 않도록
  // 별도 오류 안내를 보여준다(동기화 버튼은 여전히 숨긴다).
  if (statusFailure.isShown) {
    return (
      <BankTabNotice>
        <p id={statusFailureId} className="text-sm text-charcoal-2">
          BANK 자동매칭 사용 가능 여부를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
        </p>
        <RetryButton onRetry={statusFailure.retry} isRetrying={statusFailure.isRetrying} describedBy={statusFailureId} className="mt-3" />
      </BankTabNotice>
    );
  }

  // 미사용(enabled=false) 동아리는 동기화를 누르기 전에 안내 카드만 노출한다.
  if (!matchingStatusQuery.data?.enabled) {
    return (
      <BankTabNotice>
        <p className="text-sm text-charcoal-2">
          이 동아리는 BANK 자동매칭을 사용하지 않습니다. (총동연 등록 필요)
        </p>
      </BankTabNotice>
    );
  }

  // 계좌가 없거나(null) 불러오는 중·불러오지 못했으면 은행 라벨을 알 수 없다 — 동기화 모달은 빈 상태에서도 열 수 있으나
  // 라벨 자리에는 안내 문구를 보여준다.
  let syncBankLabel = '회비 계좌를 확인하지 못했어요';
  if (feeAccount) syncBankLabel = bankLabel(feeAccount.bank);
  else if (feeAccount === null) syncBankLabel = '등록된 회비 계좌 없음';
  else if (isFeeAccountPending) syncBankLabel = '회비 계좌 불러오는 중';

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setSyncOpen(true)}
          className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-ink-deep max-md:min-h-11"
        >
          거래내역 동기화
        </button>
      </div>

      <BankReviewQueue clubId={clubId} />

      {isSyncOpen && (
        <BankSyncDialog
          clubId={clubId}
          bankLabel={syncBankLabel}
          onClose={() => setSyncOpen(false)}
        />
      )}
    </div>
  );
}
