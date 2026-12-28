'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { useAssemblyQuery } from '@duing/hooks';
import type { AssemblyPrepaid, AssemblyPublic, AssemblySponsorship } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { Accordion } from '@/components/Accordion';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { AgendaVoteResult } from '../_components/AgendaVoteResult';
import { AssemblyHero } from '../_components/AssemblyHero';
import { AssemblyProgress } from '../_components/AssemblyProgress';
import { QueryErrorNotice } from '../_components/QueryErrorNotice';
import { parseAgendaItem } from '../_lib/agendaVote';
import {
  assemblySteps,
  assemblyTimeline,
  fullTextTitle,
  isAssemblyClosed,
  isAssemblyOpened,
  isFullTextNotice,
  OPENED_NOTICE_TITLE,
} from '../_lib/assemblyProgress';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import {
  formatAssemblyDateTime,
  formatCount,
  hasSponsorship,
  liveStreamHref,
  noticeTime,
  QUORUM_REACHED_NOTICE_TITLE,
  TO_BE_ANNOUNCED,
} from '../_lib/assemblyView';
import { isFinishedDonation } from '../_lib/donationView';

const SUMMARY_LINK_CLASS =
  'card flex min-h-11 flex-col gap-1.5 p-4 transition hover:shadow-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink md:p-6';

export function AssemblyPage() {
  const assemblyQuery = useAssemblyQuery();
  const assembly = assemblyQuery.data;
  const notices = assembly?.notices ?? [];
  const isOpened = isAssemblyOpened(assembly?.info.agenda ?? [], notices);

  return (
    <main className="pb-16 md:pb-24">
      <AssemblyHero
        info={assembly?.info}
        quorum={assembly?.quorum}
        liveHref={liveStreamHref(notices)}
        phase={isAssemblyClosed(notices) ? 'CLOSED' : isOpened ? 'OPENED' : 'BEFORE_OPENING'}
        reachedTime={noticeTime(notices, QUORUM_REACHED_NOTICE_TITLE)}
        openedTime={noticeTime(notices, OPENED_NOTICE_TITLE)}
        isLoading={assemblyQuery.isPending}
        isStale={assemblyQuery.isError}
      />
      <div className="mx-auto max-w-layout px-4 pt-4 sm:px-6 md:px-10 md:pt-6">
        {assembly ? (
          <AssemblyContent assembly={assembly} />
        ) : assemblyQuery.isError ? (
          <QueryErrorNotice
            message="총회 정보를 불러오지 못했어요."
            onRetry={() => void assemblyQuery.refetch()}
          />
        ) : (
          <ListRowsSkeleton rows={2} rowClassName="h-[120px]" label="총회 안내 불러오는 중" />
        )}
      </div>
    </main>
  );
}

function AssemblyContent({ assembly }: { assembly: AssemblyPublic }) {
  const { info, quorum, sponsorship, prepaids, faqs, donations } = assembly;
  const fullTexts = assembly.notices.filter(isFullTextNotice);
  const notices = assembly.notices.filter((notice) => !isFullTextNotice(notice));
  const isClosed = isAssemblyClosed(notices);
  const showSponsorship = hasSponsorship(sponsorship);
  const openDonationCount = donations.filter((donation) => !isFinishedDonation(donation)).length;

  return (
    <>
      {isClosed && (
        <Link
          href={toRoute('/assembly/taxi')}
          className={cn(SUMMARY_LINK_CLASS, 'mb-3 bg-ink hover:bg-ink-deep md:mb-5')}
        >
          <h2 className="text-[17px] !text-cream md:text-[20px]">집으로 가는 길 택시팟</h2>
          <p className="break-keep text-[13.5px] text-cream md:text-[15px]">
            집에 가는 교통비도 졸업생이 후원해요. 영수증을 꼭 챙겨 주세요.
          </p>
        </Link>
      )}
      <AssemblyProgress
        steps={assemblySteps(info.agenda, notices, quorum)}
        records={assemblyTimeline(info.agenda, notices)}
      />
      <div className="mt-3 grid grid-cols-2 gap-3 md:mt-5 md:gap-5">
        <Link href={toRoute('/assembly/taxi')} className={SUMMARY_LINK_CLASS}>
          <h2 className="text-[17px] md:text-[20px]">택시팟</h2>
          <p className="break-keep text-[13.5px] text-charcoal-2 md:text-[15px]">
            졸업생이 재학생의 교통비를 후원해요
          </p>
        </Link>
        <Link href={toRoute('/assembly/sponsors')} className={SUMMARY_LINK_CLASS}>
          <h2 className="text-[17px] md:text-[20px]">후원 안내</h2>
          <p className="break-keep text-[13.5px] tabular-nums text-charcoal-2 md:text-[15px]">
            {openDonationCount > 0
              ? `졸업생·동문의 후원 ${formatCount(openDonationCount)}건`
              : '졸업생·동문의 후원을 모았어요'}
          </p>
        </Link>
      </div>

      <Section id="agenda" title="상정 안건">
        {info.agenda.length > 0 ? (
          <ol className="card divide-y divide-line px-5">
            {info.agenda.map((agendaItem, index) => {
              const { title, vote } = parseAgendaItem(agendaItem);
              return (
                <li key={`${index}-${title}`} className="flex gap-4 py-4 text-[15px]">
                  <span className="shrink-0 font-bold tabular-nums text-ink">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-ink-deep', PLAIN_TEXT_CLASS)}>{title}</p>
                    {vote && <AgendaVoteResult vote={vote} />}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="card p-5 text-[15px] text-charcoal-2">{TO_BE_ANNOUNCED}</p>
        )}
      </Section>

      {fullTexts.length > 0 && (
        <Section id="full-text" title="선언문·결의문">
          <div className="card divide-y divide-line px-5">
            {fullTexts.map((fullText) => (
              <details key={fullText.id} className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
                  <span className={cn('min-w-0 text-[16px] font-bold text-ink-deep', PLAIN_TEXT_CLASS)}>
                    {fullTextTitle(fullText)}
                  </span>
                  <span aria-hidden className="shrink-0 text-[13.5px] font-semibold text-ink">
                    <span className="group-open:hidden">전문 보기</span>
                    <span className="hidden group-open:inline">접기</span>
                  </span>
                </summary>
                <p className={cn('pb-6 text-[15px] leading-[1.75] text-charcoal', PLAIN_TEXT_CLASS)}>
                  {fullText.body}
                </p>
              </details>
            ))}
          </div>
        </Section>
      )}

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
