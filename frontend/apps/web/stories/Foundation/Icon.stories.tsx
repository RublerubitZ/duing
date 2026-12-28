import { Bell, Calendar, Image as ImageIcon, Info, LayoutDashboard, Search, Users, Wallet } from 'lucide-react';

import { BrandIcon } from '@/app/_components/BrandIcon';
import { SNS_BRANDS } from '@/app/_lib/snsPlatform';

import preview from '../../.storybook/preview';

const meta = preview.meta({});

// 일반 UI 아이콘은 lucide-react.
export const Interface = meta.story({
  render: () => (
    <ul className="flex flex-wrap gap-5 text-ink-deep">
      {[LayoutDashboard, Users, Wallet, Calendar, ImageIcon, Info, Search, Bell].map((Icon) => (
        <li key={Icon.displayName}>
          <Icon size={19} strokeWidth={1.8} aria-label={Icon.displayName} />
        </li>
      ))}
    </ul>
  ),
});

// 브랜드 로고는 BrandIcon 으로만 쓴다.
export const Brand = meta.story({
  render: () => (
    <ul className="flex flex-wrap gap-5 text-ink-deep">
      {[...SNS_BRANDS, null].map((brand) => (
        <li key={brand ?? 'LINK'} className="flex flex-col items-center gap-1.5 text-xs">
          <BrandIcon brand={brand} className="h-5 w-5" />
          {brand ?? 'LINK'}
        </li>
      ))}
    </ul>
  ),
});
