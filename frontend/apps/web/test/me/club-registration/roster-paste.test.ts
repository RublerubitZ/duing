import { describe, expect, it } from 'vitest';

import {
  normalizePastedPhone,
  parseRosterPaste,
  rosterPasteSummary,
} from '@/app/me/club-registration/_lib/rosterPaste';
import { rosterClipboardText } from '@/app/admin/clubs/[clubId]/_lib/clubRegistration';
import type { RosterPasteOptions } from '@/app/me/club-registration/_lib/rosterPaste';
import { detailOf } from './club-registration.data';

const APPLICANT_STUDENT_ID = '20260001';

function optionsOf(overrides: Partial<RosterPasteOptions> = {}): RosterPasteOptions {
  return {
    applicantStudentId: APPLICANT_STUDENT_ID,
    existingStudentIds: new Set([APPLICANT_STUDENT_ID]),
    remainingCapacity: 299,
    ...overrides,
  };
}

describe('parseRosterPaste', () => {
  it('탭 구분 줄을 이름·학번·학과·전화번호 순서로 읽고, 머리글 줄과 CRLF 를 처리한다', () => {
    const pasted = '이름\t학번\t학과\t전화번호\r\n김부회\t20260002\t경영학과\t010-2222-3333\r\n박총무\t20260003\t회계학과\t010-3333-4444\r\n';
    expect(parseRosterPaste(pasted, optionsOf())).toEqual({
      rows: [
        { name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' },
        { name: '박총무', studentId: '20260003', department: '회계학과', phone: '010-3333-4444' },
      ],
      needsReviewCount: 0,
      skippedSelfCount: 0,
      skippedDuplicateCount: 0,
      skippedOverflowCount: 0,
      headerUnmapped: false,
    });
  });

  it('머리글 칸의 공백·끝 괄호를 떼고, 휴대폰·핸드폰·휴대전화도 전화번호 머리글로 읽는다 — 순서가 달라도 자리를 맞춘다', () => {
    const reordered = parseRosterPaste('학과\t학번\t이름\t휴대폰\n경영학과\t20260002\t김부회\t010-2222-3333', optionsOf());
    expect(reordered.rows).toEqual([{ name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' }]);
    expect(reordered.headerUnmapped).toBe(false);

    const decorated = parseRosterPaste(
      '학 번\t이름(한글)\t 학과 \t핸드폰\n20260002\t김부회\t경영학과\t010-2222-3333',
      optionsOf(),
    );
    expect(decorated.rows).toEqual([{ name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' }]);
    expect(decorated.headerUnmapped).toBe(false);

    const mobileWord = parseRosterPaste('휴대전화\t이름\t학번\t전공\n010-2222-3333\t김부회\t20260002\t경영학과', optionsOf());
    expect(mobileWord.rows[0]).toEqual({ name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' });
  });

  it('머리글 줄로 알아봤지만 네 칸을 다 맞추지 못하면 표 순서로 읽고 그 사실을 표시한다', () => {
    const result = parseRosterPaste('이름\t학번\t소속학과\t연락처\n김부회\t20260002\t경영학과\t010-2222-3333', optionsOf());
    expect(result.headerUnmapped).toBe(true);
    expect(result.rows).toEqual([{ name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' }]);
    expect(rosterPasteSummary(result)).toBe('1명 추가, 머리글을 다 알아보지 못해 표 순서로 읽었어요');

    expect(parseRosterPaste('김부회\t20260002\t경영학과\t010-2222-3333', optionsOf()).headerUnmapped).toBe(false);
  });

  it('탭이 없으면 쉼표로 나누고, 하이픈 없는 전화번호를 가입 형식으로 맞춘다', () => {
    expect(parseRosterPaste('박총무, 20260003, 회계학과, 01033334444', optionsOf()).rows).toEqual([
      { name: '박총무', studentId: '20260003', department: '회계학과', phone: '010-3333-4444' },
    ]);
  });

  it('빈 줄은 버린다', () => {
    const pasted = '\n\n김부회\t20260002\t경영학과\t010-2222-3333\n   \n\n';
    expect(parseRosterPaste(pasted, optionsOf()).rows).toHaveLength(1);
  });

  it('머리글 단어가 없는 첫 줄은 학번이 7자리여도 행으로 넣고 확인 필요로 센다', () => {
    const result = parseRosterPaste('이빠짐\t2026004\t경영학과\t010-4444-5555\n김부회\t20260002\t경영학과\t010-2222-3333', optionsOf());
    expect(result.rows.map((row) => row.name)).toEqual(['이빠짐', '김부회']);
    expect(result.needsReviewCount).toBe(1);
  });

  it.each(['성명,학번,전공,연락처', '번호,이름,비고'])('첫 줄 %j 처럼 머리글 단어가 있으면 건너뛴다', (headerLine) => {
    const result = parseRosterPaste(`${headerLine}\n김부회,20260002,경영학과,010-2222-3333`, optionsOf());
    expect(result.rows.map((row) => row.name)).toEqual(['김부회']);
  });

  it('머리글에 네 칸이 모두 있으면 칸 순서를 머리글에서 읽는다 — 학과·이름 자리가 바뀐 시트도 이름·학과가 뒤바뀌지 않는다', () => {
    const pasted = '학과\t학번\t이름\t연락처\n경영학과\t20260002\t김부회\t010-2222-3333';
    expect(parseRosterPaste(pasted, optionsOf()).rows).toEqual([
      { name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' },
    ]);
  });

  it('머리글이 있으면 맨 앞 번호 열이 끼어도 칸이 밀리지 않는다', () => {
    const pasted = '번호,성명,학번,전공,전화번호\n1,김부회,20260002,경영학과,01022223333\n2,박총무,20260003,회계학과,010-3333-4444';
    const result = parseRosterPaste(pasted, optionsOf());
    expect(result.rows).toEqual([
      { name: '김부회', studentId: '20260002', department: '경영학과', phone: '010-2222-3333' },
      { name: '박총무', studentId: '20260003', department: '회계학과', phone: '010-3333-4444' },
    ]);
    expect(result.needsReviewCount).toBe(0);
  });

  it('신청자 본인 학번 줄은 이미 1행에 있어 건너뛰고 센다', () => {
    const pasted = '김두잉\t20260001\t컴퓨터공학과\t010-1234-5678\n김부회\t20260002\t경영학과\t010-2222-3333';
    const result = parseRosterPaste(pasted, optionsOf());
    expect(result.rows.map((row) => row.studentId)).toEqual(['20260002']);
    expect(result.skippedSelfCount).toBe(1);
  });

  it('명단에 이미 있거나 같은 붙여넣기에서 앞서 나온 학번 줄은 건너뛰고 센다', () => {
    const pasted = [
      '김부회\t20260002\t경영학과\t010-2222-3333',
      '박총무\t20260003\t회계학과\t010-3333-4444',
      '박총무\t20260003\t회계학과\t010-3333-4444',
    ].join('\n');
    const result = parseRosterPaste(pasted, optionsOf({ existingStudentIds: new Set([APPLICANT_STUDENT_ID, '20260002']) }));
    expect(result.rows.map((row) => row.studentId)).toEqual(['20260003']);
    expect(result.skippedDuplicateCount).toBe(2);
  });

  it('명단 상한을 넘는 줄은 건너뛰고 센다', () => {
    const pasted = [
      '김부회\t20260002\t경영학과\t010-2222-3333',
      '박총무\t20260003\t회계학과\t010-3333-4444',
      '최회원\t20260004\t회계학과\t010-4444-5555',
    ].join('\n');
    const result = parseRosterPaste(pasted, optionsOf({ remainingCapacity: 2 }));
    expect(result.rows).toHaveLength(2);
    expect(result.skippedOverflowCount).toBe(1);
  });

  it('칸이 모자라거나 학번 모양이 다른 줄도 고칠 수 있게 행으로 넣고 확인 필요로 센다', () => {
    const pasted = '김부회\t20260002\t경영학과\t010-2222-3333\n이빠짐\t2026004\n최칸부족\t20260005\t경영학과';
    const result = parseRosterPaste(pasted, optionsOf());
    expect(result.rows).toHaveLength(3);
    expect(result.needsReviewCount).toBe(2);
    expect(result.rows[1]).toEqual({ name: '이빠짐', studentId: '2026004', department: '', phone: '' });
  });

  it('첫 칸(이름)이 빈 줄도 칸이 밀리지 않는다', () => {
    const result = parseRosterPaste('\t20260006\t경영학과\t010-6666-7777', optionsOf());
    expect(result.rows).toEqual([{ name: '', studentId: '20260006', department: '경영학과', phone: '010-6666-7777' }]);
    expect(result.needsReviewCount).toBe(1);
  });

  it('칸을 감싼 따옴표를 풀고 안의 "" 를 " 로 바꾼다', () => {
    const result = parseRosterPaste('"김부회"\t"20260002"\t"경영""학과"\t"010-2222-3333"', optionsOf());
    expect(result.rows).toEqual([{ name: '김부회', studentId: '20260002', department: '경영"학과', phone: '010-2222-3333' }]);
  });

  // Review Focus 1 — 엑셀은 '01012345678' 을 숫자로 바꿔 앞의 0 을 떼어 낸다.
  it('엑셀에서 앞자리 0 이 빠진 전화번호(1012345678)를 되살린다', () => {
    expect(parseRosterPaste('김부회\t20260002\t경영학과\t1022223333', optionsOf()).rows[0]?.phone).toBe('010-2222-3333');
  });

  it('12자리 이상 전화번호는 자르지 않고 그대로 넣어 확인 필요로 센다', () => {
    const result = parseRosterPaste('김부회\t20260002\t경영학과\t010-2222-33334', optionsOf());
    expect(result.rows[0]?.phone).toBe('010-2222-33334');
    expect(result.needsReviewCount).toBe(1);
  });
});

describe('normalizePastedPhone', () => {
  it.each([
    ['010-1234-5678', '010-1234-5678'],
    ['01012345678', '010-1234-5678'],
    ['1012345678', '010-1234-5678'],
    ['010 1234 5678', '010-1234-5678'],
    ['010123456789', '010123456789'],
    ['02-123-4567', '02-123-4567'],
    ['', ''],
  ])('%j → %j', (rawPhone, expected) => {
    expect(normalizePastedPhone(rawPhone)).toBe(expected);
  });
});

describe('rosterPasteSummary', () => {
  it('추가 수와 확인 필요·건너뛴 줄을 한 문장으로 알린다', () => {
    expect(
      rosterPasteSummary({
        rows: Array.from({ length: 12 }, () => ({ name: '', studentId: '', department: '', phone: '' })),
        needsReviewCount: 2,
        skippedSelfCount: 1,
        skippedDuplicateCount: 3,
        skippedOverflowCount: 4,
        headerUnmapped: false,
      }),
    ).toBe('12명 추가, 2줄 확인 필요, 본인 줄 1개 건너뜀, 이미 있는 학번 3줄 건너뜀, 명단 상한(300명)을 넘는 4줄 건너뜀');
    expect(
      rosterPasteSummary({
        rows: [],
        needsReviewCount: 0,
        skippedSelfCount: 0,
        skippedDuplicateCount: 0,
        skippedOverflowCount: 0,
        headerUnmapped: false,
      }),
    ).toBe('0명 추가');
  });
});

// 총동연의 '명단 복사'(번호·임원 열이 낀 탭 구분)를 학생 신청서에 그대로 붙여도 같은 명단이 된다 — 반려 뒤 다시 적어 달라고 돌려줄 때의 길.
describe('총동연 명단 복사 → 신청서 붙여넣기', () => {
  it('머리글로 칸 자리를 맞춰 같은 회원을 읽고, 신청자 본인 행은 건너뛴다(임원은 신청서에서 다시 고른다)', () => {
    const members = detailOf('REJECTED').members ?? [];
    expect(members[0]).toMatchObject({ studentId: APPLICANT_STUDENT_ID, officerRole: 'LEADER' });

    const result = parseRosterPaste(rosterClipboardText(members), optionsOf());

    expect(result.rows).toEqual(
      members.slice(1).map(({ name, studentId, department, phone }) => ({ name, studentId, department, phone })),
    );
    expect(result).toMatchObject({
      needsReviewCount: 0,
      skippedSelfCount: 1,
      skippedDuplicateCount: 0,
      skippedOverflowCount: 0,
      headerUnmapped: false,
    });
  });
});
