'use client';

import { Pin } from 'lucide-react';
import { formatDateKst } from '@duing/hooks';
import type { AdminNoticeSummary } from '@duing/types';
import { toRoute } from '../../../_lib/route';
import { noticeCategoryLabelOf } from '../../../notices/_lib/categoryLabels';
import { AdminManagedList, AdminManagedRow } from '../../_components/AdminManagedList';
import { VISIBILITY_LABEL } from '../_lib/visibilityLabels';

type Props = {
  items: AdminNoticeSummary[];
  onManage: (noticeId: number, trigger: HTMLElement) => void;
};

/** 모바일(768px 미만) 공지 목록 — 표의 알림 발송 여부는 관리 시트에 적는다. */
export function AdminNoticeList({ items, onManage }: Props) {
  return (
    <AdminManagedList>
      {items.map((notice) => (
        <AdminManagedRow
          key={notice.id}
          href={toRoute(`/admin/notices/${notice.id}/edit`)}
          title={
            <>
              {notice.pinned && (
                <Pin size={14} role="img" aria-label="고정" className="mr-1 inline align-[-2px] text-ink" />
              )}
              {notice.title}
            </>
          }
          meta={[
            noticeCategoryLabelOf(notice.category),
            VISIBILITY_LABEL[notice.visibility],
            formatDateKst(notice.createdAt),
            ...(notice.expiresAt ? [`만료 ${formatDateKst(notice.expiresAt)}`] : []),
          ].join(' · ')}
          manageLabel={`${notice.title} 관리`}
          onManage={(trigger) => onManage(notice.id, trigger)}
        />
      ))}
    </AdminManagedList>
  );
}
