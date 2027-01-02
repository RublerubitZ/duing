import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockImageUploader = vi.fn();
vi.mock('../../../app/_components/ImageUploader', () => ({
  ImageUploader: (props: {
    value: string;
    onChange: (url: string) => void;
    purpose: string;
    aspectRatio?: string;
    placeholder?: string;
  }) => {
    mockImageUploader(props);
    return (
      <input
        data-testid="logo-uploader"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    );
  },
}));

vi.mock('@duing/hooks', () => ({
  useCreateClubMutation: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
  useAdminUserSearchQuery: () => ({ data: undefined, isLoading: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { AdminClubCreateForm } from '../../../app/admin/clubs/new/_components/AdminClubCreateForm';

describe('AdminClubCreateForm', () => {
  beforeEach(() => {
    mockImageUploader.mockReset();
  });

  it('로고 이미지 영역에 ImageUploader 가 purpose="LOGO" + aspectRatio="1/1" 로 렌더된다', () => {
    render(<AdminClubCreateForm />);
    expect(screen.getByTestId('logo-uploader')).toBeInTheDocument();
    const lastCall = mockImageUploader.mock.calls.at(-1)?.[0];
    expect(lastCall?.purpose).toBe('LOGO');
    expect(lastCall?.aspectRatio).toBe('1/1');
  });

  it('URL input 이 더 이상 존재하지 않는다', () => {
    const { container } = render(<AdminClubCreateForm />);
    expect(container.querySelector('input[type="url"]')).toBeNull();
  });

  it('ImageUploader onChange 가 호출되면 다음 렌더에 새 value 가 전달된다', () => {
    render(<AdminClubCreateForm />);
    const input = screen.getByTestId('logo-uploader');
    fireEvent.change(input, { target: { value: 'https://storage.example.com/x.jpg' } });
    const lastCall = mockImageUploader.mock.calls.at(-1)?.[0];
    expect(lastCall?.value).toBe('https://storage.example.com/x.jpg');
  });

  it('중앙동아리 체크를 해제하면 단과대학과 학과 입력이 나타난다', () => {
    render(<AdminClubCreateForm />);
    expect(screen.getByText('단과대학')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('예: 회계학과 (선택)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.queryByPlaceholderText('예: 회계학과 (선택)')).toBeNull();
    expect(screen.getByText('분과')).toBeInTheDocument();
  });

  it('단과대학을 고르지 않고 제출하면 단과대학 선택을 요구한다', () => {
    render(<AdminClubCreateForm />);
    fireEvent.change(screen.getByPlaceholderText('예: 두잉 코딩 동아리'), {
      target: { value: '회계연구회' },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));

    expect(screen.getByText('단과대 동아리는 단과대학을 선택해주세요.')).toBeInTheDocument();
  });

  // 운영진 정보 폼은 소개글이 1,500자를 넘으면 어떤 항목도 저장하지 못한다 — 여기서 더 길게 만들어 주면 안 된다.
  it('설명 칸은 1,500자까지만 받는다', () => {
    render(<AdminClubCreateForm />);
    expect(screen.getByPlaceholderText('동아리 소개 (선택)')).toHaveAttribute('maxlength', '1500');
  });

  it('설명이 1,500자를 넘으면 등록하지 않고 줄이라고 알린다', () => {
    render(<AdminClubCreateForm />);
    fireEvent.change(screen.getByPlaceholderText('예: 두잉 코딩 동아리'), {
      target: { value: '회계연구회' },
    });
    // maxLength 를 거치지 않고 들어온 긴 값(자동 입력 등)은 제출에서 막는다.
    fireEvent.change(screen.getByPlaceholderText('동아리 소개 (선택)'), {
      target: { value: '가'.repeat(1501) },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));

    expect(screen.getByText('설명은 1,500자 이하여야 합니다.')).toBeInTheDocument();
  });

  it('설명이 딱 1,500자면 길이로는 막지 않는다', () => {
    render(<AdminClubCreateForm />);
    fireEvent.change(screen.getByPlaceholderText('예: 두잉 코딩 동아리'), {
      target: { value: '회계연구회' },
    });
    fireEvent.change(screen.getByPlaceholderText('동아리 소개 (선택)'), {
      target: { value: '가'.repeat(1500) },
    });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));

    expect(screen.queryByText('설명은 1,500자 이하여야 합니다.')).toBeNull();
    // 제출 검사가 실제로 돌았는지 — 길이를 지나 다음 검사에서 멈춘다.
    expect(screen.getByText('단과대 동아리는 단과대학을 선택해주세요.')).toBeInTheDocument();
  });

  // 붙여 넣은 글이 상한에서 말없이 잘리면 모르고 등록한다 — 얼마나 찼는지 보여 준다.
  it('설명 칸 아래에 지금 글자 수와 상한을 보여 준다', () => {
    render(<AdminClubCreateForm />);
    expect(screen.getByText('0 / 1,500')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('동아리 소개 (선택)'), {
      target: { value: '가'.repeat(1500) },
    });
    expect(screen.getByText('1,500 / 1,500')).toBeInTheDocument();
  });
});
