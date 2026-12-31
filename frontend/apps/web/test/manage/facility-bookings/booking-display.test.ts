import { describe, expect, it } from 'vitest';
import type { BookingStatus } from '@duing/types';
import {
  BOOKING_STATUS_META,
  bookingDateLabel,
  bookingDateWithYearLabel,
  bookingTimeLabel,
} from '@/app/_lib/bookingDisplay';

describe('bookingDateLabel', () => {
  it('로컬 파싱으로 M월 D일 (요일) 을 만든다', () => {
    expect(bookingDateLabel('2026-07-20')).toBe('7월 20일 (월)'); // 형식 검증용 고정 입력 — 만료 개념 없음
    expect(bookingDateLabel('2026-07-05')).toBe('7월 5일 (일)');
  });
});

describe('bookingDateWithYearLabel', () => {
  const YEAR_END = new Date('2026-12-30T12:00:00+09:00');

  it.each([
    ['2026-03-14', '3월 14일 (토)'],
    ['2025-03-14', '2025년 3월 14일 (금)'],
    ['2027-01-05', '2027년 1월 5일 (화)'],
  ])('2026-12-30 에 %s 는 "%s"', (dateIso, label) => {
    expect(bookingDateWithYearLabel(dateIso, YEAR_END)).toBe(label);
  });

  it('UTC 로는 전년이어도 서울이 1월 1일이면 새해 기준이다', () => {
    const seoulNewYear = new Date('2026-12-31T15:00:00Z');
    expect(bookingDateWithYearLabel('2027-01-05', seoulNewYear)).toBe('1월 5일 (화)');
    expect(bookingDateWithYearLabel('2026-12-31', seoulNewYear)).toBe('2026년 12월 31일 (목)');
  });
});

describe('bookingTimeLabel', () => {
  it('시간 범위 라벨을 만든다', () => {
    expect(bookingTimeLabel('18:00', '20:00')).toBe('18:00~20:00');
  });
});

describe('상태 메타', () => {
  it('6개 상태 전부에 라벨·클래스가 있고 APPROVED 만 서브라벨을 가진다', () => {
    const statuses: BookingStatus[] = ['PENDING', 'APPROVED', 'CONFIRMED', 'REJECTED', 'CONFLICT', 'CANCELLED'];
    for (const status of statuses) {
      expect(BOOKING_STATUS_META[status].label.length).toBeGreaterThan(0);
      // badgeClass 는 .pill 변형 클래스 — 기본 필(APPROVED)은 빈 문자열이 유효값이다.
      expect(typeof BOOKING_STATUS_META[status].badgeClass).toBe('string');
    }
    expect(BOOKING_STATUS_META.APPROVED.subLabel).toBe('학교 반영 대기');
    expect(BOOKING_STATUS_META.PENDING.subLabel).toBeUndefined();
  });
});
