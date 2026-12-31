import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ImageUploader } from '@/app/_components/ImageUploader';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const renderUploader = (props: { value: string; compactOnMobile?: boolean }) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiClientProvider client={apiClient}>
        <ImageUploader onChange={vi.fn()} purpose="NOTICE_COVER" placeholder="이미지를 올려 주세요" {...props} />
      </ApiClientProvider>
    </QueryClientProvider>,
  ).container;

describe('ImageUploader — 모바일 작은 칸', () => {
  it.each(['', 'https://files.duings.com/notice/cover/1.png'])('기본값은 모바일 전용 모양이 없다 (%s)', (value) => {
    expect(renderUploader({ value }).innerHTML).not.toContain('max-md:');
    expect(screen.queryAllByText('이미지를 올려 주세요')).toHaveLength(value ? 0 : 1);
  });

  it('작은 칸에서는 안내 문구를 버튼 위에 적는다', () => {
    const emptyUploader = renderUploader({ value: '', compactOnMobile: true });
    const guide = screen.getByRole('button', { name: '업로드' }).previousElementSibling;
    expect(guide).toHaveTextContent('이미지를 올려 주세요');
    expect(guide).toHaveClass('md:hidden');
    expect(emptyUploader.firstElementChild).toHaveClass('max-md:grid-cols-[112px_minmax(0,1fr)]');
  });

  it('이미지가 있으면 교체·제거만 옆에 둔다', () => {
    renderUploader({ value: 'https://files.duings.com/notice/cover/1.png', compactOnMobile: true });
    expect(screen.queryByText('이미지를 올려 주세요')).toBeNull();
    expect(screen.getByRole('button', { name: '교체' })).toHaveClass('max-md:min-h-11');
    expect(screen.getByRole('button', { name: '제거' })).toHaveClass('max-md:min-h-11');
  });
});
