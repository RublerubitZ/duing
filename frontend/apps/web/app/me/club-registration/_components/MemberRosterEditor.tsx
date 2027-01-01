'use client';

import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';

import { CLUB_REGISTRATION_REQUIREMENTS } from '@duing/schemas';
import { Field } from '@/app/_components/Field';
import { formatPhone } from '@/app/_components/PhoneInput';
import { cn } from '@/app/_lib/cn';
import { Lock, X } from '@/components/duing/Icon';
import { FOCUS_SCROLL_MARGIN_CLASS } from '@/components/progress/ProgressRail';
import { REGISTRATION_INPUT_CLASS } from './fieldStyles';
import { newRowKey, registrationFieldId } from '../_lib/registrationForm';
import { parseRosterPaste, rosterPasteSummary } from '../_lib/rosterPaste';
import type { MouseEvent } from 'react';
import type { ClubRegistrationFormValues, ClubRegistrationMemberRow } from '@duing/schemas';
import type { RegistrationSectionProps } from './RegistrationSection';
import type { ApplicantField } from '../_lib/registrationForm';

type Props = RegistrationSectionProps & {
  lockedApplicantFields: ReadonlySet<ApplicantField>;
  /** 제출을 시도한 뒤에만 참 — 그 전에는 건드린 칸의 오류만 보여 '오류만 보기'가 오류 있는 행까지 숨긴다. */
  errorFilterAvailable: boolean;
};

type RosterColumn = {
  field: ApplicantField;
  label: string;
  placeholder: string;
  inputMode?: 'numeric' | 'tel';
  /** 모바일 카드(6칸 격자)에서의 자리 — 1줄 번호·삭제(3+3), 2줄 이름·학번(3+3 — 8자리 학번이 390 폭에서 잘리지 않게), 3줄 학과·전화(3+3). */
  mobileCellClass: string;
};

type OfficerField = 'viceLeaderRowKey' | 'treasurerRowKey';

type MemberRosterRowProps = {
  member: ClubRegistrationMemberRow;
  rowIndex: number;
  lockedFields: ReadonlySet<ApplicantField>;
  nameError: string | undefined;
  studentIdError: string | undefined;
  departmentError: string | undefined;
  phoneError: string | undefined;
  hiddenOnMobile: boolean;
  onFieldChange: (rowIndex: number, field: ApplicantField, value: string) => void;
  onTouch: (fieldKey: string) => void;
  onRemove: (rowIndex: number) => void;
};

const ROSTER_COLUMNS: ReadonlyArray<RosterColumn> = [
  { field: 'name', label: '이름', placeholder: '홍길동', mobileCellClass: 'max-md:order-3 max-md:col-span-3' },
  {
    field: 'studentId',
    label: '학번',
    placeholder: '20260001',
    inputMode: 'numeric',
    mobileCellClass: 'max-md:order-4 max-md:col-span-3',
  },
  { field: 'department', label: '학과', placeholder: '컴퓨터공학과', mobileCellClass: 'max-md:order-5 max-md:col-span-3' },
  {
    field: 'phone',
    label: '전화번호',
    placeholder: '010-1234-5678',
    inputMode: 'tel',
    mobileCellClass: 'max-md:order-6 max-md:col-span-3',
  },
];

const OFFICER_FIELDS: ReadonlyArray<{ field: OfficerField; label: string }> = [
  { field: 'viceLeaderRowKey', label: '부회장' },
  { field: 'treasurerRowKey', label: '총무' },
];

const STUDENT_ID_PATTERN = /^\d{8}$/;
const RESELECT_MESSAGE = '삭제한 회원이 맡던 자리예요. 다시 골라 주세요.';
const NO_LOCKED_FIELDS: ReadonlySet<ApplicantField> = new Set();
const MAX_LISTED_ERROR_ROWS = 5;
const { CENTRAL_MIN_MEMBERS, MAX_ROSTER_SIZE } = CLUB_REGISTRATION_REQUIREMENTS;

