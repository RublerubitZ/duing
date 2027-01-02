'use client';

import { useEffect, useRef, useState } from 'react';
import type { ClubPhoto } from '@duing/types';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ResizedPhoto } from '@/app/_components/ResizedPhoto';
import { SHEET_DIALOG_CLASS } from '@/app/_components/SheetDialog';
import { IMAGE_UPLOAD_POLICY, validateImageFile } from '@/app/_components/imageUploadPolicy';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';

type Props = {
  open: boolean;
  photos: ClubPhoto[];
  /** 이미 대표 활동으로 쓰인 사진 id — 딤 처리·클릭 불가. */
  usedPhotoIds: number[];
  busy?: boolean;
  /** 부모가 처리하는 업로드/생성 서버 실패 메시지 — 다이얼로그 안에서 표시(닫힌 채 무반응 방지). */
  serverError?: string | null;
  onPick: (photo: ClubPhoto) => void;
  onUploadNew: (file: File) => void;
  onClose: () => void;
};

/**
 * 대표 활동 사진 선택 다이얼로그. 전체 활동 사진 그리드(사용 중 사진은 딤+"사용 중" 뱃지·비활성) +
 * 새 사진 업로드(validateImageFile 선검증 → 부모가 업로드·photo 생성 처리).
 */
export function PhotoPickerDialog({
  open,
  photos,
  usedPhotoIds,
  busy = false,
  serverError = null,
  onPick,
  onUploadNew,
  onClose,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const usedSet = new Set(usedPhotoIds);

  // 닫힘/재오픈 시 검증 에러를 클리어 — 다른 슬롯 피커로 stale 에러가 새지 않게(부모 serverError 와 대칭).
  useEffect(() => {
    if (!open) setUploadError(null);
  }, [open]);

  function handleFile(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    // 클라이언트 선검증 — 위반 시 서버 호출 없이 즉시 안내(백엔드 정책 5MB / JPG·PNG·WEBP 동일).
    const validationError = validateImageFile(file);
    if (inputRef.current) inputRef.current.value = '';
    if (validationError) {
      setUploadError(validationError);
      return;
    }
    setUploadError(null);
    onUploadNew(file);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        className={cn(
          'max-w-lg',
          SHEET_DIALOG_CLASS,
          'max-md:flex max-md:max-h-[90dvh] max-md:flex-col max-md:overflow-y-auto max-md:overscroll-contain max-md:px-5 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-md:pt-5 max-md:data-[state=open]:slide-in-from-bottom',
        )}
        busy={busy}
      >
        <DoubleTapGuard />
        <DialogHeader>
          <DialogTitle className="max-md:text-lg">대표 활동 사진 선택</DialogTitle>
          <DialogDescription className="max-md:text-sm max-md:text-charcoal-2">기존 활동 사진에서 고르거나 새 사진을 업로드해요.</DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <label className={cn('btn btn-secondary btn-sm cursor-pointer max-md:min-h-11', busy && 'pointer-events-none opacity-50')}>
            새 사진 업로드
            <input
              ref={inputRef}
              type="file"
              accept={IMAGE_UPLOAD_POLICY.acceptAttribute}
              disabled={busy}
              onChange={(event) => handleFile(event.target.files)}
              className="hidden"
            />
          </label>
          <p className="text-[11.5px] text-charcoal-3 max-md:text-[13px]">업로드한 사진은 전체 활동 사진에도 추가돼요.</p>
          {(uploadError ?? serverError) && (
            <p className="text-[12px] text-coral-deep max-md:text-[13px]">{uploadError ?? serverError}</p>
          )}
        </div>

        {photos.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-charcoal-2">
            등록된 활동 사진이 없어요. 새 사진을 업로드해 주세요.
          </p>
        ) : (
          <div className="grid max-h-[52vh] auto-rows-max grid-cols-3 gap-2 overflow-y-auto max-md:max-h-none max-md:min-h-36 max-md:flex-1 sm:grid-cols-4">
            {photos.map((photo) => {
              const used = usedSet.has(photo.id);
              return (
                <button
                  key={photo.id}
                  type="button"
                  disabled={used || busy}
                  onClick={() => onPick(photo)}
                  aria-label={used ? '사용 중인 사진' : '이 사진 선택'}
                  className={cn(
                    'relative aspect-square overflow-hidden rounded-md border border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    used ? 'cursor-not-allowed' : 'hover:border-ink',
                  )}
                >
                  <ResizedPhoto
                    photoUrl={photo.storageKey}
                    resizeWidth={640}
                    alt={photo.caption ?? ''}
                    draggable={false}
                    className={cn('h-full w-full object-cover', used && 'opacity-40')}
                  />
                  {used && (
                    <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-0.5 text-center text-[11px] font-semibold text-white max-md:text-xs">
                      사용 중
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-ghost btn-sm max-md:min-h-11">
            닫기
          </button>
        </div>
        <span role="status" className="sr-only">{busy ? '사진 올리는 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
