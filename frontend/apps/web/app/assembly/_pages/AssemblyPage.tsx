'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { useAssemblyQuery } from '@duing/hooks';
import type { AssemblyPrepaid, AssemblyPublic, AssemblySponsorship } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { Accordion } from '@/components/Accordion';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { AssemblyHero } from '../_components/AssemblyHero';
import { QueryErrorNotice } from '../_components/QueryErrorNotice';
import { QuorumCard } from '../_components/QuorumCard';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import {
  formatAssemblyDateTime,
  formatCount,
  hasSponsorship,
  TO_BE_ANNOUNCED,
} from '../_lib/assemblyView';

const SUMMARY_LINK_CLASS =
  'card flex min-h-11 flex-col gap-1.5 p-4 transition hover:shadow-2 md:p-6';

export function AssemblyPage() {
  const assemblyQuery = useAssemblyQuery();
  const assembly = assemblyQuery.data;

  return (
    <main className="mx-auto max-w-layout px-4 pb-16 sm:px-6 md:px-10 md:pb-24">
      <AssemblyHero info={assembly?.info} isLoading={assemblyQuery.isPending} />
      {assembly ? (
        <AssemblyContent assembly={assembly} isStale={assemblyQuery.isError} />
      ) : assemblyQuery.isError ? (
        <QueryErrorNotice
          message="총회 정보를 불러오지 못했어요."
          onRetry={() => void assemblyQuery.refetch()}
        />
      ) : (
        <ListRowsSkeleton rows={3} rowClassName="h-[150px]" label="총회 현황 불러오는 중" />
      )}
    </main>
  );
}