function officerPatch(field: OfficerField, rowKey: string): Partial<ClubRegistrationFormValues> {
  return field === 'viceLeaderRowKey' ? { viceLeaderRowKey: rowKey } : { treasurerRowKey: rowKey };
}

/** 누르는 순간 치던 칸이 blur 되면 오류 글이 생겨 버튼이 밀리고 클릭이 빗나간다 — 포커스는 클릭 처리에서 옮긴다. */
function keepFocusWhilePressing(event: MouseEvent) {
  event.preventDefault();
}

/** 고칠 행 안내 — '고칠 행 7개: 3번, 8번, 12번, 20번, 31번 외 2개'. */
function errorRowsText(rowNumbers: readonly number[]): string {
  const listedRows = rowNumbers.slice(0, MAX_LISTED_ERROR_ROWS).map((rowNumber) => `${rowNumber}번`).join(', ');
  const unlistedCount = rowNumbers.length - MAX_LISTED_ERROR_ROWS;
  return `고칠 행 ${rowNumbers.length}개: ${listedRows}${unlistedCount > 0 ? ` 외 ${unlistedCount}개` : ''}`;
}

/** 임원 선택지 — 명단 번호를 앞에 붙여 같은 이름을 가른다('2. 박서연 · 20231100'). */
function officerOptionLabel(member: ClubRegistrationMemberRow, rowNumber: number): string {
  return `${rowNumber}. ${member.name.trim() || '이름 없음'} · ${member.studentId.trim() || '학번 없음'}`;
}

function withMemberField(member: ClubRegistrationMemberRow, field: ApplicantField, value: string): ClubRegistrationMemberRow {
  switch (field) {
    case 'name':
      return { ...member, name: value };
    case 'studentId':
      return { ...member, studentId: value };
    case 'department':
      return { ...member, department: value };
    case 'phone':
      return { ...member, phone: value };
  }
}

