import { useRef } from 'react';
import Link from 'next/link';

import { formatDateKst } from '@duing/hooks/datetime';
import type { FederationInquirySummary } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { ArrowRight } from '@/components/duing/Icon';
import {
  INQUIRY_STATUS_BADGE_CLASS,
  INQUIRY_STATUS_LABEL,
} from '@/app/_lib/federationInquiryLabels';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

import { SectionHeader } from './SectionHeader';

type Props = {
  inquiries: FederationInquirySummary[];
  totalCount: number;
  /** 조회 중 — 빈 상태 대신 스켈레톤(정적 HTML·조회 전에 거짓 "없어요"를 그리지 않는다, #1500). */
  isPending?: boolean;
  /** 첫 조회가 실패해 받은 목록이 없을 때만 넘긴다(실패 뒤 다시 받는 중에도) — 있으면 빈 안내 대신 실패 안내와 다시 시도(#1579). */
  onRetry?: () => void;
  /** 실패 뒤 다시 받는 중 — 실패 안내를 그대로 두고 다시 시도 버튼만 잠근다(누른 버튼의 포커스가 남게, #1756). onRetry 와 함께 넘긴다. */
  isRetrying?: boolean;
};

export function SectionInquiries({ inquiries, totalCount, isPending = false, onRetry, isRetrying = false }: Props) {
  // 다시 시도가 성공하면 누른 버튼이 실패 안내와 함께 사라진다 — 포커스를 이 섹션 제목으로 옮긴다(#1776).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRetry = useRetrySuccessFocus(headingRef, !isPending && onRetry !== undefined, isRetrying);

  return (
    <section
      data-section="inquiries"
      id="sec-inquiries"
      className="pt-6 pb-6 md:pt-8 scroll-mt-[60px]"
    >
      <div className="max-w-layout mx-auto px-4 sm:px-6 md:px-10">
        <SectionHeader
          headingRef={headingRef}
          title={isPending || onRetry ? '내 문의' : `내 문의 · ${totalCount}`}
          hint="총동아리연합회에 남긴 1:1 문의 내역입니다."
          extra={
            <Link
              href={toRoute('/me/inquiries')}
              className="tap-44 text-[13px] font-semibold text-ink hover:underline"
            >
              {/* 찜 섹션에도 '전체 보기'가 생길 수 있다 — 링크 목록으로 훑어도 구분되게 접근 이름에만 섹션을 붙인다.
                  띄어쓰기는 span 밖에 둔다(span 안 끝 공백은 이름 계산에서 잘린다). 보이는 쪽 맨 앞 공백은 줄 처음이라 접힌다. */}
              <span className="sr-only">내 문의</span> 전체 보기
            </Link>
          }
        />

        {isPending ? (
          <ListRowsSkeleton rows={2} rowClassName="h-[88px] rounded-lg" label="내 문의 불러오는 중" />
        ) : onRetry ? (
          <ListLoadError
            message="내 문의를 불러오지 못했어요."
            onRetry={() => {
              markRetry();
              onRetry();
            }}
            isRetrying={isRetrying}
          />
        ) : totalCount === 0 ? (
          <div className="bg-paper forced-colors:border rounded-lg px-8 py-12 text-center text-charcoal-3 text-sm">
            아직 문의 내역이 없어요.{' '}
            <Link
              href={toRoute('/me/inquiries/new')}
              className="text-ink font-semibold hover:underline"
            >
              새 문의 작성하기
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {inquiries.map((inquiry) => (
              <Link
                key={inquiry.id}
                href={toRoute(`/me/inquiries/${inquiry.id}`)}
                aria-label={`${inquiry.title} 문의 상세`}
                className={cn(
                  'bg-paper forced-colors:border rounded-[18px] px-5 py-4',
                  'flex items-center gap-4',
                  'transition-[transform,box-shadow] duration-150',
                  'hover:-translate-y-0.5 hover:shadow-2',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-[15px] font-bold text-ink-deep">
                      {inquiry.title}
                    </h3>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                        INQUIRY_STATUS_BADGE_CLASS[inquiry.status],
                      )}
                    >
                      {INQUIRY_STATUS_LABEL[inquiry.status]}
                    </span>
                  </div>
                  <div className="mt-1 tabular-nums text-[12px] text-charcoal-3">
                    {formatDateKst(inquiry.createdAt)}
                  </div>
                </div>

                <ArrowRight size={14} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
