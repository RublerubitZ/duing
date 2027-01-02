'use client';

import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Pencil, Star, Trash2 } from 'lucide-react';
import type { ClubPhoto } from '@duing/types';
import { useDeletePhotoMutation, useUpdatePhotoMutation } from '@duing/hooks';
import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

const CAPTION_MAX = 200;

// hover 없는 기기(휴대폰·터치 태블릿)는 상시 노출, hover 기기의 sm↑ 는 hover/focus 시 노출.
// 숨김은 can-hover: 로 건다 — hover: 는 hover 기기에서만 켜져(tailwind future.hoverOnlyWhenSupported) 폭만으로 숨기면 터치 태블릿에서 드러낼 길이 없다.
const OVERLAY_VISIBILITY =
  'opacity-100 transition-opacity sm:can-hover:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100';

type Props = {
  clubId: number;
  photo: ClubPhoto;
  /** "대표로 지정" — 첫 빈 hero 슬롯에 이 사진을 시드한다. */
  onPromote: (photo: ClubPhoto) => void;
  /** 빈 hero 슬롯이 없으면 true — 버튼 비활성 + 안내 title. */
  promoteDisabled?: boolean;
  /** 이 사진이 이미 대표 활동(저장·pending)으로 쓰이면 true — 버튼 비활성 + 안내 title(409 선차단). */
  alreadyFeatured?: boolean;
};

/**
 * 전체 활동 사진 카드. 정사각 이미지 + hover(모바일 상시) 오버레이 액션(대표로 지정·캡션·삭제) +
 * ⠿ 드래그 핸들(listeners 는 핸들에만). 캡션=소형 Dialog, 삭제=ConfirmDialog(실패는 모달 안에서 안내).
 */
