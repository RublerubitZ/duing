import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { encodePhotoMock } = vi.hoisted(() => ({ encodePhotoMock: vi.fn() }));
vi.mock('@/app/assembly/_lib/compressPhoto', () => ({ encodePhoto: encodePhotoMock }));
vi.mock('@/app/assembly/_lib/mosaic', () => ({ paintMosaic: vi.fn() }));

import { PhotoMaskDialog } from '@/app/assembly/_components/PhotoMaskDialog';

const handlers = { onClose: vi.fn(), onDone: vi.fn(), onSaveFail: vi.fn() };
const PHOTO = new Blob(['original']);

beforeEach(() => {
  // jsdom 에는 캔버스·이미지 해석·포인터 캡처가 없다.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
  HTMLImageElement.prototype.decode = vi.fn().mockResolvedValue(undefined);
  HTMLElement.prototype.setPointerCapture = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  encodePhotoMock.mockReset();
  Object.values(handlers).forEach((handler) => handler.mockReset());
});

async function openDialog() {
  render(<PhotoMaskDialog open label="학생증" photo={PHOTO} original={PHOTO} {...handlers} />);
  await waitFor(() => expect(screen.getByRole('button', { name: '가리기 완료' })).toBeEnabled());
}
const rub = () => fireEvent.pointerDown(screen.getByRole('img'), { pointerId: 1, isPrimary: true });

describe('PhotoMaskDialog', () => {
  it('문지른 뒤 그냥 닫아도 가린 사진을 넘긴다', async () => {
    const masked = new Blob(['masked']);
    encodePhotoMock.mockResolvedValue(masked);
    await openDialog();
    rub();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(handlers.onDone).toHaveBeenCalledWith(masked));
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it('문지르지 않고 닫으면 사진을 다시 만들지 않는다', async () => {
    await openDialog();
    await userEvent.keyboard('{Escape}');

    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    expect(encodePhotoMock).not.toHaveBeenCalled();
  });

  it('가린 사진을 만들지 못하면 원본을 두지 않고 비우게 한다', async () => {
    encodePhotoMock.mockResolvedValue(null);
    await openDialog();
    rub();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(handlers.onSaveFail).toHaveBeenCalledTimes(1));
    expect(handlers.onDone).not.toHaveBeenCalled();
  });
});
