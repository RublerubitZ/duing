'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clubEventKeys, useClubEventDetailQuery, useClubEventListQuery, useRemoveClubEventMutation } from '@duing/hooks';
import type { ClubEventCard as Event } from '@duing/types';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { ListRowsSkeleton } from '@/components/loading/Skeleton';
import { useMembership } from './MembershipContext';
import { ClubEventCard } from './ClubEventCard';
import { ClubEventFormModal } from './ClubEventFormModal';

type Props = {
  clubId: number;
  /** 주소의 ?compose=public — '행사 올리기' 로 들어왔다. */
  opensPublicCompose?: boolean;
};

export function ClubEventList({ clubId, opensPublicCompose = false }: Props) {
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const { permissions } = useMembership();
  const { data: events = [], isLoading } = useClubEventListQuery(clubId);
  const removeMutation = useRemoveClubEventMutation(clubId);

  const [compose, setCompose] = useState<'closed' | 'member' | 'public'>('closed');
  const [editing, setEditing] = useState<Event | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Event | null>(null);
  // 목록 카드에는 description 이 없으므로, 수정 시 상세를 시드해야 사용자가 기존 설명을 보고 편집/비우기할 수 있다.
  const { data: editingDetail, isError: isDetailError } = useClubEventDetailQuery(clubId, editing?.id ?? null);

  const canPostEvent = permissions.canPostEvent;
  useEffect(() => {
    if (!opensPublicCompose) return;
    // 창보다 주소를 먼저 정리한다 — 남겨 두면 새로고침·뒤로가기마다 창이 다시 열리고, 창이 열린 뒤에 바꾸면 이탈 판정
    // (useFormModalClose 의 openedPath)이 다른 페이지로 간 것으로 읽는다.
    // null 을 넘겨도 되는 전제 — Next 는 history 를 Router 의 effect 에서 감싸 하이드레이션 커밋에서 먼저 돌면 라우터 상태가 지워지지만, 이 컴포넌트는 MemberAccessGuard 가 멤버십 응답 뒤에 마운트해 그 뒤에 돈다.
    window.history.replaceState(null, '', window.location.pathname);
    if (canPostEvent) setCompose('public');
  }, [opensPublicCompose, canPostEvent]);

  // 받아 둔 상세가 있으면 창이 이미 열려 있다 — 뒤에서 다시 받다 실패해도 적던 내용을 닫지 않는다.
  const cannotOpenEditing = editing !== null && isDetailError && !editingDetail;
  useEffect(() => {
    if (!cannotOpenEditing) return;
    addToast('일정을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.', { variant: 'error' });
    // 그사이 지워진 일정이 목록에서 빠지게 한다. byClub 으로 넓히면 실패한 상세까지 다시 불러 되풀이된다.
    void queryClient.invalidateQueries({ queryKey: clubEventKeys.list(clubId, {}) });
    setEditing(null);
  }, [cannotOpenEditing, addToast, queryClient, clubId]);

  if (isLoading) {
    return (
      <section className="mx-auto max-w-3xl px-6 py-6">
        <ListRowsSkeleton rows={4} rowClassName="h-[88px] rounded-xl" label="일정 불러오는 중" />
      </section>
    );
  }

  // 상세를 받는 중이라 수정 창이 아직 없다.
  const isOpeningEditor = editing !== null && !editingDetail;
  // 나중에 누른 것이 이긴다 — 두면 지운 일정이나 작성 창 위로 수정 창이 뒤늦게 뜬다.
  const cancelOpeningEditor = () => {
    if (isOpeningEditor) setEditing(null);
  };

  const startEditing = (event: Event) => {
    // 작성 창은 초점을 가두지 않는다 — 가려진 다른 줄의 수정이 키보드로 눌려도 적던 내용을 지우지 않게.
    if (editing && !isOpeningEditor) return;
    // 이미 여는 중이면 그대로 둔다 — 받고 있는 상세를 지우면 요청이 취소되고, 같은 일정이라 다시 그리지도 않아 창이 열리지 않는다.
    if (editing?.id === event.id) return;
    // 수정 창은 처음 받은 값으로만 칸을 채운다 — 캐시의 옛 상세로 열면 그사이 바뀐 공개 여부·총동연 수정을 되돌려 저장한다.
    queryClient.removeQueries({ queryKey: clubEventKeys.detail(clubId, event.id) });
    setEditing(event);
  };

  const confirmDelete = () => {
    if (!deleting) return;
    setDeleteError(null);
    removeMutation.mutate(deleting.id, {
      onSuccess: () => setDeleting(null),
      // 실패해도 닫지 않는다 — 오류를 모달 안에서 보여주고 같은 자리에서 재시도하게 한다(공통 규칙).
      onError: (error) =>
        setDeleteError(error instanceof Error ? error.message : '일정 삭제에 실패했습니다.'),
    });
  };

  return (
    <section className="mx-auto max-w-3xl px-6 py-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">일정</h2>
        {canPostEvent && (
          <button
            type="button"
            onClick={() => {
              cancelOpeningEditor();
              setCompose('member');
            }}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink/90"
          >
            일정 추가
          </button>
        )}
      </div>

      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-12 text-center text-sm text-charcoal-3">
          등록된 일정이 없습니다.
        </p>
      ) : (
        <ul className="space-y-3">
          {events.map((event) => (
            <ClubEventCard
              key={event.id}
              clubId={clubId}
              event={event}
              canEdit={permissions.canEditEvent}
              canDelete={permissions.canDeleteEvent}
              isOpeningEditor={isOpeningEditor && editing.id === event.id}
              onEdit={() => startEditing(event)}
              onDelete={() => {
                cancelOpeningEditor();
                setDeleting(event);
              }}
            />
          ))}
        </ul>
      )}

      {compose !== 'closed' && (
        <ClubEventFormModal
          mode="create"
          clubId={clubId}
          startsPublic={compose === 'public'}
          onClose={() => setCompose('closed')}
        />
      )}
      {editing && editingDetail && (
        <ClubEventFormModal
          key={editing.id}
          mode="edit"
          clubId={clubId}
          eventId={editing.id}
          defaultValues={{
            title: editingDetail.title,
            description: editingDetail.description ?? '',
            startAt: editingDetail.startAt.slice(0, 16),
            endAt: editingDetail.endAt.slice(0, 16),
            location: editingDetail.location ?? '',
            isPublic: editingDetail.management?.isPublic ?? false,
            posterImageUrl: editingDetail.posterImageUrl ?? '',
            linkUrl: editingDetail.linkUrl ?? '',
          }}
          management={editingDetail.management}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="일정을 삭제할까요?"
        description={deleting ? `"${deleting.title}" 일정이 더 이상 노출되지 않습니다.` : undefined}
        isPending={removeMutation.isPending}
        busyLabel="일정 삭제 중"
        errorMessage={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => {
          setDeleting(null);
          setDeleteError(null);
        }}
      />
    </section>
  );
}
