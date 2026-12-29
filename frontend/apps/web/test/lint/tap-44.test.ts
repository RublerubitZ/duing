// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// 모바일에서 누르는 범위만 44px 로 넓히는 공용 클래스 — 768px 이상에 새면 데스크탑의 빽빽한 버튼끼리 덮는다.
// jsdom 은 배치를 재지 못해 규칙의 자리와 값만 지키고, 실제 크기·겹침은 브라우저로 측정한다.
const GLOBALS_CSS = readFileSync(resolve(__dirname, '../../app/globals.css'), 'utf-8');

describe('.tap-44 — 모바일 누르는 범위', () => {
  it('768px 미만에서만 요소 둘레를 44px 까지 채운다', () => {
    const block = GLOBALS_CSS.match(/@media not all and \(min-width: 768px\) \{\s*\.tap-44 \{[\s\S]*?\n {2}\}/)?.[0];

    expect(block).toMatch(/\.tap-44::before \{[^}]*inset: min\(0px, calc\(50% - 22px\)\);/);
    expect(GLOBALS_CSS.match(/\.tap-44\b[^{]*\{/g)).toHaveLength(2);
  });
});
