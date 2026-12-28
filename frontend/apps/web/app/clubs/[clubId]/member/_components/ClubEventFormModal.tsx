'use client';

import type { CreateClubEventInput } from '@duing/schemas';
import type { ClubEventManagement } from '@duing/types';
import { useCreateClubEventMutation, useUpdateClubEventMutation } from '@duing/hooks';
import { ClubEventFormDialog, type ClubEventFormResult } from '@/app/_components/clubEvent/ClubEventFormDialog';
import { ClubEventModerationNotice } from './ClubEventModerationNotice';

type CommonProps = { clubId: number; onClose: () => void };

type Props =
  | (CommonProps & {
      mode: 'create';
      /** '행사 올리기' 로 들어온 작성 — 공개 스위치를 켠 채 연다. */
      startsPublic?: boolean;
    })
  | (CommonProps & {
      mode: 'edit';
      eventId: number;
      defaultValues: Partial<CreateClubEventInput>;
      management?: ClubEventManagement | null;
    });

export function ClubEventFormModal(props: Props) {
  const createMutation = useCreateClubEventMutation(props.clubId);
  const updateMutation = useUpdateClubEventMutation(props.clubId);

  const save = ({ isPublic, posterImageUrl, linkUrl, description, location, ...schedule }: ClubEventFormResult) => {
    // 공개를 끄면 포스터·링크는 보내지 않는다 — 서버가 그대로 두어, 다시 켤 때 이어 쓴다.
    const publicSettings = isPublic ? { isPublic, posterImageUrl, linkUrl } : { isPublic };
    if (props.mode === 'create') {
      createMutation.mutate(
        { ...schedule, description: description || undefined, location: location || undefined, ...publicSettings },
        { onSuccess: () => props.onClose() },
      );
      return;
    }
    // 수정: 설명/장소는 빈 문자열을 그대로 보내 비우기를 반영한다(백엔드는 ''를 그대로 저장).
    updateMutation.mutate(
      { eventId: props.eventId, payload: { ...schedule, description, location, ...publicSettings } },
      { onSuccess: () => props.onClose() },
    );
  };

  const isCreate = props.mode === 'create';
  return (
    <ClubEventFormDialog
      heading={isCreate ? '일정 추가' : '일정 수정'}
      submitLabel={isCreate ? '추가' : '수정'}
      defaultValues={props.mode === 'edit' ? props.defaultValues : { isPublic: props.startsPublic ?? false }}
      notice={props.mode === 'edit' && props.management ? <ClubEventModerationNotice management={props.management} /> : undefined}
      isSaving={createMutation.isPending || updateMutation.isPending}
      // 한 창에서는 자기 mode 의 mutation 만 실행돼 다른 쪽은 늘 null 이다. 다시 제출하면 새 mutation 이 null 로 시작한다.
      saveError={createMutation.error ?? updateMutation.error}
      saveAttempt={createMutation.submittedAt + updateMutation.submittedAt}
      onSave={save}
      onClose={props.onClose}
    />
  );
}
