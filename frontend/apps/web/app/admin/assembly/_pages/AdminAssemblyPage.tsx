'use client';

import { useState } from 'react';
import { useAdminAssemblyQuery } from '@duing/hooks';

import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ErrorState } from '@/app/admin/_components/ErrorState';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DonationPanel } from '../_components/DonationPanel';
import { InfoPanel } from '../_components/InfoPanel';
import { PostsPanel } from '../_components/PostsPanel';
import { PrepaidPanel } from '../_components/PrepaidPanel';
import { QuorumPanel } from '../_components/QuorumPanel';
import { SponsorshipPanel } from '../_components/SponsorshipPanel';
import { TaxiPotPanel } from '../_components/TaxiPotPanel';
import { VerificationPanel } from '../_components/VerificationPanel';

const TABS = [
  { value: 'quorum', label: '현황' },
  { value: 'info', label: '안내' },
  { value: 'donations', label: '후원 목록' },
  { value: 'support', label: '선결제·금액' },
  { value: 'posts', label: '공지·FAQ' },
  { value: 'verifications', label: '재학생 인증' },
  { value: 'taxi', label: '택시팟' },
] as const;

export function AdminAssemblyPage() {
  const [activeTab, setActiveTab] = useState('quorum');
  const { data: assembly, isError, error, refetch } = useAdminAssemblyQuery();

  return (
    <main className="mx-auto max-w-layout px-4 py-10 sm:px-6 md:px-10">
      <h1 className="text-[22px] font-bold text-ink">학생총회</h1>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-3 max-w-3xl">
        <div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList aria-label="학생총회 관리" className="w-max gap-5 md:gap-7">
            {TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="min-w-11 whitespace-nowrap">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {assembly && isError && (
          <div className="mb-5">
            <ErrorState
              variant="inline"
              message="최신 값을 확인하지 못했어요."
              onRetry={() => void refetch()}
            />
          </div>
        )}

        {/* 인증·택시팟은 따로 불러오므로 안내 조회가 실패해도 쓸 수 있다. */}
        <TabsContent value="verifications">
          <VerificationPanel />
        </TabsContent>
        <TabsContent value="taxi">
          <TaxiPotPanel />
        </TabsContent>

        {/* 입력이 있는 탭은 떼지 않고 숨기기만 한다 — 다른 탭을 보고 와도 작성 중인 내용이 남는다. */}
        {(['quorum', 'info', 'donations', 'support', 'posts'] as const).map((value) => (
          <TabsContent
            key={value}
            value={value}
            forceMount
            hidden={value !== activeTab}
            className="space-y-5"
          >
            {!assembly ? (
              isError ? (
                <ErrorState
                  message={extractErrorMessage(error) ?? '총회 정보를 불러오지 못했어요.'}
                  onRetry={() => void refetch()}
                />
              ) : (
                <LoadingGate className="min-h-0 py-16" label="총회 정보 불러오는 중" />
              )
            ) : value === 'quorum' ? (
              <QuorumPanel assembly={assembly} />
            ) : value === 'info' ? (
              <InfoPanel info={assembly.info} attendeeCount={assembly.quorum.current} />
            ) : value === 'donations' ? (
              <DonationPanel donations={assembly.donations} />
            ) : value === 'support' ? (
              <>
                <PrepaidPanel prepaids={assembly.prepaids} />
                <SponsorshipPanel sponsorship={assembly.sponsorship} />
              </>
            ) : (
              <>
                <PostsPanel type="NOTICE" posts={assembly.notices} />
                <PostsPanel type="FAQ" posts={assembly.faqs} />
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}
