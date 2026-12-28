import { expect, fn } from 'storybook/test';

import { ButtonSpinner } from '@/components/loading/Spinner';

import preview from '../../.storybook/preview';

type ButtonArgs = {
  label: string;
  variant: 'btn-primary' | 'btn-secondary' | 'btn-ghost' | 'btn-danger' | 'btn-danger-quiet';
  size: '' | 'btn-big' | 'btn-sm';
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

// 버튼은 컴포넌트가 아니라 .btn 클래스 조합으로 쓴다(DESIGN.md).
const meta = preview.type<{ args: ButtonArgs }>().meta({
  args: { label: '지원하기', variant: 'btn-primary', size: '', disabled: false, loading: false, onClick: fn() },
  argTypes: {
    variant: {
      description: 'globals.css 의 버튼 변형 클래스',
      control: 'select',
      options: ['btn-primary', 'btn-secondary', 'btn-ghost', 'btn-danger', 'btn-danger-quiet'],
    },
    size: { description: '비우면 기본 크기', control: 'inline-radio', options: ['', 'btn-big', 'btn-sm'] },
    loading: { description: '처리 중 — 스피너를 붙이고 누를 수 없게 한다' },
  },
  render: ({ label, variant, size, disabled, loading, onClick }) => (
    <button type="button" className={`btn ${variant} ${size}`} disabled={disabled || loading} onClick={onClick}>
      {loading && <ButtonSpinner />}
      {label}
    </button>
  ),
});

export const Primary = meta.story({});
export const Secondary = meta.story({ args: { variant: 'btn-secondary' } });
export const Ghost = meta.story({ args: { variant: 'btn-ghost' } });
export const Danger = meta.story({ args: { variant: 'btn-danger', label: '삭제' } });
export const DangerQuiet = meta.story({ args: { variant: 'btn-danger-quiet', label: '정지' } });
export const Big = meta.story({ args: { size: 'btn-big' } });
export const Small = meta.story({ args: { size: 'btn-sm' } });
export const Disabled = meta.story({ args: { disabled: true } });
export const Loading = meta.story({ args: { loading: true } });

// 두잉 CSS 가 실제로 적용됐는지 확인한다 — 깨지면 다른 스토리의 모양도 믿을 수 없다.
export const CssCheck = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: '지원하기' });
    await expect(getComputedStyle(button).backgroundColor).toBe('rgb(31, 74, 54)');
    await expect(getComputedStyle(button).fontFamily).toContain('Pretendard');
  },
});
