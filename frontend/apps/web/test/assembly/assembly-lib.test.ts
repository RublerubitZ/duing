import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  normalizeRecoveryCode,
  openChatHref,
  taxiPotFormSchema,
  toCreateTaxiPotPayload,
  verificationFormSchema,
} from '@/app/assembly/_lib/assemblyForms';
import { formatAssemblyDateTime, quorumProgress, toKstInputValue } from '@/app/assembly/_lib/assemblyView';

describe('quorumProgress', () => {
  const quorum = (current: number, target: number | null) => quorumProgress({ current, target, updatedAt: null });

  it.each([null, 0])('목표가 %s 이면 계산하지 않는다(정족수 공지 예정)', (target) => {
    expect(quorum(10, target)).toBeNull();
  });

  it('달성률은 내림이라 한 명 모자라도 100% 로 보이지 않는다', () => {
    expect(quorum(999, 1000)).toMatchObject({ percent: 99, barPercent: 99, remaining: 1 });
    expect(quorum(0, 1000)).toMatchObject({ percent: 0, barPercent: 0, remaining: 1000 });
  });

  it('넘치면 숫자는 그대로 두고 막대만 100 에서 멈추며 남은 인원은 0 이다', () => {
    expect(quorum(1250, 1000)).toMatchObject({ percent: 125, barPercent: 100, remaining: 0 });
  });
});

describe('출발 시각 — 기기 시간대와 무관하게 KST 벽시계', () => {
  const NOW = new Date('2026-12-28T21:30:00+09:00');
  const values = {
    origin: ' 정문 ',
    destination: '반월당역',
    departAt: '2026-12-28T22:10',
    openChatUrl: 'https://open.kakao.com/o/abc',
    note: '',
  };

  beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York');
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('고른 벽시계를 초만 붙여 그대로 보내고, 빈 메모는 null 이다', () => {
    expect(NOW.getTimezoneOffset()).not.toBe(-540);
    expect(toCreateTaxiPotPayload(taxiPotFormSchema.parse(values))).toEqual({
      ...values,
      origin: '정문',
      departAt: '2026-12-28T22:10:00',
      note: null,
    });
  });

  it('입력 하한·표시도 KST 다', () => {
    expect(toKstInputValue(NOW)).toBe('2026-12-28T21:30');
    expect(formatAssemblyDateTime('2026-12-28T18:30:00')).toMatch(/12월 28일.*월.*18:30/);
  });

  it.each([
    ['', '출발 일시를 골라 주세요.'],
    ['2026-12-28T21:29', '지금 이후 시간을 골라 주세요.'],
    ['2026-12-30T21:31', '48시간 안에 출발하는 택시팟만 올릴 수 있어요.'],
  ])('%s 는 거절한다', (departAt, message) => {
    const parsed = taxiPotFormSchema.safeParse({ ...values, departAt });
    expect(parsed.error?.issues[0]?.message).toBe(message);
  });
});

describe('입력 검증', () => {
  it.each([
    ['https://open.kakao.com/o/abc', true],
    ['http://open.kakao.com/o/abc', false],
    ['https://open.kakao.com.evil.example/o/abc', false],
    ['javascript:alert(1)', false],
    [null, false],
  ])('오픈채팅 주소 %s → %s', (url, allowed) => {
    expect(openChatHref(url)).toBe(allowed ? url : null);
  });

  it('복구 코드는 소문자·공백·붙임표 누락을 맞춰 준다', () => {
    expect(normalizeRecoveryCode(' abcd efgh2345 ')).toBe('ABCD-EFGH-2345');
  });

  it('학번 8자리·사진·동의가 없으면 신청할 수 없다', () => {
    const parsed = verificationFormSchema.safeParse({ name: '홍길동', studentId: '2020', consent: false });
    expect(parsed.error?.issues.map((issue) => issue.path[0])).toEqual(['studentId', 'photo', 'consent']);
  });
});
