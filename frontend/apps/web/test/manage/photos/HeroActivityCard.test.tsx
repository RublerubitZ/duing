import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockCreateMutateAsync = vi.fn();
const mockUpdateMutateAsync = vi.fn();
const mockDeleteMutateAsync = vi.fn();

vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useCreateHeroActivityMutation: () => ({
    mutateAsync: mockCreateMutateAsync,
    isPending: false,
    isError: false,
    error: null,
  }),
  useUpdateHeroActivityMutation: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: false,
    isError: false,
    error: null,
  }),
  useDeleteHeroActivityMutation: () => ({
    mutateAsync: mockDeleteMutateAsync,
    isPending: false,
    isError: false,
    error: null,
  }),
}));

import { HeroActivityCard } from '@/app/_components/HeroActivityCard';
import { HeroActivityEditor } from '../../../app/manage/clubs/[clubId]/photos/_components/HeroActivityEditor';

beforeEach(() => {
  mockCreateMutateAsync.mockReset().mockResolvedValue(undefined);
  mockUpdateMutateAsync.mockReset().mockResolvedValue(undefined);
  mockDeleteMutateAsync.mockReset().mockResolvedValue(undefined);
});

describe('HeroActivityCard', () => {
  it('번호 배지·플레이스홀더(빈 제목/사진)와 입력된 제목·설명을 렌더한다', () => {
    const { rerender } = render(
      <HeroActivityCard slotNumber={3} imageUrl={null} title="" description="" />,
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('사진을 선택하세요')).toBeInTheDocument();
    expect(screen.getByText('제목')).toBeInTheDocument();

    rerender(
      <HeroActivityCard
        slotNumber={3}
        imageUrl="https://cdn.example.com/a.jpg"
        title="봄 워크숍"
        description="1박 2일 신입 MT"
      />,
    );
    expect(screen.getByText('봄 워크숍')).toBeInTheDocument();
    expect(screen.getByText('1박 2일 신입 MT')).toBeInTheDocument();
  });

  it('slotNumber 미전달 시 번호 배지를 렌더하지 않는다(학생 화면)', () => {
    render(<HeroActivityCard imageUrl="a.jpg" title="데모데이" description="설명" />);
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('size big 이면 제목이 확대 스케일로 렌더된다', () => {
    render(<HeroActivityCard imageUrl="a.jpg" title="데모데이" description="설명" size="big" />);
    expect(screen.getByText('데모데이').className).toContain('text-[22px]');
  });

  it('showImage=false 면 이미지를 그리지 않고 제목·설명은 그린다(상세의 ISR 시드 동안)', () => {
    const { container } = render(
      <HeroActivityCard imageUrl="a.jpg" title="데모데이" description="설명" showImage={false} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('데모데이')).toBeInTheDocument();
    expect(screen.getByText('설명')).toBeInTheDocument();
  });

  it('showImage=false 면 사진이 없어도 "사진을 선택하세요" 를 그리지 않는다', () => {
    render(<HeroActivityCard imageUrl={null} title="데모데이" description="설명" showImage={false} />);
    expect(screen.queryByText('사진을 선택하세요')).not.toBeInTheDocument();
  });

  it('showImage 를 넘기지 않으면 지금처럼 이미지를 그린다(콘솔 화면 호환)', () => {
    const { container } = render(<HeroActivityCard imageUrl="a.jpg" title="데모데이" description="설명" />);
    expect(container.querySelector('img[src="a.jpg"]')).not.toBeNull();
  });

  it('이미지는 클라이언트 마운트 때 로드 전 투명이고 load 뒤 전이로 드러난다 — 상세 대표 활동 사진이 튀어나오지 않게(§6.2)', () => {
    const completeGetter = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
    try {
      const { container } = render(<HeroActivityCard imageUrl="a.jpg" title="데모데이" description="설명" />);
      const image = container.querySelector('img[src="a.jpg"]');
      expect(image).not.toBeNull();
      expect(image).toHaveClass('opacity-0');
      expect(image).toHaveClass('absolute', 'inset-0', 'object-cover');

      if (image) fireEvent.load(image);
      expect(image).not.toHaveClass('opacity-0');
      expect(image).toHaveClass('opacity-100', 'transition-opacity', 'duration-200', 'ease-duing');
    } finally {
      completeGetter.mockRestore();
    }
  });
});

describe('HeroActivityCard — 줄인 사진이 실패할 때', () => {
  it('원본으로 바꿔 받는 동안 투명하게 두고, 원본이 오면 드러낸다 — 깨진 그림이 비치지 않게', () => {
    const storageKey = 'https://files.duings.com/photos/a.jpg';
    const completeGetter = vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false);
    try {
      render(<HeroActivityCard imageUrl={storageKey} title="데모데이" description="설명" />);
      const image = screen.getByAltText('데모데이');
      expect(image).toHaveAttribute('src', `/_next/image?url=${encodeURIComponent(storageKey)}&w=1080&q=75`);

      fireEvent.error(image);
      expect(image).toHaveAttribute('src', storageKey);
      expect(image).toHaveClass('opacity-0');

      fireEvent.load(image);
      expect(image).not.toHaveClass('opacity-0');
    } finally {
      completeGetter.mockRestore();
    }
  });
});

describe('HeroActivityEditor (신규 슬롯)', () => {
  it('제목이 비어 있으면 인라인 에러를 보이고 create 를 호출하지 않는다', () => {
    render(
      <HeroActivityEditor
        clubId={1}
        slotNumber={2}
        hero={null}
        pendingPhoto={{ clubPhotoId: 55, storageKey: 'k/55.jpg' }}
        dragHandle={<span data-testid="handle" />}
        onPickPhoto={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText('설명'), { target: { value: '설명입니다' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(screen.getByText('제목을 입력해주세요.')).toBeInTheDocument();
    expect(mockCreateMutateAsync).not.toHaveBeenCalled();
  });

  it('저장 성공 시 displayOrder=slotNumber 페이로드로 create 를 호출하고 onSaved 를 부른다', async () => {
    const onSaved = vi.fn();
    render(
      <HeroActivityEditor
        clubId={1}
        slotNumber={4}
        hero={null}
        pendingPhoto={{ clubPhotoId: 77, storageKey: 'k/77.jpg' }}
        dragHandle={<span data-testid="handle" />}
        onPickPhoto={() => {}}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '여름 캠프' } });
    fireEvent.change(screen.getByLabelText('설명'), { target: { value: '해변에서 1박' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() =>
      expect(mockCreateMutateAsync).toHaveBeenCalledWith({
        clubPhotoId: 77,
        title: '여름 캠프',
        description: '해변에서 1박',
        displayOrder: 4,
      }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});
