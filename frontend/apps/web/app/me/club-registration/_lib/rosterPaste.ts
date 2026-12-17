import { CLUB_REGISTRATION_REQUIREMENTS } from '@duing/schemas';
import { formatPhone } from '@/app/_components/PhoneInput';

export type RosterPasteRow = { name: string; studentId: string; department: string; phone: string };

export type RosterPasteOptions = {
  applicantStudentId: string;
  /** 명단에 이미 있는 학번(본인 포함) — 이 학번 줄은 건너뛴다. */
  existingStudentIds: ReadonlySet<string>;
  /** 명단 상한까지 더 받을 수 있는 행 수. */
  remainingCapacity: number;
};

export type RosterPasteResult = {
  rows: RosterPasteRow[];
  /** 칸 모양이 어긋나 사람이 고쳐야 하는 줄 수 — 행으로는 넣는다. */
  needsReviewCount: number;
  /** 신청자 본인 학번이라 건너뛴 줄 수(본인은 1행에 이미 있다). */
  skippedSelfCount: number;
  /** 명단에 이미 있거나 앞서 붙여 넣은 학번이라 건너뛴 줄 수. */
  skippedDuplicateCount: number;
  /** 명단 상한을 넘어 건너뛴 줄 수. */
  skippedOverflowCount: number;
  /** 첫 줄을 머리글로 알아봤지만 네 칸의 자리를 다 맞추지 못해 표 순서로 읽었는가. */
  headerUnmapped: boolean;
};

const STUDENT_ID_PATTERN = /^\d{8}$/;
const PHONE_PATTERN = /^010-\d{4}-\d{4}$/;
const LINE_BREAK = /\r\n|\r|\n/;
// 칸 전체가 머리글 단어일 때만 — '경영학과'처럼 단어를 품은 값은 머리글이 아니다(칸은 headerWordOf 로 다듬어 본다).
const HEADER_CELL = /^(이름|성명|학번|학과|전공|전화|전화번호|연락처|휴대폰|핸드폰|휴대전화)$/;
const TRAILING_PARENTHETICAL = /\([^()]*\)$/;
const PHONE_DIGIT_COUNT = 11;

type RosterPasteColumn = keyof RosterPasteRow;
type RosterPasteColumnIndexes = Record<RosterPasteColumn, number>;

// 머리글이 없거나 네 칸을 다 찾지 못하면 표와 같은 순서(이름·학번·학과·전화번호)로 읽는다.
const POSITIONAL_COLUMN_INDEXES: RosterPasteColumnIndexes = { name: 0, studentId: 1, department: 2, phone: 3 };
const HEADER_WORD_OF_COLUMN: Record<RosterPasteColumn, RegExp> = {
  name: /^(이름|성명)$/,
  studentId: /^학번$/,
  department: /^(학과|전공)$/,
  phone: /^(전화|전화번호|연락처|휴대폰|핸드폰|휴대전화)$/,
};

/** 머리글 칸 다듬기 — 공백을 모두 떼고 끝의 괄호 설명('이름(한글)')을 뗀다. */
function headerWordOf(cell: string): string {
  return cell.replace(/\s+/g, '').replace(TRAILING_PARENTHETICAL, '');
}

/**
 * 엑셀은 '010…' 을 숫자로 바꿔 앞의 0 을 떼어 낸다 — 10자리 '10…' 은 0 을 되살린다.
 * 11자리가 아니면 고치지 않는다 — formatPhone 은 11자리에서 잘라 12자리 이상도 맞는 번호처럼 만든다. 원래 글을 두어 검사에 걸리게 한다.
 */
export function normalizePastedPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const restored = digits.length === 10 && digits.startsWith('10') ? `0${digits}` : digits;
  return restored.length === PHONE_DIGIT_COUNT ? formatPhone(restored) : rawPhone.trim();
}

/** 스프레드시트가 따옴표로 감싼 칸("…", 안의 따옴표는 "")을 푼다. */
function unquoteCell(rawCell: string): string {
  const trimmed = rawCell.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"').trim();
  }
  return trimmed;
}

/** 머리글 줄에서 네 칸의 자리를 찾는다 — 하나라도 없으면 null(표 순서로 읽는다). */
function columnIndexesFromHeader(headerWords: string[]): RosterPasteColumnIndexes | null {
  const indexOf = (column: RosterPasteColumn) => headerWords.findIndex((word) => HEADER_WORD_OF_COLUMN[column].test(word));
  const columnIndexes: RosterPasteColumnIndexes = {
    name: indexOf('name'),
    studentId: indexOf('studentId'),
    department: indexOf('department'),
    phone: indexOf('phone'),
  };
  return Object.values(columnIndexes).every((columnIndex) => columnIndex >= 0) ? columnIndexes : null;
}

