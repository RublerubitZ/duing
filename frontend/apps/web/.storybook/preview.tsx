import addonA11y from '@storybook/addon-a11y';
import { definePreview } from '@storybook/nextjs-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ViewTransitions } from 'next-view-transitions';
import { useState } from 'react';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { cn } from '@/app/_lib/cn';

import '../app/globals.css';

import type { ReactNode } from 'react';

// app/layout.tsx 의 <html lang>·<body class> 와 맞춘다 — Storybook 의 문서는 영어·시스템 글꼴이다.
document.documentElement.lang = 'ko';
document.body.classList.add('font-body');

// 스토리는 비로그인 상태로 그린다 — 로그인이 필요한 조회는 훅이 스스로 꺼져 요청이 나가지 않는다.
// 주소는 존재할 수 없는 도메인(.invalid)이라 버튼을 눌러도 실제 서버에 닿지 않는다.
const apiClient = createApiClient({ baseUrl: 'https://storybook.invalid/api/v1' });

function StoryProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <ViewTransitions>
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <ToastProvider>{children}</ToastProvider>
        </ApiClientProvider>
      </QueryClientProvider>
    </ViewTransitions>
  );
}

export default definePreview({
  addons: [addonA11y()],
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true },
    // Controls 패널에 props 의 설명·타입·기본값까지 보인다 — 컴포넌트의 타입과 JSDoc 이 그대로 문서가 된다.
    controls: { expanded: true },
    // 바탕은 .duing 이 크림으로 칠한다 — 배경 도구로 바꿔도 보이지 않아 끈다.
    backgrounds: { disable: true },
    viewport: {
      // DESIGN.md 가 확인하는 폭.
      options: {
        mobile320: { name: '모바일 320', styles: { width: '320px', height: '640px' }, type: 'mobile' },
        mobile360: { name: '모바일 360', styles: { width: '360px', height: '780px' }, type: 'mobile' },
        mobile390: { name: '모바일 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        mobile430: { name: '모바일 430', styles: { width: '430px', height: '932px' }, type: 'mobile' },
        tablet768: { name: '태블릿 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
        desktop1280: { name: '데스크톱 1280', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
      },
    },
  },
  decorators: [
    // 두잉 토큰은 .duing 안에서만 적용된다. Layout 은 화면 끝까지 닿는 컴포넌트라 여백 없이 그린다.
    // key: 스토리마다 새 QueryClient 를 써 조회 결과가 다음 스토리로 넘어가지 않게 한다.
    (Story, { id, title }) => (
      <StoryProviders key={id}>
        <div className={cn('duing min-h-dvh', !title.startsWith('Layout/') && 'p-4 md:p-6')}>
          <Story />
        </div>
      </StoryProviders>
    ),
  ],
});
