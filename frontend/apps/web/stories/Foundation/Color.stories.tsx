import preview from '../../.storybook/preview';

import { colorGroups, type Token } from './tokens';

function ColorGroup({ name, tokens }: { name: string; tokens: Token[] }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-[15px]">{name}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {tokens.map((token) => (
          <li key={token.name}>
            <div className="h-14 rounded-md border border-line" style={{ background: token.value }} />
            <p className="mt-1 text-xs font-semibold text-charcoal">{token.name}</p>
            <p className="break-all text-xs text-charcoal-3">{token.value}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const meta = preview.meta({});

export const Palette = meta.story({
  render: () => (
    <>
      {colorGroups.map((group) => (
        <ColorGroup key={group.name} {...group} />
      ))}
    </>
  ),
});
