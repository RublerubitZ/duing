import { useState } from 'react';
import { expect, fn } from 'storybook/test';

import { Pagination } from '@/components/Pagination';

import preview from '../../.storybook/preview';

const meta = preview.meta({
  component: Pagination,
  args: { page: 0, totalPages: 8, onChange: fn() },
  render: function PagedList({ page, onChange, ...props }) {
    const [current, setCurrent] = useState(page);
    return (
      <Pagination
        {...props}
        page={current}
        onChange={(next) => {
          setCurrent(next);
          onChange(next);
        }}
      />
    );
  },
});

export const Default = meta.story({});
export const ChangePage = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '다음' }));
    await expect(args.onChange).toHaveBeenCalledWith(1);
  },
});
export const WithRange = meta.story({ args: { totalPages: 3, totalElements: 42, pageSize: 20 } });
