import { fn, screen } from 'storybook/test';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import preview from '../../.storybook/preview';

const meta = preview.type<{ args: { onSelect: () => void } }>().meta({
  args: { onSelect: fn() },
  render: ({ onSelect }) => (
    <DropdownMenu>
      <DropdownMenuTrigger className="btn btn-secondary btn-sm">더 보기</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>모집 관리</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onSelect}>수정</DropdownMenuItem>
        <DropdownMenuItem onSelect={onSelect} disabled>
          마감
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSelect} className="text-danger">
          삭제
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
});

export const Closed = meta.story({});
export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '더 보기' }));
    await screen.findByRole('menuitem', { name: '수정' });
  },
});
