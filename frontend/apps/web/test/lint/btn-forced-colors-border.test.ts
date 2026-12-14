// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// 고대비(forced-colors)에서는 배경이 시스템 색으로 바뀌어 채운·투명 버튼의 경계가 사라진다(#1857).
// 공용 .btn 이 그때만 테두리를 그려야 모든 변형의 경계가 보인다 — 실제 두께·기하는 브라우저로 측정했다.
const GLOBALS_CSS = readFileSync(resolve(__dirname, '../../app/globals.css'), 'utf-8');

describe('공용 버튼의 고대비 테두리', () => {
  it('.btn 블록이 forced-colors:border 를 건다', () => {
    const btnBlock = GLOBALS_CSS.match(/\n\s*\.btn\s*\{([^}]*)\}/)?.[1];
    expect(btnBlock).toBeDefined();
    expect(btnBlock).toMatch(/@apply[^;]*\bforced-colors:border\b/);
  });
});
