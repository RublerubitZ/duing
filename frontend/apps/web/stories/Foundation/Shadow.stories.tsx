import preview from '../../.storybook/preview';

import { shadowTokens } from './tokens';

const meta = preview.meta({});

export const Shadow = meta.story({
  render: () => (
    <ul className="grid gap-12 p-6 sm:grid-cols-2">
      {shadowTokens.map((token) => (
        <li key={token.name} className="rounded-lg bg-paper p-6 text-xs" style={{ boxShadow: token.value }}>
          <p className="font-semibold text-charcoal">{token.name}</p>
          <p className="mt-1 text-charcoal-3">{token.value}</p>
        </li>
      ))}
    </ul>
  ),
});
