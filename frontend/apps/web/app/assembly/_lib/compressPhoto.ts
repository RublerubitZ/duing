/** 서버의 사진 한도와 같다. */
export const PHOTO_MAX_BYTES = 512 * 1024;
/** 앞 크기에서 품질을 다 낮춰도 넘칠 때만 다음 크기로 줄인다. */
const MAX_EDGES_PX = [1600, 1200];
const JPEG_QUALITIES = [0.85, 0.7, 0.55, 0.4];

/** 캔버스를 512KB 이하 JPEG 로 만든다. 품질을 다 낮춰도 넘치면 null. */
export async function encodePhoto(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const quality of JPEG_QUALITIES) {
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (compressed !== null && compressed.size <= PHOTO_MAX_BYTES) return compressed;
  }
  return null;
}

/**
 * 올릴 사진을 긴 변 1600px(넘치면 1200px)·512KB 이하 JPEG 로 줄인다. 캔버스에 다시 그리므로 촬영 위치 등 EXIF 도 사라진다.
 * 실패하면 화면에 그대로 보여 줄 문구를 담아 던진다.
 */
export async function compressPhoto(file: File): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = sourceUrl;
    try {
      await image.decode();
    } catch {
      throw new Error(
        '이 사진은 읽을 수 없어요. 아이폰 HEIC 사진이라면 화면을 캡처해 올리거나 JPG·PNG 사진을 골라 주세요.',
      );
    }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context !== null) {
      for (const maxEdge of MAX_EDGES_PX) {
        const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        // JPEG 는 투명을 담지 못해 검게 나온다 — 흰 바탕을 먼저 깐다.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const compressed = await encodePhoto(canvas);
        if (compressed !== null) return compressed;
      }
    }
    throw new Error('사진 크기를 줄이지 못했어요. 다른 사진을 골라 주세요.');
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