// 300행 명단에서 한 칸을 칠 때 그 행만 다시 그린다 — 값·오류는 원시값, 콜백은 안정된 참조로 받는다.
const MemberRosterRow = memo(function MemberRosterRow({
  member,
  rowIndex,
  lockedFields,
  nameError,
  studentIdError,
  departmentError,
  phoneError,
  hiddenOnMobile,
  onFieldChange,
  onTouch,
  onRemove,
}: MemberRosterRowProps) {
  const rowNumber = rowIndex + 1;
  const isApplicant = rowIndex === 0;
  const errorByField: Record<ApplicantField, string | undefined> = {
    name: nameError,
    studentId: studentIdError,
    department: departmentError,
    phone: phoneError,
  };
  return (
    <tr
      className={cn(
        'max-md:grid max-md:grid-cols-6 max-md:gap-2 max-md:rounded-lg max-md:border max-md:border-line max-md:p-3',
        // 포커스가 행 안에 있으면 숨기지 않는다 — 마지막 오류를 고친 순간 치던 카드가 사라지지 않게.
        hiddenOnMobile && 'max-md:[&:not(:focus-within)]:hidden',
      )}
    >
      <td className="border-b border-line px-2 py-2 align-top text-sm tabular-nums text-charcoal-2 max-md:order-1 max-md:col-span-3 max-md:border-0 max-md:p-0">
        <span className="inline-flex min-h-11 items-center">{rowNumber}</span>
      </td>
      {ROSTER_COLUMNS.map((column) => {
        const fieldKey = `members.${rowIndex}.${column.field}`;
        const inputId = registrationFieldId(fieldKey);
        const cellError = errorByField[column.field];
        if (lockedFields.has(column.field)) {
          // 계정에서 온 값(1행) — 입력칸 없이 글자로 보인다. 칸 이름은 PC 는 머리글(th), 모바일은 숨긴 글이 준다. 고치려면 ④의 '내 정보 고치기'로 간다.
          return (
            <td
              key={column.field}
              className={cn('border-b border-line px-2 py-2 align-top max-md:border-0 max-md:p-0', column.mobileCellClass)}
            >
              <span className="flex min-h-11 flex-wrap items-center gap-1.5 text-sm tabular-nums text-charcoal">
                {/* 모바일 카드에는 머리글(th)이 없다 — 칸 이름을 보조 기술에만 준다. */}
                <span className="sr-only md:hidden">{column.label}</span>
                <span>{member[column.field]}</span>
                {column.field === 'name' && (
                  <span className="whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-paper">
                    본인 · 회장
                  </span>
                )}
              </span>
              {/* 잠긴 칸도 오류는 보인다 — 다른 행이 내 학번을 적으면 1행 학번에도 겹침이 걸린다. */}
              {cellError && (
                <p id={`${inputId}-error`} className="mt-1 text-xs text-coral-deep">
                  {cellError}
                </p>
              )}
            </td>
          );
        }
        return (
          <td
            key={column.field}
            className={cn('border-b border-line px-2 py-2 align-top max-md:border-0 max-md:p-0', column.mobileCellClass)}
          >
            <input
              id={inputId}
              type="text"
              value={member[column.field]}
              inputMode={column.inputMode}
              autoComplete="off"
              placeholder={column.placeholder}
              aria-label={`${rowNumber}번째 회원 ${column.label}`}
              aria-invalid={cellError ? true : undefined}
              aria-describedby={cellError ? `${inputId}-error` : undefined}
              onChange={(event) =>
                onFieldChange(
                  rowIndex,
                  column.field,
                  column.field === 'phone' ? formatPhone(event.target.value) : event.target.value,
                )
              }
              onBlur={() => onTouch(fieldKey)}
              className={cn(REGISTRATION_INPUT_CLASS, 'min-w-0 px-2.5 text-sm')}
            />
            {cellError && (
              <p id={`${inputId}-error`} className="mt-1 text-xs text-coral-deep">
                {cellError}
              </p>
            )}
          </td>
        );
      })}
      <td className="border-b border-line px-2 py-2 text-right align-top max-md:order-2 max-md:col-span-3 max-md:border-0 max-md:p-0">
        {isApplicant ? (
          // 본인 행은 지울 수 없다 — 삭제 자리에 자물쇠(장식). 뜻은 이름 옆 '본인 · 회장' 이 글로 준다.
          <span className="inline-grid size-11 place-items-center text-charcoal-3">
            <Lock aria-hidden="true" size={16} />
          </span>
        ) : (
          <button
            id={registrationFieldId(`members.${rowIndex}.remove`)}
            type="button"
            aria-label={`${rowNumber}번째 회원 삭제`}
            onMouseDown={keepFocusWhilePressing}
            onClick={() => onRemove(rowIndex)}
            className={cn(
              'inline-grid size-11 place-items-center rounded-md text-charcoal-3 transition-colors hover:bg-danger/5 hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink',
              FOCUS_SCROLL_MARGIN_CLASS,
            )}
          >
            <X aria-hidden="true" size={18} />
          </button>
        )}
      </td>
    </tr>
  );
});