function AssemblyContent({ assembly, isStale }: { assembly: AssemblyPublic; isStale: boolean }) {
  const { info, quorum, sponsorship, prepaids, notices, faqs } = assembly;
  const showSponsorship = hasSponsorship(sponsorship);
  const benefitHref = prepaids.length > 0 ? '#prepaid' : showSponsorship ? '#sponsorship' : null;
  const benefitLines = [
    prepaids.length > 0 && `선결제 ${formatCount(prepaids.length)}건`,
    sponsorship.currentAmount > 0 && `후원 ${formatCount(sponsorship.currentAmount)}원`,
  ].filter((line) => line !== false);
  const benefitSummary = (
    <>
      <h2 className="text-[16px] md:text-[17px]">선결제·후원</h2>
      <p className="text-[13.5px] tabular-nums text-charcoal-2">
        {benefitHref === null ? TO_BE_ANNOUNCED : benefitLines.join(' · ') || '자세히 보기'}
      </p>
    </>
  );

  return (
    <>
      <div className="grid gap-3 md:grid-cols-[1.6fr_1fr] md:gap-5">
        <QuorumCard quorum={quorum} isStale={isStale} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-1 md:gap-5">
          <Link href={toRoute('/assembly/taxi')} className={SUMMARY_LINK_CLASS}>
            <h2 className="text-[16px] md:text-[17px]">택시팟</h2>
            <p className="break-keep text-[13.5px] text-charcoal-2">졸업생이 재학생의 교통비를 후원해요</p>
          </Link>
          {benefitHref === null ? (
            <div className="card flex flex-col gap-1.5 p-4 md:p-6">{benefitSummary}</div>
          ) : (
            <a href={benefitHref} className={SUMMARY_LINK_CLASS}>
              {benefitSummary}
            </a>
          )}
        </div>
      </div>

      <Section id="agenda" title="상정 안건">
        {info.agenda.length > 0 ? (
          <ol className="card divide-y divide-line px-5">
            {info.agenda.map((agendaItem, index) => (
              <li key={`${index}-${agendaItem}`} className="flex gap-4 py-4 text-[15px]">
                <span className="shrink-0 font-bold tabular-nums text-ink">{index + 1}</span>
                <span className={cn('min-w-0 text-ink-deep', PLAIN_TEXT_CLASS)}>{agendaItem}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="card p-5 text-[15px] text-charcoal-2">{TO_BE_ANNOUNCED}</p>
        )}
      </Section>

      <Section id="guide" title="참석 안내">
        <dl className="card divide-y divide-line px-5">
          <GuideRow label="참석 대상" value={info.eligibility} />
          <GuideRow
            label="개회 정족수"
            value={quorum.target ? `${formatCount(quorum.target)}명` : null}
          />
          <GuideRow
            label="입장 시작"
            value={info.entryStartsAt && formatAssemblyDateTime(info.entryStartsAt)}
          />
          <GuideRow label="입장 안내" value={info.entryGuide} />
        </dl>
      </Section>

      {prepaids.length > 0 && (
        <Section id="prepaid" title="선결제">
          <ul className="grid gap-3 md:grid-cols-2 md:gap-5">
            {prepaids.map((prepaid) => (
              <PrepaidCard key={prepaid.id} prepaid={prepaid} />
            ))}
          </ul>
        </Section>
      )}

      {showSponsorship && (
        <Section id="sponsorship" title="후원">
          <SponsorshipCard sponsorship={sponsorship} />
        </Section>
      )}

      {notices.length > 0 && (
        <Section id="notices" title="공지">
          <ul className="card divide-y divide-line px-5">
            {notices.map((notice) => (
              <li key={notice.id} className="py-5">
                <h3 className={cn('type-card-title text-[16px]', PLAIN_TEXT_CLASS)}>{notice.title}</h3>
                <p className="mt-1 text-[12.5px] tabular-nums text-charcoal-3">
                  {formatAssemblyDateTime(notice.createdAt)}
                </p>
                <p className={cn('mt-3 text-[15px] leading-[1.65] text-charcoal-2', PLAIN_TEXT_CLASS)}>
                  {notice.body}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {faqs.length > 0 && (
        <Section id="faq" title="자주 묻는 질문">
          <Accordion
            items={faqs.map((faq) => ({ id: faq.id, question: faq.title, answer: faq.body }))}
          />
        </Section>
      )}
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 pt-11 md:pt-16">
      <h2 id={`${id}-title`} className="mb-4 text-[20px] md:mb-6 md:text-[28px]">
        {title}
      </h2>
      {children}
    </section>
  );
}

function GuideRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="grid gap-1 py-4 text-[15px] md:grid-cols-[140px_1fr] md:gap-4">
      <dt className="text-charcoal-3">{label}</dt>
      <dd className={cn('min-w-0 text-ink-deep', PLAIN_TEXT_CLASS)}>{value ?? TO_BE_ANNOUNCED}</dd>
    </div>
  );
}

function PrepaidCard({ prepaid }: { prepaid: AssemblyPrepaid }) {
  const soldOut = prepaid.remainingQuantity <= 0;
  return (
    <li className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 className="type-card-title text-[17px]">{prepaid.store}</h3>
          <p className="mt-1 text-[14px] text-charcoal-2">{prepaid.item}</p>
        </div>
        {soldOut ? (
          <span className="pill shrink-0 bg-paper text-charcoal-2 ring-1 ring-inset ring-line">소진</span>
        ) : (
          <p className="shrink-0 text-right tabular-nums text-charcoal-3">
            <span className="block text-[12.5px]">남은 수량</span>
            <strong className="text-[20px] font-bold text-ink-deep">
              {formatCount(prepaid.remainingQuantity)}
            </strong>
            <span className="text-[13.5px]"> / {formatCount(prepaid.totalQuantity)}</span>
          </p>
        )}
      </div>
      {prepaid.usageGuide && (
        <p className={cn('mt-3 text-[14px] text-charcoal-2', PLAIN_TEXT_CLASS)}>{prepaid.usageGuide}</p>
      )}
    </li>
  );
}

function SponsorshipCard({ sponsorship }: { sponsorship: AssemblySponsorship }) {
  const { title, body, currentAmount, targetAmount, sponsorCount, updatedAt } = sponsorship;
  return (
    <div className="card p-5">
      {title && <h3 className={cn('type-card-title text-[17px]', PLAIN_TEXT_CLASS)}>{title}</h3>}
      {(currentAmount > 0 || targetAmount !== null) && (
        <p className="mt-2 tabular-nums text-charcoal-2">
          <strong className="text-[24px] font-bold tracking-tightest text-ink-deep">
            {formatCount(currentAmount)}원
          </strong>
          {targetAmount !== null && (
            <span className="ml-1.5 text-[14px]">/ 목표 {formatCount(targetAmount)}원</span>
          )}
        </p>
      )}
      {sponsorCount !== null && (
        <p className="mt-1 text-[14px] tabular-nums text-charcoal-2">후원 참여 {formatCount(sponsorCount)}</p>
      )}
      {body && (
        <p className={cn('mt-3 text-[15px] leading-[1.65] text-charcoal-2', PLAIN_TEXT_CLASS)}>{body}</p>
      )}
      {updatedAt && (
        <p className="mt-3 text-[12.5px] tabular-nums text-charcoal-3">
          {formatAssemblyDateTime(updatedAt)} 업데이트
        </p>
      )}
    </div>
  );
}
