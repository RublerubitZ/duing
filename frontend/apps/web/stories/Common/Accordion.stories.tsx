import { Accordion } from '@/components/Accordion';

import preview from '../../.storybook/preview';

const meta = preview.meta({
  component: Accordion,
  args: {
    items: [
      { question: '지원서를 고칠 수 있나요?', answer: '모집이 마감되기 전까지 고칠 수 있어요.' },
      { question: '면접 시간은 어떻게 정하나요?', answer: '가능한 시간을 내면 운영진이 배정합니다.' },
    ],
  },
});

export const Default = meta.story({});
