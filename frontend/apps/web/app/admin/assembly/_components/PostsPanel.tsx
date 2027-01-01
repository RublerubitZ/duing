'use client';

import { useState, type FormEvent } from 'react';
import {
  formatDateTimeKst,
  useCreateAdminAssemblyPostMutation,
  useDeleteAdminAssemblyPostMutation,
  useUpdateAdminAssemblyPostMutation,
} from '@duing/hooks';
import type {
  AdminAssemblyPost,
  AdminAssemblyPostType,
  UpdateAdminAssemblyPostPayload,
} from '@duing/types';

import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { preventEnterSubmit } from '@/app/_lib/preventEnterSubmit';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { FULL_TEXT_PREFIX } from '@/app/assembly/_lib/assemblyProgress';
import {
  Badge,
  FIELDSET_CLASS,
  FormActions,
  FormMessage,
  INPUT_CLASS,
  PanelCard,
  RowActions,
  VisibleCheckbox,
} from './assemblyUi';

const POST_LABEL: Record<AdminAssemblyPostType, string> = { NOTICE: '공지', FAQ: 'FAQ' };

export function PostsPanel({
  type,
  posts,
}: {
  type: AdminAssemblyPostType;
  posts: AdminAssemblyPost[];
}) {
  const label = POST_LABEL[type];
  const deleteMutation = useDeleteAdminAssemblyPostMutation();
  const [editingId, setEditing] = useState<number | 'new' | null>(null);
  // 고치던 항목을 다른 관리자가 지우면 편집 상태도 푼다 — 남겨 두면 모든 버튼이 잠긴다.
  const editing =
    editingId === 'new' || posts.some(({ id }) => id === editingId) ? editingId : null;
  const [deleteTarget, setDeleteTarget] = useState<AdminAssemblyPost | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeForm = () => setEditing(null);

  return (
    <PanelCard
      title={label}
      action={
        <button
          type="button"
          onClick={() => setEditing('new')}
          disabled={editing !== null}
          className="btn btn-primary shrink-0"
        >
          {label} 추가
        </button>
      }
    >
      {editing === 'new' && <PostEditor type={type} post={null} onClose={closeForm} />}
      {posts.length === 0 && editing !== 'new' && (
        <p className="text-[13px] text-charcoal-3">등록한 {label} 없음</p>
      )}
      <ul className="divide-y divide-line">
        {posts.map((post) =>
          editing === post.id ? (
            <li key={post.id} className="py-4">
              <PostEditor type={type} post={post} onClose={closeForm} />
            </li>
          ) : (
            <li key={post.id} className="flex items-start justify-between gap-3 py-4">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-[15px] font-semibold text-ink-deep">{post.title}</p>
                <p className="mt-1 line-clamp-2 whitespace-pre-line text-[13px] text-charcoal-2">
                  {post.body}
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs tabular-nums text-charcoal-3">
                  {!post.visible && <Badge tone="neutral">숨김</Badge>}
                  {formatDateTimeKst(post.updatedAt)}
                </p>
              </div>
              <RowActions
                label={post.title}
                disabled={editing !== null}
                onEdit={() => setEditing(post.id)}
                onDelete={() => setDeleteTarget(post)}
              />
            </li>
          ),
        )}
      </ul>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`${label} 삭제`}
        description={
          deleteTarget
            ? `‘${deleteTarget.title}’ 을(를) 삭제할까요? 되돌릴 수 없습니다.`
            : undefined
        }
        isPending={deleteMutation.isPending}
        busyLabel={`${label} 삭제 중`}
        errorMessage={deleteError}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          setDeleteError(null);
          deleteMutation.mutate(deleteTarget.id, {
            onSuccess: () => setDeleteTarget(null),
            onError: (error) => setDeleteError(extractErrorMessage(error) ?? '삭제하지 못했어요.'),
          });
        }}
      />
    </PanelCard>
  );
}

function PostEditor({
  type,
  post,
  onClose,
}: {
  type: AdminAssemblyPostType;
  post: AdminAssemblyPost | null;
  onClose: () => void;
}) {
  const label = POST_LABEL[type];
  const createMutation = useCreateAdminAssemblyPostMutation();
  const updateMutation = useUpdateAdminAssemblyPostMutation();
  const isPending = createMutation.isPending || updateMutation.isPending;
  const { addToast } = useToast();
  const [form, setForm] = useState<UpdateAdminAssemblyPostPayload>(() => ({
    title: post?.title ?? '',
    body: post?.body ?? '',
    visible: post?.visible ?? true,
  }));
  const [isDirty, setIsDirty] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { leaveDialog } = useUnsavedChangesGuard(isDirty);
  const [baseUpdatedAt] = useState(post?.updatedAt);
  // 저장이 전체 교체라, 그사이 바뀐 값(남은 수량 등)을 모르고 되돌리지 않게 알린다.
  const changedByOther =
    post?.updatedAt !== baseUpdatedAt && !updateMutation.isPending && !updateMutation.isSuccess;

  const edit = (changes: Partial<UpdateAdminAssemblyPostPayload>) => {
    setIsDirty(true);
    setErrorMessage(null);
    setForm((previous) => ({ ...previous, ...changes }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload = { title: form.title.trim(), body: form.body.trim(), visible: form.visible };
    if (!payload.title || !payload.body) {
      setErrorMessage('제목과 본문을 입력해주세요.');
      return;
    }
    setErrorMessage(null);
    const callbacks = {
      onSuccess: () => {
        addToast(`${label} 저장을 마쳤어요.`);
        onClose();
      },
      onError: (error: unknown) =>
        setErrorMessage(extractErrorMessage(error) ?? '저장하지 못했어요. 다시 시도해주세요.'),
    };
    if (post) updateMutation.mutate({ postId: post.id, payload }, callbacks);
    else createMutation.mutate({ type, ...payload }, callbacks);
  };

  const idPrefix = `assembly-${type.toLowerCase()}`;
  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={preventEnterSubmit}
      aria-label={post ? `${label} 수정` : `${label} 추가`}
      className="rounded-lg border border-line p-4"
    >
      <fieldset disabled={isPending} className={FIELDSET_CLASS}>
        <Field
          id={`${idPrefix}-title`}
          label="제목"
          required
          hint={
            type === 'NOTICE' && (
              <p className="mt-1 break-keep text-xs text-charcoal-3">
                시국선언문·결의문은 제목을 ‘{FULL_TEXT_PREFIX}’으로 시작하면 공지와 따로 모아 보여
                줍니다.
              </p>
            )
          }
        >
          <input
            id={`${idPrefix}-title`}
            maxLength={120}
            value={form.title}
            onChange={(event) => edit({ title: event.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <Field id={`${idPrefix}-body`} label="본문" required>
          <textarea
            id={`${idPrefix}-body`}
            rows={6}
            maxLength={5000}
            value={form.body}
            onChange={(event) => edit({ body: event.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <VisibleCheckbox checked={form.visible} onChange={(visible) => edit({ visible })} />
        {changedByOther && (
          <FormMessage tone="notice">
            작성하는 동안 다른 관리자가 이 항목을 바꿨어요. 저장하면 지금 입력한 내용으로 모두
            바뀝니다. 최신 내용을 보려면 취소한 뒤 다시 열어주세요.
          </FormMessage>
        )}
        {errorMessage && <FormMessage tone="error">{errorMessage}</FormMessage>}
        <FormActions isPending={isPending} onCancel={onClose} />
      </fieldset>
      {leaveDialog}
    </form>
  );
}
