'use client';

import { useEffect, useRef, useState, type ChangeEvent, type Ref } from 'react';

import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { compressPhoto } from '../_lib/compressPhoto';
import { PhotoMaskDialog } from './PhotoMaskDialog';

type Props = {
  id: string;
  label: string;
  guide: string;
  error: string | undefined;
  disabled: boolean;
  hidden: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onChange: (photo: Blob) => void;
  /** 새 사진을 읽지 못했다 — 앞서 고른 사진도 비워야 엉뚱한 사진이 올라가지 않는다. */
  onFail: (message: string) => void;
  onBusyChange: (busy: boolean) => void;
};

/** 사진 한 장 고르기·미리보기·모자이크로 가리기. */
export function PhotoField({ id, label, guide, error, disabled, hidden, buttonRef, onChange, onFail, onBusyChange }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [original, setOriginal] = useState<Blob | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [maskOpen, setMaskOpen] = useState(false);

  // 미리보기 주소는 사진을 바꾸거나 화면을 떠날 때 놓아 준다.
  useEffect(() => {
    if (photo === null) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const clearPhoto = (message: string) => {
    setOriginal(null);
    setPhoto(null);
    onFail(message);
  };

  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    onBusyChange(true);
    try {
      const compressed = await compressPhoto(file);
      setOriginal(compressed);
      setPhoto(compressed);
      onChange(compressed);
    } catch (compressError) {
      clearPhoto(extractErrorMessage(compressError) ?? '사진을 읽지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      setIsCompressing(false);
      onBusyChange(false);
      // 같은 파일을 다시 골라도 change 가 일어나게 비운다.
      input.value = '';
    }
  };

  return (
    <div hidden={hidden} role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-guide ${id}-error`}>
      <p id={`${id}-label`} className="mb-1.5 text-sm font-semibold text-ink">
        {label} 사진 <span className="text-coral-deep">*</span>
      </p>
      <p id={`${id}-guide`} className="mb-3 break-keep text-[13.5px] text-charcoal-2">
        {guide}
      </p>
      {previewUrl !== null && (
        // ph-no-capture — 학생증·영수증이 화면 자동 수집에 실리지 않게 한다.
        // eslint-disable-next-line @next/next/no-img-element -- 기기 안 blob 미리보기라 next/image 최적화 대상이 아니다.
        <img
          src={previewUrl}
          alt={`올릴 ${label} 사진 미리보기`}
          className="ph-no-capture mb-3 max-h-72 w-full rounded-md border border-line bg-graysoft object-contain"
        />
      )}
      <input
        ref={fileInputRef}
        data-testid={`${id}-input`}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => void selectPhoto(event)}
      />
      <div className="flex gap-2">
        <button
          ref={buttonRef}
          type="button"
          aria-label={`${label} 사진 ${photo === null ? '고르기' : '다시 고르기'}`}
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isCompressing}
          className="btn btn-secondary min-h-11 flex-1"
        >
          {isCompressing && <ButtonSpinner />}
          {photo === null ? '사진 고르기' : '다시 고르기'}
        </button>
        {photo !== null && (
          <button
            type="button"
            aria-label={`${label} 사진 가리기`}
            onClick={() => setMaskOpen(true)}
            disabled={disabled || isCompressing}
            className="btn btn-secondary min-h-11 flex-1"
          >
            문질러서 가리기
          </button>
        )}
      </div>
      <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-coral-deep empty:hidden">
        {error}
      </p>
      {photo !== null && original !== null && (
        <PhotoMaskDialog
          open={maskOpen}
          label={label}
          photo={photo}
          original={original}
          onClose={() => setMaskOpen(false)}
          onDone={(masked) => {
            setPhoto(masked);
            onChange(masked);
            setMaskOpen(false);
          }}
          onSaveFail={() => {
            setMaskOpen(false);
            clearPhoto('가린 사진을 저장하지 못했어요. 사진을 다시 골라 주세요.');
          }}
        />
      )}
    </div>
  );
}
