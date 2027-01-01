import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { consoleTabLabel, resolveConsoleRoute } from '@/app/_lib/consoleRoutes';
import { ADMIN_ROUTES } from '@/app/admin/_lib/adminRoutes';
import { ADMIN_SECTIONS, ADMIN_STANDALONE_SECTIONS } from '@/app/admin/_lib/adminSections';
import { MANAGE_ROUTES } from '@/app/manage/_lib/manageRoutes';

const APP_DIR = path.resolve(__dirname, '../app');

/** 폴더 아래 page.tsx 를 라우트 패턴으로 — 콘솔에는 라우트 그룹·병렬 슬롯이 없다. */
const routePatternsUnder = (folder: string) =>
  readdirSync(path.join(APP_DIR, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => path.basename(file) === 'page.tsx')
    .map((file) => `/${path.join(folder, path.dirname(file))}`.replace(/\/\.$/, ''));

const sampleOf = (pattern: string) => pattern.replace(/\[\w+\]/g, '7');

describe.each([
  ['총동연', ADMIN_ROUTES, 'admin'],
  // /manage 진입 화면은 동아리를 고르기 전이라 콘솔 셸이 없다.
  ['운영진', MANAGE_ROUTES, 'manage/clubs'],
] as const)('%s 콘솔 화면 표', (_name, routes, folder) => {
  it('실제 화면과 표가 하나씩 맞는다', () => {
    expect(routes.map((route) => route.path).sort()).toEqual(routePatternsUnder(folder).sort());
  });

  it.each(routes.map((route) => [route.path, route.title]))('%s 주소는 %s 로 풀린다', (pattern, title) => {
    expect(resolveConsoleRoute(routes, sampleOf(pattern))).toMatchObject({ path: pattern, title });
  });

  it('뒤로는 표에 있는 화면으로 간다', () => {
    for (const route of routes) {
      const back = resolveConsoleRoute(routes, sampleOf(route.path))?.back;
      if (back === undefined) continue;
      const [backPathname = ''] = back.split('?');
      expect(back, route.path).not.toContain('[');
      expect(resolveConsoleRoute(routes, backPathname), route.path).not.toBeNull();
    }
  });
});

describe('resolveConsoleRoute', () => {
  it('뒤로의 자리를 현재 주소의 값으로 채운다', () => {
    expect(resolveConsoleRoute(MANAGE_ROUTES, '/manage/clubs/3/recruitments/8/applicants/21')?.back).toBe(
      '/manage/clubs/3/recruitments/8/applicants',
    );
  });

  it('주소 끝의 / 는 무시한다', () => {
    expect(resolveConsoleRoute(ADMIN_ROUTES, '/admin/clubs/')?.title).toBe('동아리 관리');
  });

  it('표에 없는 주소는 null 이다', () => {
    expect(resolveConsoleRoute(ADMIN_ROUTES, '/admin/unknown')).toBeNull();
  });

  it('총동연에서 큰 제목을 두는 화면은 메뉴가 가리키는 화면과 같다', () => {
    const expandedPaths = ADMIN_ROUTES.filter((route) => resolveConsoleRoute(ADMIN_ROUTES, sampleOf(route.path))?.expanded);
    const menuPaths = [...ADMIN_STANDALONE_SECTIONS, ...ADMIN_SECTIONS].map((section) => section.href);
    expect(expandedPaths.map((route) => route.path).sort()).toEqual([...menuPaths].sort());
  });
});

it('탭 글자는 끝의 관리만 뗀다', () => {
  expect(['모집 관리', '회비 감사', '정보 확인 팝업'].map(consoleTabLabel)).toEqual(['모집', '회비 감사', '정보 확인 팝업']);
});
