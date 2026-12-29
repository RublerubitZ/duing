// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// 모바일에서 누르는 범위만 44px 로 넓히는 공용 클래스 — 768px 이상에 새면 데스크탑의 빽빽한 버튼끼리 덮는다.
// jsdom 은 배치를 재지 못해 규칙의 자리와 값만 지키고, 실제 크기·겹침은 브라우저로 측정한다.
const WEB_ROOT = resolve(__dirname, '../..');
const GLOBALS_CSS = readFileSync(join(WEB_ROOT, 'app/globals.css'), 'utf-8');

describe('.tap-44 — 모바일 누르는 범위', () => {
  it('768px 미만에서만 요소 둘레를 44px 까지 채운다', () => {
    const block = GLOBALS_CSS.match(/@media not all and \(min-width: 768px\) \{\s*\.tap-44 \{[\s\S]*?\n {2}\}/)?.[0];

    expect(block).toMatch(/\.tap-44::before \{[^}]*inset: min\(0px, calc\(50% - 22px\)\);/);
    expect(GLOBALS_CSS.match(/\.tap-44\b[^{]*\{/g)).toHaveLength(2);
  });

  // before: 유틸리티는 content 까지 만들어, max-md: 가 빠지면 768px 이상에도 빈 가짜 요소가 생겨 flex 간격이 한 칸 늘어난다.
  it('방향별 조정은 모두 max-md: 를 붙인다', () => {
    const leaks = ['app', 'components']
      .flatMap((folder) =>
        readdirSync(join(WEB_ROOT, folder), { recursive: true, encoding: 'utf-8' }).map((name) => join(folder, name)),
      )
      .filter((path) => /\.tsx?$/.test(path))
      .map((path) => ({ path, source: readFileSync(join(WEB_ROOT, path), 'utf-8') }))
      // 클래스를 여러 줄로 나눠 쓴 곳도 잡도록 tap-44 를 쓰는 파일의 모든 줄을 본다.
      .filter(({ source }) => /\btap-44\b/.test(source))
      .flatMap(({ path, source }) => source.split('\n').map((line) => ({ path, line })))
      // before:absolute 가 있는 줄은 tap-44 가 아니라 자기 가짜 요소를 직접 그리는 버튼이다.
      .filter(({ line }) => !line.includes('before:absolute') && /(?<!max-md:)\bbefore:-?(?:inset|top|right|bottom|left)/.test(line));

    expect(leaks).toEqual([]);
  });
});
