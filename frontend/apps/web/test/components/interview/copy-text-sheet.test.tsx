import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { CopyTextSheet } from '@/components/interview/CopyTextSheet';

const stubClipboard = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));

afterEach(() => vi.unstubAllGlobals());

const renderSheet = (onClose = vi.fn()) => {
  render(<CopyTextSheet title="명단 복사" text={'첫 줄\n둘째 줄'} note="이름과 시간만 넣습니다." onClose={onClose} />);
  return onClose;
};

describe('CopyTextSheet — 글을 미리 보고 복사하는 시트', () => {
  it('보이는 글을 줄바꿈까지 그대로 복사하고 복사됨을 알린다', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    renderSheet();
    expect(screen.getByRole('dialog', { name: '명단 복사' })).toHaveAccessibleDescription('이름과 시간만 넣습니다.');
    expect(screen.getByText(/첫 줄/).textContent).toBe('첫 줄\n둘째 줄');
    fireEvent.click(screen.getByRole('button', { name: '복사하기' }));
    expect(await screen.findByRole('button', { name: '복사됨' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('첫 줄\n둘째 줄');
  });

  it('복사하지 못하면 직접 복사하라고 알리고, 다시 눌러 성공하면 안내가 사라진다', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    writeText.mockRejectedValueOnce(new Error('NotAllowedError'));
    stubClipboard(writeText);
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: '복사하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('복사하지 못했습니다. 글을 길게 눌러 직접 복사해 주세요.');
    fireEvent.click(screen.getByRole('button', { name: '복사하기' }));
    expect(await screen.findByRole('button', { name: '복사됨' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('닫으면 부른 쪽에 알린다', () => {
    const onClose = renderSheet();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
