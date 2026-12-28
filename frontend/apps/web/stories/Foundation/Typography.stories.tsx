import preview from '../../.storybook/preview';

// DESIGN.md 의 타입 스케일(Font Guide) 표. Medium 500 은 쓰지 않는다.
const TYPE_SCALE = [
  { style: 'Display / XL', className: 'text-[72px] font-extrabold tracking-tightest leading-[1.28]' },
  { style: 'Display / L', className: 'text-[64px] font-extrabold tracking-tightest leading-[1.28]' },
  { style: 'Heading / H1', className: 'text-[48px] font-bold tracking-tightest leading-[1.1]' },
  { style: 'Heading / H2', className: 'text-[36px] font-bold tracking-tightest leading-[1.1]' },
  { style: 'Heading / H3', className: 'text-[28px] font-bold tracking-tightest leading-[1.1]' },
  { style: 'Heading / H4', className: 'text-[24px] font-semibold tracking-tightest leading-[1.1]' },
  { style: 'Label / Navigation', className: 'text-[20px] font-semibold' },
  { style: 'Label / Large', className: 'text-[18px] font-semibold' },
  { style: 'Label / Medium', className: 'text-[16px] font-semibold' },
  { style: 'Body / Large', className: 'text-[18px]' },
  { style: 'Body / Medium', className: 'text-[16px]' },
  { style: 'Body / Small', className: 'text-[14px]' },
  { style: 'Caption / Regular', className: 'text-[12px]' },
];

const meta = preview.meta({});

export const TypeScale = meta.story({
  render: () => (
    <ul className="space-y-5">
      {TYPE_SCALE.map(({ style, className }) => (
        <li key={style}>
          <p className="text-xs text-charcoal-3">{style}</p>
          <p className={`text-ink-deep ${className}`}>동아리를 찾다 123</p>
        </li>
      ))}
    </ul>
  ),
});

export const TabularNumbers = meta.story({
  render: () => (
    <ul className="tabular-nums text-[15px]">
      <li>1,111,111원</li>
      <li>8,888,888원</li>
    </ul>
  ),
});
