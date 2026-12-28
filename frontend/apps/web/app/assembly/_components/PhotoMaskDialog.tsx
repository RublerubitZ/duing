'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';

import { ButtonSpinner } from '@/components/loading/Spinner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { encodePhoto } from '../_lib/compressPhoto';
import { paintMosaic } from '../_lib/mosaic';

type Props = {
  open: boolean;
  label: string;
  /** 지금까지 가린 사진. */
  photo: Blob;
  /** 가리기 전 사진 — '처음으로'가 되돌린다. 기기 안에만 있다. */
  original: Blob;
  onClose: () => void;
  onDone: (masked: Blob) => void;
  /** 가린 사진을 만들지 못했다 — 가리지 않은 사진이 남지 않게 사진을 비워야 한다. */
  onSaveFail: () => void;
};

/** 사진을 문질러 모자이크로 가린다. 가린 결과를 새 이미지로 만들어 바꾸므로 원본은 서버로 가지 않는다. */
export function PhotoMaskDialog({ open, label, photo, original, onClose, onDone, onSaveFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const draw = useCallback(async (source: Blob) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !context) return;
    setIsReady(false);
    setErrorMessage(null);
    const url = URL.createObjectURL(source);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      context.drawImage(image, 0, 0);
      setIsReady(true);
    } catch {
      setErrorMessage('사진을 열지 못했어요. 닫고 다시 시도해 주세요.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  // 창 안의 캔버스는 열릴 때 생긴다 — 붙는 순간 지금 사진을 그린다.
  const attachCanvas = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      canvasRef.current = canvas;
      if (canvas) void draw(photo);
    },
    [draw, photo],
  );
  useEffect(() => {
    if (!open) setIsDirty(false);
  }, [open]);

  const toCanvasPoint = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * canvas.width) / box.width,
      y: ((event.clientY - box.top) * canvas.height) / box.height,
    };
  };
  const rub = (event: PointerEvent<HTMLCanvasElement>) => {
    const context = event.currentTarget.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    const point = toCanvasPoint(event);
    paintMosaic(context, lastPointRef.current ?? point, point);
    lastPointRef.current = point;
    setIsDirty(true);
  };
  const stopRubbing = () => {
    lastPointRef.current = null;
  };

  const save = async () => {
    if (!canvasRef.current) return;
    setIsSaving(true);
    const masked = await encodePhoto(canvasRef.current);
    setIsSaving(false);
    if (masked === null) onSaveFail();
    else onDone(masked);
  };

  // 문지른 뒤 바깥을 누르거나 뒤로 가도 가린 결과를 남긴다 — 그냥 닫으면 가리지 않은 사진이 전송된다.
  const close = () => {
    if (isSaving) return;
    if (isDirty) void save();
    else onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent busy={isSaving} className="max-h-[94dvh] max-w-lg grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-[18px]">{label} 사진 가리기</DialogTitle>
          <DialogDescription className="break-keep">
            가릴 부분을 손가락으로 문질러 주세요. 창을 닫아도 가린 그대로 저장돼요.
          </DialogDescription>
        </DialogHeader>
        <div className="grid place-items-center rounded-md bg-graysoft">
          {/* touch-none — 문지르는 동안 화면이 스크롤되지 않게 한다. */}
          <canvas
            ref={attachCanvas}
            role="img"
            aria-label={`${label} 사진 — 문지른 곳이 모자이크로 가려집니다`}
            className="max-h-[60dvh] max-w-full cursor-crosshair touch-none select-none"
            onPointerDown={(event) => {
              if (!isReady || isSaving || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              rub(event);
            }}
            onPointerMove={(event) => {
              if (lastPointRef.current !== null && event.isPrimary) rub(event);
            }}
            onPointerUp={stopRubbing}
            onPointerCancel={stopRubbing}
          />
        </div>
        {errorMessage && (
          <p role="alert" className="rounded-md bg-coral/10 px-3 py-2 text-[13.5px] text-coral-deep">
            {errorMessage}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setIsDirty(true);
              void draw(original);
            }}
            disabled={!isReady || isSaving}
            className="btn btn-secondary min-h-12"
          >
            처음으로
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!isReady || isSaving}
            className="btn btn-primary min-h-12"
          >
            {isSaving && <ButtonSpinner />}
            가리기 완료
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
