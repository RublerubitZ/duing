import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { NoticeImageLightbox } from '@/app/notices/_components/NoticeImageLightbox';

describe('NoticeImageLightbox', () => {
  it('image 가 있으면 해당 src 이미지와 닫기 버튼을 렌더한다', () => {
    render(
      <NoticeImageLightbox image={{ src: 'https://cdn.test/a.jpg', alt: 'A' }} onClose={vi.fn()} />,
    );
    expect(screen.getByTestId('notice-lightbox-image')).toHaveAttribute('src', 'https://cdn.test/a.jpg');
    expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument();
  });

  it('image=null 이면 이미지·닫기 버튼을 렌더하지 않는다', () => {
    render(<NoticeImageLightbox image={null} onClose={vi.fn()} />);
    expect(screen.queryByTestId('notice-lightbox-image')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('닫기 버튼을 누르면 onClose 가 호출된다', () => {
    const onClose = vi.fn();
    render(<NoticeImageLightbox image={{ src: 'https://cdn.test/a.jpg' }} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('이미지에서 시작한 클릭은 onClose 를 부르지 않는다', () => {
    const onClose = vi.fn();
    render(<NoticeImageLightbox image={{ src: 'https://cdn.test/a.jpg', alt: 'A' }} onClose={onClose} />);
    const image = screen.getByTestId('notice-lightbox-image');
    fireEvent.pointerDown(image);
    fireEvent.click(image);
    expect(onClose).not.toHaveBeenCalled();
  });

  const withPreview = { src: 'https://cdn.test/a.jpg', alt: 'A', previewSrc: 'https://cdn.test/a-small.jpg' };

  it('원본만 못 받으면(오프라인 등) 미리보기가 보이게 원본의 깨진 그림을 숨긴다', () => {
    render(<NoticeImageLightbox image={withPreview} onClose={vi.fn()} />);
    fireEvent.error(screen.getByTestId('notice-lightbox-image'));
    expect(screen.getByTestId('notice-lightbox-preview')).toBeInTheDocument();
    expect(screen.getByTestId('notice-lightbox-image')).toHaveClass('opacity-0');
  });

  it('미리보기가 실패하면(한도 초과 402) 그리지 않는다 — 깨진 상자가 여백을 덮어 눌러도 닫히지 않던 문제. 원본까지 실패해도 대체 글자를 남긴다', () => {
    render(<NoticeImageLightbox image={withPreview} onClose={vi.fn()} />);
    fireEvent.error(screen.getByTestId('notice-lightbox-preview'));
    expect(screen.queryByTestId('notice-lightbox-preview')).not.toBeInTheDocument();

    fireEvent.error(screen.getByTestId('notice-lightbox-image'));
    expect(screen.getByRole('img', { name: 'A' })).not.toHaveClass('opacity-0');
  });

  it('다른 이미지로 바뀌거나 닫았다 다시 열면 앞의 실패를 이어받지 않는다', () => {
    const { rerender } = render(<NoticeImageLightbox image={withPreview} onClose={vi.fn()} />);
    fireEvent.error(screen.getByTestId('notice-lightbox-preview'));

    const other = { src: 'https://cdn.test/b.jpg', alt: 'B', previewSrc: 'https://cdn.test/b-small.jpg' };
    rerender(<NoticeImageLightbox image={other} onClose={vi.fn()} />);
    expect(screen.getByTestId('notice-lightbox-preview')).toHaveAttribute('src', other.previewSrc);
    fireEvent.error(screen.getByTestId('notice-lightbox-preview'));

    rerender(<NoticeImageLightbox image={null} onClose={vi.fn()} />);
    rerender(<NoticeImageLightbox image={other} onClose={vi.fn()} />);
    expect(screen.getByTestId('notice-lightbox-preview')).toHaveAttribute('src', other.previewSrc);
  });

  it.each([
    ['미리보기가 없으면(본문 이미지)', undefined],
    ['미리보기 주소가 원본과 같으면(줄여 받지 않는 주소)', 'https://cdn.test/a.jpg'],
  ])('%s 원본 한 장만 그리고, 실패해도 숨기지 않는다', (_label, previewSrc) => {
    render(<NoticeImageLightbox image={{ ...withPreview, previewSrc }} onClose={vi.fn()} />);
    expect(screen.queryByTestId('notice-lightbox-preview')).not.toBeInTheDocument();
    fireEvent.error(screen.getByTestId('notice-lightbox-image'));
    expect(screen.getByTestId('notice-lightbox-image')).not.toHaveClass('opacity-0');
  });

  it('배경(이미지 영역 여백)에서 시작한 클릭은 onClose 를 부른다', () => {
    const onClose = vi.fn();
    render(<NoticeImageLightbox image={{ src: 'https://cdn.test/a.jpg', alt: 'A' }} onClose={onClose} />);
    const backdrop = screen.getByTestId('notice-lightbox-backdrop');
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalled();
  });
});
