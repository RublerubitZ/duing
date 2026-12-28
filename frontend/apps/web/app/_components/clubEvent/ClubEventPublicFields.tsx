'use client';

import { useEffect, useId, useState } from 'react';
import { Controller, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import type { CreateClubEventInput } from '@duing/schemas';

import { ImageUploader } from '../ImageUploader';
import { isPosterOffSpec } from './posterSpec';

type Props = {
  control: Control<CreateClubEventInput>;
  register: UseFormRegister<CreateClubEventInput>;
  errors: FieldErrors<CreateClubEventInput>;
  onUploadingChange: (isUploading: boolean) => void;
};

/** 공개를 켰을 때만 나오는 칸 — 안내, 포스터(필수), 신청 링크(선택). */
export function ClubEventPublicFields({ control, register, errors, onUploadingChange }: Props) {
  const posterLabelId = useId();
  const linkInputId = useId();

  return (
    <div className="space-y-4">
      <p className="break-keep rounded-xl bg-sage-mist px-4 py-3 text-sm text-ink-deep">
        두잉에 들어온 누구나 볼 수 있어요. 부원 연락처나 부원만 알아야 할 내용은 빼 주세요.
      </p>

      <Controller
        name="posterImageUrl"
        control={control}
        render={({ field }) => (
          // tabIndex -1 + ref — 포스터가 빠진 채 저장하면 react-hook-form 이 이 묶음으로 초점을 옮긴다.
          <div ref={field.ref} tabIndex={-1} role="group" aria-labelledby={posterLabelId} className="outline-none">
            <p id={posterLabelId} className="mb-1.5 text-sm font-semibold text-ink">
              포스터 <span className="text-coral-deep">*</span>
            </p>
            <div className="max-w-[220px]">
              <ImageUploader
                value={field.value ?? ''}
                onChange={field.onChange}
                purpose="GLOBAL_EVENT_COVER"
                aspectRatio="3/4"
                placeholder="포스터를 올려 주세요"
                altText="행사 포스터"
                onUploadingChange={onUploadingChange}
              />
            </div>
            <PosterSpecHint posterUrl={field.value ?? ''} />
            {errors.posterImageUrl && (
              <p role="alert" className="mt-1 text-xs text-coral-deep">{errors.posterImageUrl.message}</p>
            )}
          </div>
        )}
      />

      <div>
        <label htmlFor={linkInputId} className="mb-1.5 block text-sm font-semibold text-ink">
          신청·예매 링크 <span className="text-xs font-normal text-charcoal-3">(선택)</span>
        </label>
        <input
          id={linkInputId}
          type="url"
          maxLength={500}
          placeholder="https://"
          {...register('linkUrl')}
          className="w-full rounded-xl border border-field px-4 py-3 text-sm outline-none focus:border-ink focus:ring-1 focus:ring-ink"
        />
        {errors.linkUrl && <p className="mt-1 text-xs text-coral-deep">{errors.linkUrl.message}</p>}
      </div>
    </div>
  );
}

function PosterSpecHint({ posterUrl }: { posterUrl: string }) {
  const [offSpecUrl, setOffSpecUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!posterUrl) return;
    let isCurrent = true;
    const image = new window.Image();
    image.onload = () => {
      if (isCurrent && isPosterOffSpec(image.naturalWidth, image.naturalHeight)) setOffSpecUrl(posterUrl);
    };
    image.src = posterUrl;
    return () => {
      isCurrent = false;
    };
  }, [posterUrl]);

  return (
    <div className="mt-2 space-y-1 break-keep text-xs text-charcoal-3">
      <p>
        세로 3:4, <strong className="font-semibold text-charcoal-2">1080×1440px 권장</strong> · JPG, PNG, WEBP · 5MB 이하
      </p>
      <p>
        A4 세로나 인스타 세로(4:5) 포스터도 괜찮아요. 목록에서는 가장자리가 조금 잘리고, 상세에서는 전체가 보여요.
      </p>
      {posterUrl !== '' && offSpecUrl === posterUrl && (
        <p role="status" className="font-semibold text-warm-deep">목록에서 많이 잘리거나 흐리게 보일 수 있어요.</p>
      )}
    </div>
  );
}
