import path from 'node:path';

import { defineMain } from '@storybook/nextjs-vite/node';
import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';
import loadConfig from 'tailwindcss/loadConfig.js';

const tailwindConfig = loadConfig(path.join(import.meta.dirname, '../tailwind.config.ts'));
const appContent = Array.isArray(tailwindConfig.content)
  ? tailwindConfig.content
  : tailwindConfig.content.files;

export default defineMain({
  framework: '@storybook/nextjs-vite',
  stories: ['../stories/**/*.stories.tsx'],
  storySorts: [{ order: ['Foundation', 'Common', 'Layout', 'Domain'] }],
  addons: ['@storybook/addon-a11y'],
  staticDirs: ['../public'],
  // storybook.js.org 로 사용 통계를 보내거나 새 소식을 받아오지 않는다.
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // 스토리에서만 쓰는 Tailwind 클래스는 여기서만 만든다 — tailwind.config.ts 의 content 에 넣으면 운영 CSS 가 커진다.
  viteFinal: (config) => ({
    ...config,
    css: {
      ...config.css,
      postcss: {
        plugins: [
          tailwindcss({
            ...tailwindConfig,
            content: [...appContent, './stories/**/*.tsx', './.storybook/*.tsx'],
          }),
          autoprefixer(),
        ],
      },
    },
  }),
});