/**
 * 스프레드시트에서 복사한 글 → 명단 행. 칸 순서는 표와 같은 이름·학번·학과·전화번호다.
 * 글에 탭이 하나라도 있으면 탭으로, 없으면 쉼표로 나눈다. 빈 줄은 버리고, 첫 줄의 어느 칸이 머리글 단어 그 자체일 때만 머리글로 본다.
 * 머리글 칸은 공백과 끝 괄호를 떼고 본다. 머리글 줄에 네 칸(이름·학번·학과·전화번호)이 모두 있으면 그 자리로 읽는다 — 순서가 다르거나
 * 번호 열이 낀 시트도 맞게 읽힌다. 머리글로 알아봤지만 네 칸을 다 맞추지 못하면 표 순서로 읽고 headerUnmapped 로 알린다(요약 문장에 나온다).
 * shortcut: 줄·칸을 먼저 나눈 뒤 따옴표를 풀어서 칸 안의 줄바꿈·따옴표 안 쉼표는 행·칸이 갈린다. 머리글이 없는 시트는 표 순서로 읽어
 * 번호 열이 끼면 칸이 한 칸씩 밀린다 — 밀린 학번·전화번호는 스키마가 형식 오류로 잡지만, 머리글 없이 이름·학과 자리만 바뀐 시트는 잡지 못한다.
 * 알아보는 머리글 단어는 HEADER_WORD_OF_COLUMN 의 목록뿐이다('소속학과' 같은 다른 이름은 표 순서 + 안내).
 * 그런 시트가 잦으면 CSV 파서(따옴표 상태 기계)·값 모양으로 열 맞추기로 바꾼다.
 */
export function parseRosterPaste(text: string, options: RosterPasteOptions): RosterPasteResult {
  const delimiter = text.includes('\t') ? '\t' : ',';
  const lines = text.split(LINE_BREAK).filter((line) => line.trim().length > 0);
  const seenStudentIds = new Set(options.existingStudentIds);
  const rows: RosterPasteRow[] = [];
  let needsReviewCount = 0;
  let skippedSelfCount = 0;
  let skippedDuplicateCount = 0;
  let skippedOverflowCount = 0;
  let columnIndexes = POSITIONAL_COLUMN_INDEXES;
  let headerUnmapped = false;
  lines.forEach((line, lineIndex) => {
    // 줄 전체를 trim 하지 않는다 — 앞 칸이 빈 줄(맨 앞 탭)의 칸이 밀리지 않게 칸마다 다듬는다.
    const cells = line.split(delimiter).map(unquoteCell);
    const headerWords = lineIndex === 0 ? cells.map(headerWordOf) : [];
    if (headerWords.some((word) => HEADER_CELL.test(word))) {
      const headerColumnIndexes = columnIndexesFromHeader(headerWords);
      headerUnmapped = headerColumnIndexes === null;
      columnIndexes = headerColumnIndexes ?? POSITIONAL_COLUMN_INDEXES;
      return;
    }
    const name = cells[columnIndexes.name] ?? '';
    const studentId = cells[columnIndexes.studentId] ?? '';
    const department = cells[columnIndexes.department] ?? '';
    const rawPhone = cells[columnIndexes.phone] ?? '';
    if (studentId === options.applicantStudentId) {
      skippedSelfCount += 1;
      return;
    }
    if (STUDENT_ID_PATTERN.test(studentId) && seenStudentIds.has(studentId)) {
      skippedDuplicateCount += 1;
      return;
    }
    if (rows.length >= options.remainingCapacity) {
      skippedOverflowCount += 1;
      return;
    }
    const phone = normalizePastedPhone(rawPhone);
    const looksComplete =
      name !== '' && STUDENT_ID_PATTERN.test(studentId) && department !== '' && PHONE_PATTERN.test(phone);
    if (!looksComplete) needsReviewCount += 1;
    if (STUDENT_ID_PATTERN.test(studentId)) seenStudentIds.add(studentId);
    rows.push({ name, studentId, department, phone });
  });
  return { rows, needsReviewCount, skippedSelfCount, skippedDuplicateCount, skippedOverflowCount, headerUnmapped };
}

export function rosterPasteSummary(result: RosterPasteResult): string {
  const parts = [`${result.rows.length}명 추가`];
  if (result.needsReviewCount > 0) parts.push(`${result.needsReviewCount}줄 확인 필요`);
  if (result.skippedSelfCount > 0) parts.push(`본인 줄 ${result.skippedSelfCount}개 건너뜀`);
  if (result.skippedDuplicateCount > 0) parts.push(`이미 있는 학번 ${result.skippedDuplicateCount}줄 건너뜀`);
  if (result.skippedOverflowCount > 0) {
    parts.push(`명단 상한(${CLUB_REGISTRATION_REQUIREMENTS.MAX_ROSTER_SIZE}명)을 넘는 ${result.skippedOverflowCount}줄 건너뜀`);
  }
  if (result.headerUnmapped) parts.push('머리글을 다 알아보지 못해 표 순서로 읽었어요');
  return parts.join(', ');
}
