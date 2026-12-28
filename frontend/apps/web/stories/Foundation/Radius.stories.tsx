import preview from '../../.storybook/preview';

import { radiusTokens } from './tokens';

const meta = preview.meta({});

export const Radius = meta.story({
  render: () => (
    <ul className="flex flex-wrap gap-5">
      {radiusTokens.map((token) => (
        <li key={token.name} className="text-xs">
          <div className="h-24 w-24 border border-field bg-paper" style={{ borderRadius: token.value }} />
          <p className="mt-1 font-semibold text-charcoal">{token.name}</p>
          <p className="text-charcoal-3">{token.value}</p>
        </li>
      ))}
    </ul>
  ),
});
