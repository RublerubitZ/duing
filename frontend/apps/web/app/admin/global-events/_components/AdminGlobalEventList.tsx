'use client';

import {
  formatDateKst,
  formatTimeKst,
  kstDateTimeFormatter,
  parseKstInstant,
  todayKstDateString,
} from '@duing/hooks';
import type { AdminGlobalEventSummary } from '@duing/types';
import { toRoute } from '../../../_lib/route';
import { AdminManagedList, AdminManagedRow } from '../../_components/AdminManagedList';
import { globalEventCategoryLabelOf } from '../_lib/categoryLabels';

type Props = {
  items: AdminGlobalEventSummary[];
  onManage: (eventId: number, trigger: HTMLElement) => void;
};

const WEEKDAY_FORMATTER = kstDateTimeFormatter({ weekday: 'short' });

const dateParts = (iso: string) => {
  const [year, month, day] = formatDateKst(iso).split('.').map(Number);
  return { year, month, day };
};

/** 모바일(768px 미만) 이벤트 목록 — 시작 날짜를 왼쪽에 크게 둔다. 시작부터 끝까지의 전체 시각은 관리 시트에 적는다. */
export function AdminGlobalEventList({ items, onManage }: Props) {
  const thisYear = Number(todayKstDateString(new Date()).slice(0, 4));

  return (
    <AdminManagedList>
      {items.map((event) => {
        const start = dateParts(event.startAt);
        const isThisYear = start.year === thisYear;
        return (
          <AdminManagedRow
            key={event.id}
            href={toRoute(`/admin/global-events/${event.id}/edit`)}
            lead={
              <span className="w-12 shrink-0 text-center text-xs text-charcoal-2">
                <span className="block text-base font-semibold leading-tight tracking-tight text-ink-deep">
                  {start.month}.{start.day}
                </span>{' '}
                {isThisYear ? WEEKDAY_FORMATTER.format(parseKstInstant(event.startAt)) : `${start.year}년`}
              </span>
            }
            title={event.title}
            meta={[globalEventCategoryLabelOf(event.category), eventTimeText(event), ...(event.location ? [event.location] : [])].join(' · ')}
            manageLabel={`${event.title} 관리`}
            onManage={(trigger) => onManage(event.id, trigger)}
          />
        );
      })}
    </AdminManagedList>
  );
}

/** 하루면 시각만, 여러 날이면 끝 날짜까지. 끝나는 해가 시작과 다를 때만 연도를 붙인다. */
function eventTimeText({ startAt, endAt }: AdminGlobalEventSummary): string {
  if (formatDateKst(startAt) === formatDateKst(endAt)) return `${formatTimeKst(startAt)} ~ ${formatTimeKst(endAt)}`;
  const end = dateParts(endAt);
  const endYear = end.year === dateParts(startAt).year ? '' : `${end.year}년 `;
  return `${formatTimeKst(startAt)}부터 ${endYear}${end.month}월 ${end.day}일까지`;
}
