import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  normalizeRecoveryCode,
  openChatHref,
  taxiPotFormSchema,
  toCreateTaxiPotPayload,
  verificationFormSchema,
} from '@/app/assembly/_lib/assemblyForms';
import { mosaicBlocks } from '@/app/assembly/_lib/mosaic';
import {
  formatAssemblyDateTime,
  liveStreamHref,
  quorumProgress,
  toKstInputValue,
} from '@/app/assembly/_lib/assemblyView';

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

describe('liveStreamHref', () => {
  it.each([
    ['https://www.youtube.com/live/J9AVJeaHp58', 'https://www.youtube.com/live/J9AVJeaHp58'],
    ['중계: https://youtu.be/J9AVJeaHp58?si=abc 에서', 'https://youtu.be/J9AVJeaHp58'],
    ['https://m.youtube.com/watch?v=J9AVJeaHp58&t=1', 'https://m.youtube.com/watch?v=J9AVJeaHp58'],
  ])('공지 %s 에서 영상 주소를 꺼낸다', (body, expected) => {
    expect(liveStreamHref([{ body: '안내' }, { body }])).toBe(expected);
  });

  it.each(['중계 준비 중', 'http://www.youtube.com/live/abc', 'https://youtube.com.evil.kr/live/abc'])(
    '유튜브 https 영상 주소가 아니면 없다 — %s',
    (body) => {
      expect(liveStreamHref([{ body }])).toBeNull();
    },
  );
});

describe('탄 시각 — 기기 시간대와 무관하게 KST 벽시계', () => {
  const NOW = new Date('2026-12-28T21:30:00+09:00');
  const values = {
    direction: 'TO_HOME' as const,
    origin: ' 정문 ',
    destination: '반월당역',
    departAt: '2026-12-28T21:10',
    fare: '12,300',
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
      departAt: '2026-12-28T21:10:00',
      fare: 12300,
      note: null,
    });
  });

  it('입력 상한·표시도 KST 다', () => {
    expect(toKstInputValue(NOW)).toBe('2026-12-28T21:30');
    expect(formatAssemblyDateTime('2026-12-28T18:30:00')).toMatch(/12월 28일.*월.*18:30/);
  });

  it.each([
    ['', '탄 일시를 골라 주세요.'],
    ['2026-12-28T21:31', '이미 탄 시각을 골라 주세요.'],
    ['2026-12-21T21:29', '최근 7일 안에 탄 것만 올릴 수 있어요.'],
  ])('%s 는 거절한다', (departAt, message) => {
    const parsed = taxiPotFormSchema.safeParse({ ...values, departAt });
    expect(parsed.error?.issues[0]?.message).toBe(message);
  });
});

describe('교통비', () => {
  it.each([
    ['', false],
    [',', false],
    ['12,3', false],
    ['만원', false],
    ['0', false],
    ['1000001', false],
    ['1', true],
    ['1,000,000', true],
  ])('%s → %s', (fare, allowed) => {
    expect(taxiPotFormSchema.shape.fare.safeParse(fare).success).toBe(allowed);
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

  it.each([
    ['TO_SCHOOL', false, false],
    ['TO_SCHOOL', true, true],
    ['TO_HOME', false, true],
  ] as const)('%s · 현장 사진 %s → 신청 가능 %s', (direction, hasVenuePhoto, allowed) => {
    const photo = new Blob(['x']);
    const parsed = verificationFormSchema.safeParse({
      name: '홍길동', studentId: '20201234', direction, transport: 'TAXI', consent: true,
      studentCardPhoto: photo, receiptPhoto: photo, venuePhoto: hasVenuePhoto ? photo : undefined,
    });
    expect(parsed.success).toBe(allowed);
    if (!allowed) expect(parsed.error?.issues.map((issue) => issue.path[0])).toEqual(['venuePhoto']);
  });

  it('학번 8자리·방향·교통수단·사진·동의가 없으면 신청할 수 없다', () => {
    const parsed = verificationFormSchema.safeParse({ name: '홍길동', studentId: '2020', consent: false });
    expect(parsed.error?.issues.map((issue) => issue.path[0])).toEqual([
      'studentId', 'direction', 'transport', 'studentCardPhoto', 'receiptPhoto', 'consent',
    ]);
  });
});

describe('mosaicBlocks', () => {
  it('빠르게 그은 선도 끊기지 않고 덮는다', () => {
    const { size, blocks } = mosaicBlocks({ x: 100, y: 500 }, { x: 1500, y: 500 }, 1600, 1000);
    const row = Math.floor(500 / size) * size;
    const columns = new Set(blocks.filter(({ y }) => y === row).map(({ x }) => x / size));
    for (let column = Math.floor(100 / size); column <= Math.floor(1500 / size); column += 1) expect(columns).toContain(column);
  });

  it('사진 밖으로 나가지 않는다', () => {
    const { blocks } = mosaicBlocks({ x: -30, y: -30 }, { x: 330, y: 230 }, 300, 200);
    expect(blocks.length).toBeGreaterThan(0);
    for (const { x, y } of blocks) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(300);
      expect(y).toBeLessThan(200);
    }
  });
});