export function MemberRosterEditor({
  values,
  errorOf,
  onChange,
  onTouch,
  lockedApplicantFields,
  errorFilterAvailable,
}: Props) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteSummary, setPasteSummary] = useState('');
  const [showErrorsOnly, setShowErrorsOnly] = useState(false);
  const [reselectFields, setReselectFields] = useState<ReadonlySet<OfficerField>>(new Set());
  // 행 추가·삭제 뒤 포커스를 보낼 요소 id — 새 행이 그려진 다음 effect 가 옮긴다.
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const pasteId = useId();
  const rosterHeadingId = useId();
  const officersHeadingId = useId();
  // 삭제 콜백이 지금 명단·임원 선택을 읽는 자리 — 콜백을 렌더마다 새로 만들지 않아 memo 행이 다시 그려지지 않게 한다.
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const addButtonId = registrationFieldId('members.add');
  const rosterErrorId = `${registrationFieldId('members')}-error`;
  const members = values.members;
  const applicantStudentId = members[0]?.studentId ?? '';
  const rosterError = errorOf('members');
  const filterToErrors = errorFilterAvailable && showErrorsOnly;
  const rosterFull = members.length >= MAX_ROSTER_SIZE;
  const addLimitId = `${addButtonId}-limit`;
  const rowErrors = members.map((_, rowIndex) => ({
    nameError: errorOf(`members.${rowIndex}.name`),
    studentIdError: errorOf(`members.${rowIndex}.studentId`),
    departmentError: errorOf(`members.${rowIndex}.department`),
    phoneError: errorOf(`members.${rowIndex}.phone`),
  }));
  // 잠긴 본인 칸(학번 겹침 등)은 여기서 고칠 수 없어 세지 않는다 — 오류 글은 그 칸 아래에 그대로 보인다.
  const errorFieldKeys = members
    .flatMap((_, rowIndex) =>
      ROSTER_COLUMNS.filter((column) => rowIndex > 0 || !lockedApplicantFields.has(column.field)).map(
        (column) => `members.${rowIndex}.${column.field}`,
      ),
    )
    .filter((fieldKey) => errorOf(fieldKey) !== undefined);
  const errorRowNumbers = [...new Set(errorFieldKeys.map((fieldKey) => Number(fieldKey.split('.')[1]) + 1))];
  const noRowHasError = rowErrors.every(
    ({ nameError, studentIdError, departmentError, phoneError }) =>
      !nameError && !studentIdError && !departmentError && !phoneError,
  );

  useEffect(() => {
    if (pendingFocusId === null) return;
    (document.getElementById(pendingFocusId) ?? document.getElementById(addButtonId))?.focus();
    setPendingFocusId(null);
  }, [pendingFocusId, addButtonId]);

  const updateMember = useCallback(
    (rowIndex: number, field: ApplicantField, nextValue: string) => {
      onChange((current) => ({
        members: current.members.map((member, index) =>
          index === rowIndex ? withMemberField(member, field, nextValue) : member,
        ),
      }));
    },
    [onChange],
  );

  const removeMember = useCallback(
    (rowIndex: number) => {
      const current = valuesRef.current;
      const removedMember = current.members[rowIndex];
      if (removedMember === undefined) return;
      const clearedFields = OFFICER_FIELDS.map(({ field }) => field).filter(
        (field) => current[field] === removedMember.rowKey,
      );
      const patch: Partial<ClubRegistrationFormValues> = {
        members: current.members.filter((_, index) => index !== rowIndex),
      };
      clearedFields.forEach((field) => {
        patch[field] = '';
      });
      onChange(patch);
      if (clearedFields.length > 0) {
        setReselectFields((currentFields) => new Set([...currentFields, ...clearedFields]));
      }
      // 같은 자리로 올라온 다음 행의 삭제 버튼 — 마지막 행이었으면 '행 추가' 로 물러선다.
      setPendingFocusId(registrationFieldId(`members.${rowIndex}.remove`));
    },
    [onChange],
  );

  function focusFirstErrorCell() {
    const firstErrorKey = errorFieldKeys[0];
    if (firstErrorKey === undefined) return;
    const errorInput = document.getElementById(registrationFieldId(firstErrorKey));
    // 기본 포커스 스크롤은 칸을 명단 상자의 고정 머리글 밑에 둘 수 있어 가운데로 직접 옮긴다.
    errorInput?.focus({ preventScroll: true });
    errorInput?.scrollIntoView?.({ block: 'center' }); // jsdom 에는 scrollIntoView 가 없다
  }

  function addMember() {
    if (rosterFull) return;
    onChange({ members: [...members, { rowKey: newRowKey(), name: '', studentId: '', department: '', phone: '' }] });
    setPendingFocusId(registrationFieldId(`members.${members.length}.name`));
  }

  function togglePasteBox(event: MouseEvent<HTMLButtonElement>) {
    // 펼치면 상자의 입력칸으로, 접으면 버튼으로 보낸다 — 누르는 동안 포커스를 안 옮기므로 접을 때 사라지는 입력칸에 남지 않게.
    if (pasteOpen) event.currentTarget.focus();
    else setPendingFocusId(pasteId);
    setPasteOpen((current) => !current);
  }

  function addPastedRows() {
    const result = parseRosterPaste(pasteText, {
      applicantStudentId,
      existingStudentIds: new Set(members.map((member) => member.studentId.trim()).filter((studentId) => studentId !== '')),
      remainingCapacity: Math.max(0, MAX_ROSTER_SIZE - members.length),
    });
    if (result.rows.length > 0) {
      onChange({ members: [...members, ...result.rows.map((row) => ({ rowKey: newRowKey(), ...row }))] });
      // 붙여 넣은 행은 칸을 하나씩 떠나지 않으므로 바로 건드린 칸으로 본다 — 모양이 어긋난 줄의 오류가 곧바로 보이게. 한 번에 넘긴다.
      onTouch(
        result.rows.flatMap((_, pastedIndex) =>
          ROSTER_COLUMNS.map((column) => `members.${members.length + pastedIndex}.${column.field}`),
        ),
      );
    }
    setPasteSummary(rosterPasteSummary(result));
    setPasteText('');
    // 글이 비면 '명단에 추가'가 꺼져 포커스가 빠진다 — 붙여넣기 상자로 돌려보낸다.
    setPendingFocusId(pasteId);
  }

  function selectOfficer(field: OfficerField, rowKey: string) {
    onChange(officerPatch(field, rowKey));
    setReselectFields((current) => new Set([...current].filter((reselectField) => reselectField !== field)));
  }

  // 임원 후보 = 이름·학번이 채워진 2행 이후 — 지금 고른 행은 모양이 깨져도 선택이 사라지지 않게 남긴다. 번호는 명단 번호 그대로다.
  const officerCandidates = members
    .map((member, rowIndex) => ({ member, rowNumber: rowIndex + 1 }))
    .slice(1)
    .filter(
      ({ member }) =>
        (member.name.trim() !== '' && STUDENT_ID_PATTERN.test(member.studentId.trim())) ||
        member.rowKey === values.viceLeaderRowKey ||
        member.rowKey === values.treasurerRowKey,
    );
  const applicantName = members[0]?.name.trim() ?? '';

  return (
    <div className="flex flex-col gap-4">
      {/* 명단 인원 오류('members')의 이동 대상 — 입력칸이 없는 오류라 묶음이 칸 id 를 갖고 프로그램 포커스를 받는다. */}
      <div
        id={registrationFieldId('members')}
        tabIndex={-1}
        role="group"
        aria-labelledby={rosterHeadingId}
        aria-describedby={rosterError ? rosterErrorId : undefined}
        className={cn(
          'flex flex-col gap-4 rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink',
          FOCUS_SCROLL_MARGIN_CLASS,
        )}
      >
        {/* 고칠 행 안내는 이 줄 안에 둔다(PC 는 안내 두 줄까지 높이가 그대로) — 칸을 떠나는 순간 표가 밀리면 누르던 버튼을 놓친다. */}
        <div className="flex min-h-11 flex-wrap items-end justify-between gap-2 md:flex-nowrap">
          <div className="md:shrink-0">
            <h3 id={rosterHeadingId} className="text-[15px] font-semibold text-ink-deep">
              회원 명단
            </h3>
            <p className="mt-0.5 text-xs text-charcoal-3">이름 · 학번 · 학과 · 전화번호 · {CENTRAL_MIN_MEMBERS}명 이상</p>
          </div>
          <div className="flex items-center gap-3 md:min-w-0">
            {errorRowNumbers.length > 0 && (
              <>
                <p className="break-keep text-sm leading-tight text-coral-deep">{errorRowsText(errorRowNumbers)}</p>
                <button
                  type="button"
                  onClick={focusFirstErrorCell}
                  className={cn('btn btn-secondary btn-sm min-h-11 shrink-0', FOCUS_SCROLL_MARGIN_CLASS)}
                >
                  고칠 칸으로 이동
                </button>
              </>
            )}
            <p className="shrink-0 text-sm font-semibold tabular-nums text-sage-deep">{members.length}명</p>
          </div>
        </div>
        {rosterError && (
          <p id={rosterErrorId} className="text-xs text-coral-deep">
            {rosterError}
          </p>
        )}

        {errorFilterAvailable && (
          <button
            type="button"
            aria-pressed={showErrorsOnly}
            onClick={() => setShowErrorsOnly((current) => !current)}
            className={cn('btn btn-ghost btn-sm min-h-11 self-end md:hidden', FOCUS_SCROLL_MARGIN_CLASS)}
          >
            오류만 보기
          </button>
        )}

        <div className={cn(members.length > CENTRAL_MIN_MEMBERS && 'md:max-h-[60vh] md:overflow-y-auto')}>
          <table className="w-full border-separate border-spacing-0 text-left max-md:block">
            <caption className="sr-only">회원 명단 — 1행은 신청자 본인</caption>
            <thead className="max-md:hidden md:sticky md:top-0 md:z-10 md:bg-paper">
              <tr className="text-[13px] text-charcoal-2">
                <th scope="col" className="w-14 border-b border-line px-2 py-2 font-semibold">
                  번호
                </th>
                {ROSTER_COLUMNS.map((column) => (
                  <th key={column.field} scope="col" className="border-b border-line px-2 py-2 font-semibold">
                    {column.label}
                  </th>
                ))}
                <th scope="col" className="w-14 border-b border-line px-2 py-2">
                  <span className="sr-only">삭제</span>
                </th>
              </tr>
            </thead>
            <tbody className="max-md:flex max-md:flex-col max-md:gap-3">
              {members.map((member, rowIndex) => {
                const { nameError, studentIdError, departmentError, phoneError } = rowErrors[rowIndex] ?? {};
                const rowHasError = Boolean(nameError || studentIdError || departmentError || phoneError);
                return (
                  <MemberRosterRow
                    key={member.rowKey}
                    member={member}
                    rowIndex={rowIndex}
                    lockedFields={rowIndex === 0 ? lockedApplicantFields : NO_LOCKED_FIELDS}
                    nameError={nameError}
                    studentIdError={studentIdError}
                    departmentError={departmentError}
                    phoneError={phoneError}
                    // 포커스를 보낼 행은 숨기지 않는다 — 새 행의 오류는 한 박자 늦게 잡혀, 숨긴 채면 포커스가 실패하고 이어 친 글자가 이전 칸에 들어간다.
                    hiddenOnMobile={
                      filterToErrors &&
                      !rowHasError &&
                      !pendingFocusId?.startsWith(registrationFieldId(`members.${rowIndex}.`))
                    }
                    onFieldChange={updateMember}
                    onTouch={onTouch}
                    onRemove={removeMember}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
        {filterToErrors && noRowHasError && <p className="text-sm text-charcoal-2 md:hidden">오류가 있는 행이 없어요</p>}

        {/* 시안: 표 아래 버튼 2개 + 안내 한 줄. 붙여넣기 상자는 버튼을 눌러야 그 자리에 펼쳐진다. */}
        <div className="flex flex-wrap gap-2" onMouseDown={keepFocusWhilePressing}>
          <button
            id={addButtonId}
            type="button"
            onClick={addMember}
            aria-disabled={rosterFull || undefined}
            aria-describedby={rosterFull ? addLimitId : undefined}
            className={cn(
              'btn btn-secondary min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
              FOCUS_SCROLL_MARGIN_CLASS,
            )}
          >
            행 추가
          </button>
          <button
            type="button"
            aria-expanded={pasteOpen}
            aria-controls={`${pasteId}-panel`}
            onClick={togglePasteBox}
            className={cn('btn btn-secondary min-h-11 border-dashed', FOCUS_SCROLL_MARGIN_CLASS)}
          >
            스프레드시트에서 붙여넣기
          </button>
        </div>
        {rosterFull && (
          <p id={addLimitId} className="text-xs text-charcoal-2">
            명단은 {MAX_ROSTER_SIZE}명까지 올릴 수 있어요.
          </p>
        )}
        <p id={`${pasteId}-hint`} className="break-keep text-xs text-charcoal-3">
          엑셀·구글 시트에서 네 칸을 그대로 복사해 붙여 넣으면 한 번에 채워져요. 첫 줄의 머리글과 내 학번 줄은 건너뛰어요.
        </p>
        {pasteOpen && (
          <div id={`${pasteId}-panel`} className="rounded-md border border-dashed border-line p-3">
            {/* 버튼과 같은 글이라 눈에는 숨기고 입력칸 이름으로만 쓴다. */}
            <label htmlFor={pasteId} className="sr-only">
              스프레드시트에서 붙여넣기
            </label>
            <p id={`${pasteId}-columns`} className="text-xs text-charcoal-3">
              이름·학번·학과·전화번호 순서의 네 칸만 붙여 주세요(번호 같은 다른 열은 빼고). 이미 있는 학번은 건너뛰어요.
            </p>
            <textarea
              id={pasteId}
              aria-describedby={`${pasteId}-hint ${pasteId}-columns`}
              rows={3}
              value={pasteText}
              onChange={(event) => setPasteText(event.target.value)}
              className={cn(REGISTRATION_INPUT_CLASS, 'mt-2 text-sm')}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-xs text-charcoal-2">
                {pasteSummary}
              </p>
              <button
                type="button"
                onMouseDown={keepFocusWhilePressing}
                onClick={addPastedRows}
                disabled={pasteText.trim() === ''}
                className={cn('btn btn-secondary btn-sm min-h-11', FOCUS_SCROLL_MARGIN_CLASS)}
              >
                명단에 추가
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 시안: '임원' 소제목 + 3칸(회장은 본인 고정) + 안내 한 줄. 겸임은 스키마(checkOfficers)가 막는다. */}
      <div role="group" aria-labelledby={officersHeadingId} className="flex flex-col gap-2">
        <h3 id={officersHeadingId} className="text-[15px] font-semibold text-ink-deep">
          임원
        </h3>
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink">회장</p>
            <p className="flex min-h-11 items-center rounded-md bg-cream px-3.5 py-2.5 text-[15px] text-charcoal-2">
              {applicantName} (본인)
            </p>
          </div>
          {OFFICER_FIELDS.map(({ field, label }) => {
            const selectId = registrationFieldId(field);
            return (
              <Field
                key={field}
                id={selectId}
                label={label}
                required
                error={reselectFields.has(field) ? RESELECT_MESSAGE : errorOf(field)}
              >
                <select
                  id={selectId}
                  value={values[field]}
                  onChange={(event) => selectOfficer(field, event.target.value)}
                  onBlur={() => onTouch(field)}
                  className={REGISTRATION_INPUT_CLASS}
                >
                  <option value="">{label} 고르기</option>
                  {officerCandidates.map(({ member, rowNumber }) => (
                    <option key={member.rowKey} value={member.rowKey}>
                      {officerOptionLabel(member, rowNumber)}
                    </option>
                  ))}
                </select>
              </Field>
            );
          })}
        </div>
        <p className="break-keep text-xs text-charcoal-3">
          명단에 적은 사람 중에서 골라요. 한 사람이 두 자리를 함께 맡을 수는 없어요.
        </p>
      </div>
    </div>
  );
}
