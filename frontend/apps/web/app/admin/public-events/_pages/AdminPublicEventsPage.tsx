'use client';

import { useEffect, useRef, useState } from 'react';
import { useAdminPublicEventListQuery } from '@duing/hooks';
import type { AdminPublicEvent, AdminPublicEventStatus } from '@duing/types';

import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';
import { Pagination } from '@/components/Pagination';
import { LoadingGate } from '@/components/loading/LoadingGate';

import { AdminPublicEventsTable } from '../_components/AdminPublicEventsTable';
import { PublicEventActionDialog } from '../_components/PublicEventActionDialog';
import { PublicEventEditDialog } from '../_components/PublicEventEditDialog';
import { PublicEventViewDialog } from '../_components/PublicEventViewDialog';
import { PUBLIC_EVENT_STATUS_LABEL, type ModerationAction } from '../_lib/publicEventModeration';

const PAGE_SIZE = 20;
const STATUS_TABS: (AdminPublicEventStatus | 'ALL')[] = ['ALL', 'PUBLIC', 'ENDED', 'HIDDEN', 'CLUB_INACTIVE'];

export function AdminPublicEventsPage() {
  const [status, setStatus] = useState<AdminPublicEventStatus | 'ALL'>('ALL');
  const [clubNameInput, setClubNameInput] = useState('');
  const [page, setPage] = useState(0);
  // 목록이 다시 와도 창은 누른 순간의 행사로 남는다 — 409 뒤 목록이 바뀌어도 이유를 읽을 수 있다.
  const [opened, setOpened] = useState<{ action: ModerationAction; event: AdminPublicEvent } | null>(null);
  const clubName = useDebouncedValue(clubNameInput.trim(), 250);
  const listQuery = useAdminPublicEventListQuery({
    status: status === 'ALL' ? undefined : status,
    clubName: clubName || undefined,
    page,
    size: PAGE_SIZE,
  });
  const close = () => setOpened(null);
  const latestClick = useRef(0);

  // refetch 는 끝난 때의 목록을 돌려줘 바뀐 목록의 옛 행으로 창이 열릴 수 있다 — goToPage 는 '수정' 뒤에 친 검색어를 바로, effect 는 '수정' 전에 친 검색어가 250ms 뒤 조회에 닿을 때 기다리던 열기를 버린다.
  useEffect(() => { latestClick.current += 1; }, [status, clubName, page]);
  const goToPage = (next: number) => {
    latestClick.current += 1;
    setPage(next);
  };

  const totalPages = listQuery.data?.totalPages ?? 0;
  const isSettled = listQuery.fetchStatus === 'idle';
  // 마지막 쪽의 하나 남은 행사를 지우면 그 쪽이 사라진다 — 쪽 버튼도 함께 없어져 빈 화면에 갇히므로 남은 마지막 쪽으로 옮긴다.
  // 다시 받는 중에는 옮기지 않는다 — 받아 둔 옛 목록이 '그런 쪽은 없다' 고 하면 방금 고른 쪽에서 튕긴다.
  useEffect(() => {
    if (isSettled && totalPages > 0 && page > totalPages - 1) setPage(totalPages - 1);
  }, [isSettled, totalPages, page]);

  const open = async (action: ModerationAction, event: AdminPublicEvent) => {
    // 작성 창은 초점을 가두지 않는다 — 가려진 줄 버튼이 키보드로 눌려도 적던 내용을 지우지 않게.
    if (opened) return;
    const click = ++latestClick.current;
    if (action !== 'edit') {
      setOpened({ action, event });
      return;
    }
    // 수정 창은 모든 칸을 다시 저장한다 — 열어 둔 목록의 옛 값으로 채우면 그사이 동아리가 고친 내용을 되돌린다.
    const latestList = await listQuery.refetch({ cancelRefetch: false });
    const latestEvent = latestList.data?.content.find((listed) => listed.id === event.id);
    // 기다리는 사이 다른 버튼을 눌렀으면 그쪽이 이긴다 — 적던 사유를 수정 창이 덮지 않게.
    if (latestList.isSuccess && latestEvent && click === latestClick.current) setOpened({ action, event: latestEvent });
  };

  return (
    <main className="mx-auto max-w-layout px-4 py-10 sm:px-6 md:px-10">
      <header className="mb-6">
        <h1 className="text-[22px] font-bold text-ink">동아리 행사</h1>
        <p className="mt-1 text-[13.5px] text-charcoal-2">동아리가 누구나 볼 수 있게 공개한 행사를 고치거나 내립니다.</p>
      </header>

      <div className="mb-4 flex flex-wrap gap-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={status === tab}
            onClick={() => {
              setStatus(tab);
              goToPage(0);
            }}
            className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${
              status === tab ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-graysoft'
            }`}
          >
            {tab === 'ALL' ? '전체' : PUBLIC_EVENT_STATUS_LABEL[tab]}
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="동아리 이름으로 찾기"
        placeholder="동아리 이름으로 찾기"
        value={clubNameInput}
        onChange={(changeEvent) => {
          setClubNameInput(changeEvent.target.value);
          goToPage(0);
        }}
        className="mb-5 w-full max-w-xs rounded-md border border-field bg-paper px-3 py-2 text-sm outline-none focus:border-ink focus:ring-1 focus:ring-ink"
      />

      {listQuery.isLoading && <LoadingGate label="동아리 행사 불러오는 중" />}
      {listQuery.isError && (
        <p className="py-12 text-center text-[13px] text-coral-deep">목록을 불러오지 못했습니다.</p>
      )}
      {listQuery.data && (
        <AdminPublicEventsTable events={listQuery.data.content} onAction={open} />
      )}
      <Pagination page={page} totalPages={totalPages} onChange={goToPage} />

      {opened?.action === 'view' && <PublicEventViewDialog event={opened.event} onClose={close} />}
      {opened?.action === 'edit' && <PublicEventEditDialog event={opened.event} onClose={close} />}
      {opened && opened.action !== 'view' && opened.action !== 'edit' && (
        <PublicEventActionDialog action={opened.action} event={opened.event} onClose={close} />
      )}
    </main>
  );
}
