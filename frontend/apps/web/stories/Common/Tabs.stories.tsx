import { expect } from 'storybook/test';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import preview from '../../.storybook/preview';

const meta = preview.meta({
  component: Tabs,
  args: { defaultValue: 'recruiting' },
  render: (args) => (
    <Tabs {...args}>
      <TabsList>
        <TabsTrigger value="recruiting">모집 중</TabsTrigger>
        <TabsTrigger value="closed">마감</TabsTrigger>
        <TabsTrigger value="draft" disabled>
          준비 중
        </TabsTrigger>
      </TabsList>
      <TabsContent value="recruiting">모집 중인 공고 3건</TabsContent>
      <TabsContent value="closed">마감한 공고 12건</TabsContent>
    </Tabs>
  ),
});

export const Default = meta.story({});
export const SwitchTab = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('tab', { name: '마감' }));
    await expect(canvas.getByText('마감한 공고 12건')).toBeVisible();
  },
});
