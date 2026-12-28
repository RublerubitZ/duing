import { describe, expect, it } from 'vitest';

import { isPosterOffSpec } from '@/app/_components/clubEvent/posterSpec';

describe('포스터 규격 판정 — 막지 않고 알리기만 한다', () => {
  it.each([
    ['권장 크기', 1080, 1440],
    ['A4 세로', 1240, 1754],
    ['인스타 세로 4:5', 1080, 1350],
    ['가로가 딱 720px', 720, 960],
  ])('%s(%i×%i)는 알리지 않는다', (_label, width, height) => {
    expect(isPosterOffSpec(width, height)).toBe(false);
  });

  it.each([
    ['정사각형', 1080, 1080],
    ['가로로 긴 배너', 1472, 342],
    ['세로로 아주 긴 이미지', 1080, 1920],
    ['가로가 720px 보다 작음', 600, 800],
  ])('%s(%i×%i)는 알린다', (_label, width, height) => {
    expect(isPosterOffSpec(width, height)).toBe(true);
  });
});
