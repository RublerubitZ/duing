import preview from '../../.storybook/preview';

// 기본 단위는 4px(Tailwind 기본). 두잉이 더한 값은 page-top(상단바 아래 첫 여백) 하나다.
const SPACINGS = ['4px', '8px', '12px', '16px', '20px', '24px', '40px', 'var(--page-top)'];

const meta = preview.meta({});

export const Spacing = meta.story({
  render: () => (
    <ul className="space-y-3">
      {SPACINGS.map((width) => (
        <li key={width} className="flex items-center gap-4 text-xs">
          <span className="w-32 shrink-0 font-semibold text-charcoal">{width}</span>
          <span className="h-4 bg-sage" style={{ width }} />
        </li>
      ))}
    </ul>
  ),
});
