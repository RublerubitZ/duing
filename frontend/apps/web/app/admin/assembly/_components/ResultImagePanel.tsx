'use client';

import { useEffect, useState } from 'react';
import type { AdminAssembly } from '@duing/types';

import { createResultImage } from '../_lib/resultImage';
import { FormMessage, PanelCard } from './assemblyUi';

/** 공유용 결과 이미지 — 지금 저장된 값으로 이 기기에서 만들고 서버에는 올리지 않는다. */
export function ResultImagePanel({ assembly }: { assembly: AdminAssembly }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    },
    [imageUrl],
  );

  const create = async () => {
    setIsCreating(true);
    setErrorMessage(null);
    try {
      setImageUrl(URL.createObjectURL(await createResultImage(assembly)));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '이미지를 만들지 못했어요.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <PanelCard
      title="결과 이미지"
      description="지금 저장된 인원과 표결 결과로 공유용 이미지를 만듭니다. 올리기 전에 숫자를 확인해 주세요."
    >
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void create()}
          disabled={isCreating}
          className="btn btn-secondary min-h-11"
        >
          {imageUrl ? '다시 만들기' : '이미지 만들기'}
        </button>
        {imageUrl && (
          <a href={imageUrl} download="학생총회-결과.png" className="btn btn-primary min-h-11">
            이미지 저장
          </a>
        )}
      </div>
      {errorMessage && (
        <div className="mt-3">
          <FormMessage tone="error">{errorMessage}</FormMessage>
        </div>
      )}
      {imageUrl && (
        <>
          <p className="mt-3 break-keep text-[13px] text-charcoal-2">
            저장되지 않으면 아래 이미지를 길게 눌러 저장해 주세요.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 이라 최적화 대상이 아니다. */}
          <img
            src={imageUrl}
            alt="학생총회 결과 이미지 미리보기"
            className="mt-3 w-full max-w-sm rounded-md"
          />
        </>
      )}
    </PanelCard>
  );
}
