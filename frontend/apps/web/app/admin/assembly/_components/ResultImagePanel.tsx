'use client';

import { useEffect, useState } from 'react';
import type { AdminAssembly } from '@duing/types';

import { createResultImage, resultLines } from '../_lib/resultImage';
import { FormMessage, PanelCard } from './assemblyUi';

/** 공유용 결과 이미지 — 지금 저장된 값으로 이 기기에서 만들고 서버에는 올리지 않는다. */
export function ResultImagePanel({ assembly }: { assembly: AdminAssembly }) {
  const [image, setImage] = useState<{ url: string; content: string } | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 그사이 인원이나 표결 결과가 바뀌면 옛 이미지를 감춘다 — 틀린 결과가 퍼지지 않게 한다.
  const content = JSON.stringify(resultLines(assembly));
  const imageUrl = image?.content === content ? image.url : null;
  const isOutdated = image !== null && imageUrl === null;

  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.url);
    },
    [image],
  );

  const create = async () => {
    setIsCreating(true);
    setErrorMessage(null);
    try {
      const blob = await createResultImage(assembly);
      setImage({ url: URL.createObjectURL(blob), content });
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
          {image ? '다시 만들기' : '이미지 만들기'}
        </button>
        {imageUrl && (
          <a href={imageUrl} download="학생총회-결과.png" className="btn btn-primary min-h-11">
            이미지 저장
          </a>
        )}
      </div>
      {isOutdated && (
        <p role="status" className="mt-3 break-keep text-[13px] text-charcoal-2">
          내용이 바뀌었어요. 이미지를 다시 만들어 주세요.
        </p>
      )}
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
