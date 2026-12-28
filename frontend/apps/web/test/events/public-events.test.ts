import { describe, expect, it } from 'vitest';
import type { GlobalEventCard, PublicClubEventCard } from '@duing/types';

import { eventBadge, publicEventWindow, splitByEnd, toWallItems } from '@/app/_lib/publicEvents';

const kst = (wallClock: string) => new Date(`${wallClock}+09:00`);
const schedule = (startAt: string, endAt: string) => ({ startAt, endAt });

describe('행사 배지 — 한국 날짜 기준', () => {
  const concert = schedule('2027-03-10T00:30:00', '2027-03-10T02:00:00');

  it.each([
    ['전날 자정 직전', '2027-03-09T23:59:00', 'D-1'],
    ['당일 자정', '2027-03-10T00:00:00', '오늘'],
    ['시작한 뒤', '2027-03-10T00:30:00', '진행 중'],
    ['끝난 뒤', '2027-03-10T02:00:01', '종료'],
  ])('%s', (_label, now, badge) => {
    expect(eventBadge(concert, kst(now))).toBe(badge);
  });

  it('여러 날 행사는 가운데 날에도 진행 중이다', () => {
    expect(eventBadge(schedule('2027-03-08T10:00:00', '2027-03-12T18:00:00'), kst('2027-03-10T03:00:00'))).toBe('진행 중');
  });
});

describe('행사 나누기와 순서', () => {
  it('다가오는 행사는 진행 중 → 시작이 가까운 순, 지난 행사는 최근에 끝난 순이다', () => {
    const now = kst('2027-03-10T12:00:00');
    const events = [
      { id: 'later', ...schedule('2027-03-20T10:00:00', '2027-03-20T12:00:00') },
      { id: 'endedLongAgo', ...schedule('2027-01-01T10:00:00', '2027-01-01T12:00:00') },
      { id: 'soon', ...schedule('2027-03-11T10:00:00', '2027-03-11T12:00:00') },
      { id: 'ongoing', ...schedule('2027-03-09T10:00:00', '2027-03-12T12:00:00') },
      { id: 'justEnded', ...schedule('2027-03-10T10:00:00', '2027-03-10T11:00:00') },
    ];

    const { upcoming, past } = splitByEnd(events, now);

    expect(upcoming.map(({ id }) => id)).toEqual(['ongoing', 'soon', 'later']);
    expect(past.map(({ id }) => id)).toEqual(['justEnded', 'endedLongAgo']);
  });

  it('조회 창은 오늘 앞뒤 180일이다', () => {
    expect(publicEventWindow('2027-03-10')).toEqual({ from: '2026-09-11', to: '2027-09-06' });
  });
});

describe('동아리 행사와 총동연 행사 섞기', () => {
  const clubEvent: PublicClubEventCard = {
    id: 5, clubId: 7, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title: '정기공연',
    startAt: '2027-03-10T18:00:00', endAt: '2027-03-10T20:00:00', location: '소극장',
    posterImageUrl: 'https://files.duings.com/event/a.jpg',
  };
  const globalEvent = (id: number, category: GlobalEventCard['category']): GlobalEventCard => ({
    id, title: `총동연 행사 ${id}`, startAt: '2027-03-11T10:00:00', endAt: '2027-03-11T12:00:00', location: null, category, coverImageUrl: null,
  });

  it('신청 시작·마감(APPLICATION)은 행사가 아니라 뺀다', () => {
    const items = toWallItems([clubEvent], [globalEvent(1, 'FAIR'), globalEvent(2, 'APPLICATION')]);

    expect(items.map(({ title, hostName, posterImageUrl }) => ({ title, hostName, posterImageUrl }))).toEqual([
      { title: '정기공연', hostName: '소리터', posterImageUrl: 'https://files.duings.com/event/a.jpg' },
      { title: '총동연 행사 1', hostName: '총동연', posterImageUrl: null },
    ]);
  });
});
