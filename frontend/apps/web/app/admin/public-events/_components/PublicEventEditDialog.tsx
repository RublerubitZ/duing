'use client';

import { useEditPublicEventMutation } from '@duing/hooks';
import type { AdminPublicEvent } from '@duing/types';

import { ClubEventFormDialog } from '@/app/_components/clubEvent/ClubEventFormDialog';

import { reasonHintFor } from '../_lib/publicEventModeration';

export function PublicEventEditDialog({ event, onClose }: { event: AdminPublicEvent; onClose: () => void }) {
  const editEvent = useEditPublicEventMutation();
  return (
    <ClubEventFormDialog
      heading="행사 수정"
      submitLabel="저장"
      defaultValues={{
        title: event.title,
        description: event.description,
        startAt: event.startAt.slice(0, 16),
        endAt: event.endAt.slice(0, 16),
        location: event.location,
        isPublic: true,
        posterImageUrl: event.posterImageUrl,
        linkUrl: event.linkUrl ?? '',
      }}
      reasonHint={reasonHintFor('edit', event.clubActive)}
      isSaving={editEvent.isPending}
      saveError={editEvent.error}
      saveAttempt={editEvent.submittedAt}
      onSave={({ title, description, startAt, endAt, location, posterImageUrl, linkUrl }, reason) =>
        editEvent.mutate(
          { eventId: event.id, payload: { title, description, startAt, endAt, location, posterImageUrl, linkUrl, reason } },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    />
  );
}
