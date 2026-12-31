import { describe, expect, it } from 'vitest';

import { resultLines, wrapText } from '@/app/admin/assembly/_lib/resultImage';
import { formatAgendaItem, leadingShareText, parseAgendaItem } from '@/app/assembly/_lib/agendaVote';
import { assemblySteps, assemblyTimeline } from '@/app/assembly/_lib/assemblyProgress';

const VOTED = '규탄 결의 [찬성 1400 · 반대 3 · 기권 0 · 가결]';
const TIMED = '권한 위임 (총 15) (무효 2) (21:02 의결) [찬성 9 · 반대 1 · 기권 0 · 부결]';
const VOTING = '권한 위임 [찬성 0 · 반대 0 · 기권 0 · 표결 중]';
const DISCUSSING = '권한 위임 [상정·발언 중]';
const COUNTING = '권한 위임 (개표 중) [찬성 0 · 반대 0 · 기권 0 · 표결 중]';
const REACHED = { title: '개회 정족수 충족' };
const OPENED = { title: '개회 선언' };
const CLOSED = { title: '폐회' };

describe('assemblySteps', () => {
  const view = (agenda: string[], notices: { title: string }[], current = 0) => {
    const steps = assemblySteps(agenda, notices, { current, target: 1433 });
    return {
      current: steps.find(({ isCurrent }) => isCurrent)?.label,
      reached: steps.filter(({ isReached }) => isReached).map(({ label }) => label),
    };
  };

  it.each([
    ['시작 전', ['안건'], [], '입장', ['입장']],
    ['정족수 충족', ['안건'], [REACHED], '정족수 충족', ['입장', '정족수 충족']],
    ['개회 선언', ['안건'], [REACHED, OPENED], '개회', ['입장', '정족수 충족', '개회']],
    ['상정·발언 중', [VOTED, DISCUSSING], [OPENED], '2안건', ['입장', '정족수 충족', '개회', '1안건', '2안건']],
    ['개표 중', [VOTED, COUNTING], [OPENED], '2안건', ['입장', '정족수 충족', '개회', '1안건', '2안건']],
    ['표결 중', [VOTED, VOTING], [], '2안건', ['입장', '정족수 충족', '개회', '1안건', '2안건']],
    ['먼저 온 안건을 다시 표결 중', [VOTING, VOTED], [], '1안건', ['입장', '정족수 충족', '개회', '1안건', '2안건']],
    ['폐회', [VOTED], [REACHED, CLOSED], '폐회', ['입장', '정족수 충족', '개회', '1안건', '폐회']],
    ['정족수를 못 채우고 폐회', ['안건'], [CLOSED], '폐회', ['입장', '폐회']],
  ])('%s', (_name, agenda, notices, current, reached) => {
    expect(view(agenda, notices)).toEqual({ current, reached });
  });

  it('인원이 목표에 닿으면 공지 전에도 충족이고, 개회 선언 전까지는 개회 대기다', () => {
    const quorum = { current: 1433, target: 1433 };
    const reachedStep = (notices: { title: string }[]) =>
      assemblySteps(['안건'], notices, quorum).find(({ label }) => label === '정족수 충족');
    expect(reachedStep([])).toMatchObject({ isReached: true, isCurrent: true, detail: '개회 대기' });
    expect(reachedStep([OPENED])).toMatchObject({ isCurrent: false, detail: null });
  });
});

describe('assemblyTimeline', () => {
  it('시각이 적힌 일만 진행 순서대로 보인다', () => {
    const notices = [
      { ...CLOSED, body: '12월 28일 (월) 21:10에 학생총회를 마쳤습니다.' },
      { ...OPENED, body: '곧 시작합니다.' },
      { ...REACHED, body: '12월 28일 (월) 20:30에 채웠습니다.' },
    ];
    expect(assemblyTimeline([VOTED, TIMED, VOTING, '표결 전'], notices)).toEqual([
      { time: '20:30', label: '정족수 충족' },
      { time: '21:02', label: '2안건 부결' },
      { time: '21:10', label: '폐회' },
    ]);
  });
});

describe('leadingShareText', () => {
  it.each([
    ['기권·무효까지 전체로 나눈다', [1300, 100, 30, 13], '90.1% 찬성'],
    ['반대가 많으면 반대', [400, 600, 0, 0], '60% 반대'],
    ['경계값도 반올림한다', [201, 199, 0, 0], '50.3% 찬성'],
    ['만장일치만 100%', [1443, 0, 0, 0], '100% 찬성'],
    ['한 표라도 갈리면 100% 가 아니다', [9999, 1, 0, 0], '99.9% 찬성'],
    ['동률이면 적지 않는다', [500, 500, 1, 0], null],
    ['표가 없으면 적지 않는다', [0, 0, 0, 0], null],
  ])('%s', (_name, [approve = 0, against = 0, abstain = 0, invalid = 0], expected) => {
    expect(
      leadingShareText({ status: 'PASSED', approve, against, abstain, invalid, total: null, decidedAt: null }),
    ).toBe(expected);
  });
});

