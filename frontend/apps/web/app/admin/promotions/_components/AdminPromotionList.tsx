'use client';

import type { AdminPromotionSummary } from '@duing/types';
import { ImageWithFallback } from '../../../_components/ImageWithFallback';
import { cn } from '../../../_lib/cn';
import { toRoute } from '../../../_lib/route';
import { AdminManagedList, AdminManagedRow } from '../../_components/AdminManagedList';
import {
  CURATION_LABEL,
  DISPLAY_STATUS_BADGE_CLASS,
  DISPLAY_STATUS_LABEL,
  resolveDisplayStatus,
} from '../_lib/promotionLabels';
import { formatPromotionPeriod } from './AdminPromotionsTable';

type Props = {
  items: AdminPromotionSummary[];
  onManage: (promotionId: number, trigger: HTMLElement) => void;
};

/** 모바일(768px 미만) 배너 목록 — 표의 유형·등록자·등록일은 관리 시트에 적는다. */
export function AdminPromotionList({ items, onManage }: Props) {
  return (
    <AdminManagedList>
      {items.map((promotion) => {
        const status = resolveDisplayStatus(promotion.active, promotion.startAt, promotion.endAt);
        return (
          <AdminManagedRow
            key={promotion.id}
            href={toRoute(`/admin/promotions/${promotion.id}/edit`)}
            lead={
              // 대체 그림의 글은 이 칸보다 길어 잘린다 — 그림만 남긴다(접근 이름에는 남는다).
              <ImageWithFallback
                src={promotion.bannerImageUrl}
                alt=""
                className="h-9 w-[52px] shrink-0 overflow-hidden rounded-md [&_span]:hidden"
                emptyMessage="이미지 없음"
              />
            }
            title={promotion.title}
            meta={[
              promotion.club?.name ?? CURATION_LABEL,
              formatPromotionPeriod(promotion),
              `순서 ${promotion.displayOrder}`,
            ].join(' · ')}
            badges={
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold',
                  DISPLAY_STATUS_BADGE_CLASS[status],
                )}
              >
                {DISPLAY_STATUS_LABEL[status]}
              </span>
            }
            manageLabel={`${promotion.title} 관리`}
            onManage={(trigger) => onManage(promotion.id, trigger)}
          />
        );
      })}
    </AdminManagedList>
  );
}
