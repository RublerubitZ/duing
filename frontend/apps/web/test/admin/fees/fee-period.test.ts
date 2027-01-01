import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FEE_PERIOD,
  FEE_PERIOD_LABEL,
  FEE_PERIOD_PRESETS,
  periodCaption,
  readPeriodValue,
  writePeriodParams,
  type FeePeriodValue,
} from '@/app/admin/fees/_lib/feePeriod';

function roundTrip(value: FeePeriodValue): FeePeriodValue {
  const params = new URLSearchParams();
  writePeriodParams(params, value);
  return readPeriodValue(params);
}

describe('회비 감사 기간 주소 왕복', () => {
  it('어떤 프리셋을 골라도 주소를 거쳐 그대로 복원한다', () => {
    for (const preset of FEE_PERIOD_PRESETS) {
      // CUSTOM 만 from/to 가 값의 일부다 — 나머지는 조회 시점에 환산하므로 프리셋만 오가면 된다.
      const value: FeePeriodValue =
        preset === 'CUSTOM' ? { preset, from: '2026-03-01', to: '2026-03-31' } : { preset };

      expect(roundTrip(value)).toEqual(value);
    }
  });

  it('주소에서 생략하는 것은 기본 프리셋(이번 학기)뿐이다', () => {
    for (const preset of FEE_PERIOD_PRESETS) {
      const params = new URLSearchParams();
      writePeriodParams(params, { preset });
      expect(params.toString()).toBe(preset === 'SEMESTER' ? '' : `period=${preset}`);
    }
  });

  it.each([
    ['', 'SEMESTER'],
    ['period=SEMESTER', 'SEMESTER'],
    ['period=ALL', 'ALL'],
    ['period=PREV_SEMESTER', 'PREV_SEMESTER'],
    ['period=엉뚱값', 'SEMESTER'],
  ])('주소 "%s" 는 %s 로 읽는다', (search, preset) => {
    expect(readPeriodValue(new URLSearchParams(search))).toEqual({ preset });
  });
});

describe('회비 감사 기간 선택지', () => {
  it('이번 학기가 기본이고 지난 학기가 그다음이다', () => {
    expect(DEFAULT_FEE_PERIOD).toBe('SEMESTER');
    expect(FEE_PERIOD_PRESETS.map((preset) => FEE_PERIOD_LABEL[preset])).toEqual([
      '이번 학기', '지난 학기', '올해', '최근 30일', '최근 90일', '전체', '직접 선택',
    ]);
  });
});

describe('회비 감사 기간 표기', () => {
  it.each<[FeePeriodValue, string | null]>([
    [{ preset: 'SEMESTER' }, '2026.09.01부터'],
    [{ preset: 'PREV_SEMESTER' }, '2026.03.01 ~ 2026.08.31'],
    [{ preset: 'YEAR' }, '2026.01.01 ~ 2026.12.31'],
    [{ preset: 'CUSTOM', from: '2026-05-01' }, '2026.05.01부터'],
    [{ preset: 'CUSTOM', to: '2026-08-31' }, '2026.08.31까지'],
    [{ preset: 'CUSTOM' }, null],
    [{ preset: 'ALL' }, null],
  ])('%o 는 %s', (value, expected) => {
    expect(periodCaption(value, new Date('2026-12-30T12:00:00+09:00'))).toBe(expected);
  });
});