describe('총 투표수', () => {
  const vote = { status: 'PASSED', approve: 1300, against: 100, abstain: 30, invalid: 13, decidedAt: null } as const;

  it('적어 둔 총 투표수로 나눈다', () => {
    expect(leadingShareText({ ...vote, total: 1500 })).toBe('86.7% 찬성');
    expect(leadingShareText({ ...vote, total: null })).toBe('90.1% 찬성');
  });

  it('찬성만 있어도 총 투표수에 못 미치면 100% 가 아니다', () => {
    const onlyApprove = { ...vote, against: 0, abstain: 0, invalid: 0 };
    expect(leadingShareText({ ...onlyApprove, total: 1301 })).toBe('99.9% 찬성');
  });
});

describe('안건 글 왕복', () => {
  it('옛 화면에서 표결로 넘겨 제목에 남은 발언 중 표시는 떼고 읽는다', () => {
    const { title, vote } = parseAgendaItem(`${DISCUSSING} [찬성 0 · 반대 0 · 기권 0 · 표결 중]`);
    expect(title).toBe('권한 위임');
    expect(vote?.status).toBe('VOTING');
  });

  it('개표 중은 표결 중과 구분해 읽고, 옛 화면에서 의결로 넘겨 제목에 남은 표시는 뗀다', () => {
    expect(parseAgendaItem(COUNTING)).toMatchObject({ title: '권한 위임', vote: { status: 'COUNTING' } });
    expect(
      parseAgendaItem('권한 위임 (개표 중) (무효 1) (22:50 의결) [찬성 9 · 반대 1 · 기권 0 · 가결]'),
    ).toMatchObject({ title: '권한 위임', vote: { status: 'PASSED', invalid: 1, decidedAt: '22:50' } });
  });

  it('무효를 모르는 앞 버전도 표결 결과는 읽는다', () => {
    const previousSuffix =
      /\s*(?:\((\d{2}:\d{2}) 의결\) )?\[찬성 (\d+) · 반대 (\d+) · 기권 (\d+) · (표결 중|가결|부결)\]$/;
    expect(previousSuffix.exec(TIMED)?.slice(1)).toEqual(['21:02', '9', '1', '0', '부결']);
  });

  it('의결 시각은 안건 제목에 섞이지 않는다', () => {
    expect(parseAgendaItem(TIMED)).toEqual({
      title: '권한 위임',
      vote: { status: 'REJECTED', approve: 9, against: 1, abstain: 0, invalid: 2, total: 15, decidedAt: '21:02' },
    });
  });

  it.each([VOTED, TIMED, VOTING, DISCUSSING, COUNTING, '표결 전 안건', '괄호 [참고] 안건'])('%s', (agendaItem) => {
    const { title, vote } = parseAgendaItem(agendaItem);
    expect(formatAgendaItem(title, vote)).toBe(agendaItem);
  });
});

describe('결과 이미지', () => {
  it('숨긴 공지의 시각은 쓰지 않고 표결 결과를 옮긴다', () => {
    const lines = resultLines({
      info: { startsAt: '2026-12-28T18:00:00', place: '자유광장', agenda: [VOTED, '권한 위임'] },
      quorum: { current: 1440, target: 1433, updatedAt: null },
      notices: [{ ...REACHED, body: '20:05에 채웠습니다.', visible: false }],
    } as unknown as Parameters<typeof resultLines>[0]).map(({ text }) => text);
    expect(lines).toEqual([
      '대구대학교 학생총회',
      '12월 28일 (월) 18:00 · 자유광장',
      '모인 인원',
      '1,440명',
      '개회 정족수 1,433명',
      '1. 규탄 결의',
      '가결 · 99.8% 찬성',
      '찬성 1,400 · 반대 3 · 기권 0 · 무효 0 · 총 1,403표',
      '2. 권한 위임',
      '표결 전',
      'duings.com/assembly',
    ]);
  });

  it('띄어쓰기에서 나누고 긴 어절은 글자에서 나눈다', () => {
    const measure = (value: string) => value.length;
    expect(wrapText('가나 다라 마바사아자', 5, measure)).toEqual(['가나 다라', '마바사아자']);
    expect(wrapText('가나다라마바사', 3, measure)).toEqual(['가나다', '라마바', '사']);
  });
});
