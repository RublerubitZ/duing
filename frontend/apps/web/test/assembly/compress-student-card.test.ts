import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { compressStudentCard, STUDENT_CARD_MAX_BYTES } from '@/app/assembly/_lib/compressStudentCard';

const attempts: Array<{ width: number; height: number; quality: number | undefined }> = [];
let sizeOf: (width: number, quality: number | undefined) => number;

beforeEach(() => {
  attempts.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:source');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      naturalWidth = 4000;
      naturalHeight = 3000;
      decode = async () => undefined;
    },
  );
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }),
    toBlob(callback: BlobCallback, type: string, quality?: number) {
      attempts.push({ width: canvas.width, height: canvas.height, quality });
      callback(new Blob([new Uint8Array(sizeOf(canvas.width, quality))], { type }));
    },
  };
  vi.stubGlobal('document', { createElement: () => canvas });
});
afterEach(() => vi.unstubAllGlobals());

const source = new File(['x'], 'card.jpg', { type: 'image/jpeg' });

it('한도(512KB)에 딱 맞으면 처음 크기·품질을 쓴다', async () => {
  sizeOf = () => 512 * 1024;
  expect((await compressStudentCard(source)).size).toBe(STUDENT_CARD_MAX_BYTES);
  expect(attempts).toEqual([{ width: 1600, height: 1200, quality: 0.85 }]);
});

it('1600px 에서 품질 0.4 로도 넘치면 1200px 로 줄여 다시 시도한다', async () => {
  sizeOf = (width) => (width > 1200 ? STUDENT_CARD_MAX_BYTES + 1 : 1000);
  await compressStudentCard(source);
  expect(attempts.at(-2)).toEqual({ width: 1600, height: 1200, quality: 0.4 });
  expect(attempts.at(-1)).toEqual({ width: 1200, height: 900, quality: 0.85 });
});

it('그래도 넘치면 안내와 함께 실패하고 원본 주소를 거둔다', async () => {
  sizeOf = () => STUDENT_CARD_MAX_BYTES + 1;
  await expect(compressStudentCard(source)).rejects.toThrow('사진 크기를 줄이지 못했어요.');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
});