export function ActivityPhotoCard({
  clubId,
  photo,
  onPromote,
  promoteDisabled = false,
  alreadyFeatured = false,
}: Props) {
  const isBelowMd = useIsBelowMd();
  const promoteButtonDisabled = promoteDisabled || alreadyFeatured;
  const promoteTitle = alreadyFeatured
    ? '이미 대표 활동으로 사용 중인 사진이에요.'
    : promoteDisabled
      ? '빈 대표 활동 슬롯이 없어요. 대표 활동에서 먼저 하나를 비워주세요.'
      : '이 사진을 첫 빈 대표 활동 슬롯에 등록합니다.';
  // disabled 버튼의 title 툴팁은 일부 브라우저에서 안 뜨므로 사유를 스크린리더에도 노출한다(시각 추가 텍스트 없음).
  const promoteReasonId = `promote-reason-${photo.id}`;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: photo.id,
  });
  const updatePhoto = useUpdatePhotoMutation(clubId);
  const deletePhoto = useDeletePhotoMutation(clubId);

  const [captionOpen, setCaptionOpen] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(photo.caption ?? '');
  // 캡션 에러는 캡션 다이얼로그 전용 채널 — 삭제 확인 모달의 오류와 섞이지 않게 분리.
  const [captionError, setCaptionError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  function closeCaption() {
    setCaptionOpen(false);
    setCaptionError(null);
  }

  async function saveCaption() {
    const next = captionDraft.trim() || null;
    if (next === (photo.caption ?? null)) {
      closeCaption();
      return;
    }
    setCaptionError(null);
    try {
      await updatePhoto.mutateAsync({ photoId: photo.id, payload: { caption: next } });
      closeCaption();
    } catch (err) {
      // 실패는 다이얼로그를 연 채 내부에 표시 — 입력값 보존·재시도 유리(재시도 대상이 입력이므로).
      setCaptionError(err instanceof Error ? err.message : '캡션 저장에 실패했습니다.');
    }
  }

  async function runDelete() {
    setDeleteError(null);
    try {
      await deletePhoto.mutateAsync(photo.id);
      setConfirmOpen(false);
    } catch (err) {
      // 참조 중(409) 등 실패는 모달을 열어둔 채 모달 안에서 안내한다 (공통 규칙).
      // 카드에 그리면 모달 오버레이와 aria-hidden 뒤에 갇혀 사용자에게 닿지 않는다.
      setDeleteError(err instanceof Error ? err.message : '삭제에 실패했습니다.');
    }
  }

  const promoteButton = (
    <>
      <button
        type="button"
        onClick={() => onPromote(photo)}
        disabled={promoteButtonDisabled}
        title={promoteTitle}
        aria-describedby={promoteButtonDisabled ? promoteReasonId : undefined}
        className={
          isBelowMd
            ? 'btn btn-secondary btn-sm mt-2 min-h-11 w-full'
            : 'flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] font-semibold text-white hover:bg-white/15 disabled:opacity-40'
        }
      >
        <Star size={13} aria-hidden />
        대표로 지정
      </button>
      {promoteButtonDisabled && (
        <span id={promoteReasonId} className="sr-only">
          {promoteTitle}
        </span>
      )}
    </>
  );

  return (
    <div ref={setNodeRef} style={style}>
      <div className="group relative">
        <ImageWithFallback
          src={photo.storageKey}
          resizeWidth={640}
          alt={photo.caption ?? ''}
          className="aspect-square w-full rounded-[12px] border border-line"
          emptyMessage="사진 없음"
          errorMessage="불러올 수 없습니다"
          draggable={false}
        />

        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="드래그하여 순서 변경"
          className={cn(
            'absolute right-2 top-2 grid h-7 w-7 cursor-grab touch-none place-items-center rounded-md bg-ink/60 text-white active:cursor-grabbing max-md:h-11 max-md:w-11',
            OVERLAY_VISIBILITY,
          )}
        >
          <GripVertical className="h-[15px] w-[15px] max-md:h-5 max-md:w-5" />
        </button>

        <div
          className={cn(
            'absolute inset-x-2 bottom-2 flex items-center gap-1 rounded-lg bg-ink/60 p-1 max-md:left-auto max-md:p-0',
            OVERLAY_VISIBILITY,
          )}
        >
          {!isBelowMd && promoteButton}
          <button
            type="button"
            onClick={() => {
              setCaptionDraft(photo.caption ?? '');
              setCaptionError(null);
              setCaptionOpen(true);
            }}
            aria-label="캡션 편집"
            className="grid h-7 w-7 place-items-center rounded-md text-white hover:bg-white/15 max-md:h-11 max-md:w-11"
          >
            <Pencil className="h-[13px] w-[13px] max-md:h-[18px] max-md:w-[18px]" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
            aria-label="사진 삭제"
            className="grid h-7 w-7 place-items-center rounded-md text-white hover:bg-danger max-md:h-11 max-md:w-11"
          >
            <Trash2 className="h-[13px] w-[13px] max-md:h-[18px] max-md:w-[18px]" aria-hidden />
          </button>
        </div>
      </div>

      {/* 좁은 두 칸에서는 사진 위에 세 버튼이 들어가지 않는다 — 글자가 있는 버튼만 사진 아래로 내린다. */}
      {isBelowMd && promoteButton}

      <Dialog
        open={captionOpen}
        onOpenChange={(next) => {
          if (!next && !updatePhoto.isPending) closeCaption();
        }}
      >
        <DialogContent busy={updatePhoto.isPending} className="max-w-sm max-md:w-[calc(100%-2rem)]">
          <DoubleTapGuard />
          <DialogHeader>
            <DialogTitle>캡션 편집</DialogTitle>
            <DialogDescription className="max-md:text-[13px]">사진 설명을 입력해요. 비워서 저장하면 캡션이 지워져요.</DialogDescription>
          </DialogHeader>
          <input
            aria-label="캡션"
            value={captionDraft}
            maxLength={CAPTION_MAX}
            onChange={(event) => setCaptionDraft(event.target.value)}
            placeholder="사진 설명(선택)"
            className="w-full rounded-md border border-field px-2.5 py-1.5 text-[13px] max-md:min-h-11 focus:border-ink focus:ring-[3px] focus:ring-ink/15 focus:outline-none"
          />
          <p className="text-right text-[11px] text-charcoal-3 max-md:text-[13px]">
            {captionDraft.length}/{CAPTION_MAX}
          </p>
          {captionError && <p role="alert" className="text-[12px] text-coral-deep max-md:text-[13px]">{captionError}</p>}
          <DialogFooter>
            <button
              type="button"
              onClick={closeCaption}
              disabled={updatePhoto.isPending}
              className="btn btn-ghost btn-sm max-md:min-h-11"
            >
              취소
            </button>
            <button
              type="button"
              onClick={saveCaption}
              disabled={updatePhoto.isPending}
              className="btn btn-primary btn-sm disabled:opacity-50 max-md:min-h-11"
            >
              저장
            </button>
          </DialogFooter>
          <span role="status" className="sr-only">{updatePhoto.isPending ? '캡션 저장 중' : null}</span>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="이 사진을 삭제할까요?"
        description="삭제한 사진은 복구할 수 없습니다."
        isPending={deletePhoto.isPending}
        busyLabel="사진 삭제 중"
        errorMessage={deleteError}
        onConfirm={runDelete}
        onCancel={() => {
          setConfirmOpen(false);
          setDeleteError(null);
        }}
      >
        <DoubleTapGuard />
      </ConfirmDialog>
    </div>
  );
}
