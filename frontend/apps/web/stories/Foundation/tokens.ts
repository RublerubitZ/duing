import tailwindConfig from '../../tailwind.config';

export type Token = { name: string; value: string };

// 값을 따로 적지 않고 tailwind.config.ts 를 그대로 읽는다 — 토큰이 바뀌면 견본도 함께 바뀐다.
const flatten = (value: unknown, name: string): Token[] => {
  if (typeof value === 'string') return [{ name, value: value.replace('<alpha-value>', '1') }];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    flatten(child, key === 'DEFAULT' ? name : `${name}-${key}`),
  );
};

const extended = tailwindConfig.theme?.extend;

export const colorGroups = Object.entries(extended?.colors ?? {}).map(([name, value]) => ({
  name,
  tokens: flatten(value, name),
}));
export const radiusTokens = flatten(extended?.borderRadius, 'rounded');
export const shadowTokens = flatten(extended?.boxShadow, 'shadow');
