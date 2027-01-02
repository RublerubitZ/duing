import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const MANAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../app/manage');
const CONSOLE_DIR = join(MANAGE_DIR, 'clubs/[clubId]');

const pageSources = readdirSync(CONSOLE_DIR, { recursive: true, encoding: 'utf8' })
  .filter((path) => path === 'page.tsx' || path.endsWith('/page.tsx'))
  .map((path) => ({ route: relative('.', dirname(path)), source: readFileSync(join(CONSOLE_DIR, path), 'utf8') }));
const staticPages = pageSources.filter(({ source }) => source.includes('generateStaticParams'));
// 정적 셸을 감싸는 레이아웃 — 여기서 요청별 값을 읽으면 그 아래 정적 화면이 한꺼번에 깨진다.
const layoutSources = ['layout.tsx', 'clubs/[clubId]/layout.tsx', 'clubs/[clubId]/recruitments/[recruitmentId]/layout.tsx'].map(
  (path) => ({ route: path, source: readFileSync(join(MANAGE_DIR, path), 'utf8') }),
);

describe('운영진 콘솔 정적 셸', () => {
  it('메뉴로 오가는 화면은 정적 셸이다 — 프리페치가 로딩이 아니라 화면까지 미리 받는다', () => {
    expect(staticPages.map(({ route }) => route).sort()).toEqual([
      '',
      'applicants',
      'info',
      'members',
      'members/requests',
      'photos',
      'recruitments',
      'recruitments/[recruitmentId]/interview',
      'recruitments/[recruitmentId]/stats',
    ]);
  });

  // 정적으로 잡힌 경로가 요청 때 쿼리·쿠키·헤더를 읽으면 빌드는 통과하고 운영에서만 500 이 난다(DYNAMIC_SERVER_USAGE).
  it.each([...staticPages, ...layoutSources])(
    '정적 셸 "$route" 은 서버에서 요청별 값(쿼리·쿠키·헤더)이나 데이터를 읽지 않는다',
    ({ source }) => {
      expect(source).not.toMatch(/searchParams|next\/headers|\bfetch\(|\bconnection\(|export const dynamic\b|generateMetadata/);
    },
  );
});
