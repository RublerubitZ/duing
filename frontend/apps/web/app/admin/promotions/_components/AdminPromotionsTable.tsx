'use client';

import Link from 'next/link';
import { formatDateKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { AdminPromotionSummary } from '@duing/types';
import { ImageWithFallback } from '../../../_components/ImageWithFallback';
import { cn } from '../../../_lib/cn';
import { toRoute } from '../../../_lib/route';
import {
  CURATION_LABEL,
  DISPLAY_STATUS_BADGE_CLASS,
  DISPLAY_STATUS_LABEL,
  RENDER_MODE_BADGE_CLASS,
  RENDER_MODE_LABEL,
  resolveDisplayStatus,
} from '../_lib/promotionLabels';

type Props = {
  items: AdminPromotionSummary[];
  onDeleteClick: (id: number, title: string) => void;
};

export function AdminPromotionsTable({ items, onDeleteClick }: Props) {
  if (items.length === 0) {
    return (
      <p className="py-12 text-center text-charcoal-3 text-[13px]">
        조건에 맞는 배너가 없습니다.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-[13px]">
        <thead className="bg-graysoft text-charcoal-2">
          <tr>
            <Th>썸네일</Th>
            <Th>제목</Th>
            <Th>동아리</Th>
            <Th>유형</Th>
            <Th>상태</Th>
            <Th>노출 기간</Th>
            <Th>순서</Th>
            <Th>등록자</Th>
            <Th>등록일</Th>
            <Th>액션</Th>
          </tr>
        </thead>
        <tbody>
          {items.map((promotion) => (
            <tr key={promotion.id} className="border-t border-line">
              <Td>
                <ImageWithFallback
                  src={promotion.bannerImageUrl}
                  alt={promotion.title}
                  className="w-16 h-9 rounded overflow-hidden"
                  emptyMessage="이미지 없음"
                />
              </Td>
              <Td className="break-keep">
                <Link
                  href={toRoute(`/admin/promotions/${promotion.id}/edit`)}
                  className="hover:underline"
                >
                  {promotion.title}
                </Link>
              </Td>
              <Td className="break-keep">
                {promotion.club ? (
                  <span>{promotion.club.name}</span>
                ) : (
                  <span className="text-charcoal-3">{CURATION_LABEL}</span>
                )}
              </Td>
              <Td className="whitespace-nowrap">
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[11.5px] font-semibold ${RENDER_MODE_BADGE_CLASS[promotion.renderMode]}`}
                >
                  {RENDER_MODE_LABEL[promotion.renderMode]}
                </span>
              </Td>
              <Td className="whitespace-nowrap">
                {(() => {
                  const status = resolveDisplayStatus(
                    promotion.active,
                    promotion.startAt,
                    promotion.endAt,
                  );
                  return (
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11.5px] font-semibold ${DISPLAY_STATUS_BADGE_CLASS[status]}`}
                    >
                      {DISPLAY_STATUS_LABEL[status]}
                    </span>
                  );
                })()}
              </Td>
              <Td>
                <span className="text-charcoal-3 text-[12px]">
                  {formatPromotionPeriod(promotion)}
                </span>
              </Td>
              <Td className="whitespace-nowrap">{promotion.displayOrder}</Td>
              <Td className="whitespace-nowrap">{promotion.createdBy.name}</Td>
              <Td className="whitespace-nowrap">{formatDateKst(promotion.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                <div className="flex gap-2">
                  <Link
                    href={toRoute(`/admin/promotions/${promotion.id}/edit`)}
                    className="text-[12px] text-charcoal-2 hover:text-ink"
                  >
                    수정
                  </Link>
                  <button
                    type="button"
                    onClick={() => onDeleteClick(promotion.id, promotion.title)}
                    className="text-[12px] text-danger hover:underline"
                  >
                    삭제
                  </button>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th className="whitespace-nowrap text-left px-3 py-2 font-semibold">{children}</th>
);
const Td = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <td className={cn('px-3 py-2 align-middle', className)}>{children}</td>
);

// 노출 기간 컬럼 전용 축약 표기(M/D HH:mm) — 브라우저 존이 아닌 KST 로 고정해 뽑는다.
const SCHEDULE_EDGE_FORMATTER = kstDateTimeFormatter({
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatPromotionPeriod({ startAt, endAt }: AdminPromotionSummary): string {
  if (startAt === null && endAt === null) return '상시';
  return `${formatScheduleEdge(startAt) ?? '즉시'} ~ ${formatScheduleEdge(endAt) ?? '무기한'}`;
}

function formatScheduleEdge(iso: string | null): string | null {
  if (iso === null) return null;
  const formattedParts = SCHEDULE_EDGE_FORMATTER.formatToParts(parseKstInstant(iso));
  const partValue = (partType: Intl.DateTimeFormatPartTypes) =>
    formattedParts.find((part) => part.type === partType)?.value ?? '';
  return `${partValue('month')}/${partValue('day')} ${partValue('hour')}:${partValue('minute')}`;
}
