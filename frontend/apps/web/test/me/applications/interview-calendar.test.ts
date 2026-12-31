import { describe, expect, it } from 'vitest';

import { buildInterviewIcs } from '@/app/me/applications/_lib/interviewCalendar';

const args = {
  applicationId: 42,
  clubName: '코드브루',
  startTime: '2027-01-05T18:00:00',
  endTime: '2027-01-05T18:30:00',
  location: '공학관 2201호',
  now: new Date('2026-12-29T15:04:05+09:00'),
};
const unfold = (ics: string) => ics.replaceAll('\r\n ', '');
const byteLength = (line: string) => new TextEncoder().encode(line).length;

describe('buildInterviewIcs — 면접 일정 캘린더 파일', () => {
  it('한국 시각을 UTC 로 바꿔 CRLF 로 적는다', () => {
    expect(buildInterviewIcs(args)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Duing//Interview//KO',
        'BEGIN:VEVENT',
        'UID:interview-42@duing',
        'DTSTAMP:20261229T060405Z',
        'DTSTART:20270105T090000Z',
        'DTEND:20270105T093000Z',
        'SUMMARY:코드브루 면접',
        'LOCATION:공학관 2201호',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
  });

  it('이른 아침 면접은 UTC 날짜가 하루 앞선다(1/1 08:30 → 12/31 23:30)', () => {
    const ics = buildInterviewIcs({ ...args, startTime: '2027-01-01T08:30:00', endTime: '2027-01-01T09:00:00' });
    expect(ics).toContain('DTSTART:20261231T233000Z\r\nDTEND:20270101T000000Z');
  });

  it('쉼표·세미콜론·역슬래시·줄바꿈을 이스케이프한다', () => {
    const ics = buildInterviewIcs({ ...args, clubName: 'A,B;C\\D', location: '1층\r\n로비\n앞' });
    expect(ics).toContain('SUMMARY:A\\,B\\;C\\\\D 면접\r\n');
    expect(ics).toContain('LOCATION:1층\\n로비\\n앞\r\n');
  });

  it('장소가 없으면 LOCATION 줄을 쓰지 않는다', () => {
    expect(buildInterviewIcs({ ...args, location: null })).not.toContain('LOCATION');
  });

  it('75바이트를 넘는 줄은 글자를 쪼개지 않고 접으며, 펴면 원문이다', () => {
    const location = `온라인 회의실 😀 https://example.com/${'가나다'.repeat(40)}`;
    const ics = buildInterviewIcs({ ...args, location });

    const lines = ics.split('\r\n');
    expect(Math.max(...lines.map(byteLength))).toBeLessThanOrEqual(75);
    expect(lines.filter((line) => line.startsWith(' ')).length).toBeGreaterThan(1);
    // 글자 중간에서 자르면 인코딩했다 되돌린 줄이 원래와 달라진다(대리 쌍의 반쪽 → U+FFFD).
    lines.forEach((line) => expect(new TextDecoder().decode(new TextEncoder().encode(line))).toBe(line));
    expect(unfold(ics)).toContain(`LOCATION:${location}\r\n`);
  });

  it('UID 는 지원 건마다 고정이라 다시 넣어도 같은 일정이다', () => {
    const uidOf = (ics: string) => ics.match(/UID:.*/)?.[0];
    const moved = buildInterviewIcs({ ...args, startTime: '2027-01-06T19:00:00', now: new Date('2027-01-02T00:00:00Z') });
    expect(uidOf(moved)).toBe(uidOf(buildInterviewIcs(args)));
    expect(uidOf(buildInterviewIcs({ ...args, applicationId: 43 }))).not.toBe(uidOf(moved));
  });
});
