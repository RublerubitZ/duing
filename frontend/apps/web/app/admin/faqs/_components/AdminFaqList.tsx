'use client';

import type { AdminFederationFaqSummary } from '@duing/types';
import { toRoute } from '../../../_lib/route';
import { AdminManagedList, AdminManagedRow } from '../../_components/AdminManagedList';

type Props = {
  items: AdminFederationFaqSummary[];
  onManage: (faqId: number, trigger: HTMLElement) => void;
};

const MARK_CLASS = 'mr-0.5 inline-block whitespace-nowrap rounded-full px-2 py-0.5 align-[1px] text-xs font-semibold leading-tight';

/** 모바일(768px 미만) FAQ 목록 — 표의 피드백 수·수정일과 순서·고정·공개 버튼은 관리 시트에 있다. */
export function AdminFaqList({ items, onManage }: Props) {
  return (
    <AdminManagedList>
      {items.map((faq) => (
        <AdminManagedRow
          key={faq.id}
          href={toRoute(`/admin/faqs/${faq.id}/edit`)}
          title={
            <>
              {faq.pinned && <span className={`${MARK_CLASS} bg-ink text-paper`}>고정</span>}{' '}
              {!faq.published && <span className={`${MARK_CLASS} bg-graysoft text-charcoal-2`}>비공개</span>}{' '}
              {faq.question}
            </>
          }
          meta={
            <>
              {faq.categoryName ?? '—'} · 조회 {faq.viewCount}
              {/* 표의 경고색과 같은 조건 — 그 밖의 피드백 수는 시트에서 본다. */}
              {faq.notHelpfulCount > faq.helpfulCount && (
                <>
                  {' · '}
                  <span className="text-coral-deep">
                    도움 {faq.helpfulCount} · 아쉬워요 {faq.notHelpfulCount}
                  </span>
                </>
              )}
            </>
          }
          manageLabel={`${faq.question} 관리`}
          onManage={(trigger) => onManage(faq.id, trigger)}
        />
      ))}
    </AdminManagedList>
  );
}
