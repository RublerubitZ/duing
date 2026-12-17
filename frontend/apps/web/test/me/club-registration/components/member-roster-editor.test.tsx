import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { User } from '@duing/types';

import { MemberRosterEditor } from '@/app/me/club-registration/_components/MemberRosterEditor';
import {
  applyRegistrationPatch,
  collectRegistrationIssues,
  emptyRegistrationValues,
  lockedApplicantFieldsOf,
} from '@/app/me/club-registration/_lib/registrationForm';
import { APPLICANT, PASTED_ROSTER_ROWS } from '../club-registration.data';

type HarnessProps = {
  applicant?: User;
  initialValues?: ClubRegistrationFormValues;
  showAllErrors?: boolean;
  errorFilterAvailable?: boolean;
};

// 폼 컨테이너와 같은 규칙으로 값을 들고 있는 시험대 — 칸을 떠난(blur) 뒤에만 오류를 돌려준다.
function RosterHarness({ applicant = APPLICANT, initialValues, showAllErrors = false, errorFilterAvailable = false }: HarnessProps) {
  const [values, setValues] = useState<ClubRegistrationFormValues>(
    () => initialValues ?? { ...emptyRegistrationValues(applicant), centralClub: true },
  );
  const [touchedKeys, setTouchedKeys] = useState<ReadonlySet<string>>(new Set());
  const [lockedApplicantFields] = useState(() => lockedApplicantFieldsOf(applicant));
  const issues = collectRegistrationIssues(values);
  return (
    <MemberRosterEditor
      values={values}
      errorOf={(fieldKey) => (showAllErrors || touchedKeys.has(fieldKey) ? issues[fieldKey] : undefined)}
      onChange={(patch) => setValues((current) => applyRegistrationPatch(current, patch))}
      onTouch={(fieldKeys) =>
        setTouchedKeys((current) => new Set([...current, ...(typeof fieldKeys === 'string' ? [fieldKeys] : fieldKeys)]))
      }
      lockedApplicantFields={lockedApplicantFields}
      errorFilterAvailable={errorFilterAvailable}
    />
  );
}

function valuesWithRows(rowCount: number, overrides: Partial<ClubRegistrationFormValues> = {}): ClubRegistrationFormValues {
  const base = emptyRegistrationValues(APPLICANT);
  return {
    ...base,
    centralClub: true,
    members: [
      ...base.members,
      ...PASTED_ROSTER_ROWS.slice(0, rowCount).map((row, index) => ({ rowKey: `row-${index + 2}`, ...row })),
    ],
    ...overrides,
  };
}

// 모바일 '오류만 보기'의 숨김 — 행 안에 포커스가 있으면 숨기지 않는다.
const HIDDEN_WHEN_ERRORS_ONLY = 'max-md:[&:not(:focus-within)]:hidden';

describe('MemberRosterEditor', () => {
  it('1행은 신청자 본인 — 계정 값은 입력칸 없이 글자로 보이고, 삭제 버튼 대신 본인 · 회장 표시와 자물쇠를 단다', () => {
    render(<RosterHarness />);
    const applicantRow = screen.getByText('본인 · 회장').closest('tr');
    expect(applicantRow).toHaveTextContent('김두잉');
    expect(applicantRow).toHaveTextContent(APPLICANT.studentId);
    for (const column of ['이름', '학번', '학과', '전화번호']) {
      expect(screen.queryByLabelText(`1번째 회원 ${column}`)).toBeNull();
    }
    expect(screen.queryByRole('button', { name: '1번째 회원 삭제' })).toBeNull();
    expect(screen.getByRole('group', { name: '임원' })).toHaveTextContent('김두잉 (본인)');
  });

  // Review Focus 2
  it('계정 학과가 비어 있으면 1행 학과 칸만 직접 입력할 수 있다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness applicant={{ ...APPLICANT, major: '' }} />);
    const departmentInput = screen.getByLabelText('1번째 회원 학과');
    expect(departmentInput).not.toHaveAttribute('readonly');
    await user.type(departmentInput, '컴퓨터공학과');
    expect(departmentInput).toHaveValue('컴퓨터공학과');
    expect(screen.queryByLabelText('1번째 회원 이름')).toBeNull();
  });

  it('행 추가를 누르면 빈 행이 생기고 그 행 이름 칸으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness />);
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    expect(screen.getByLabelText('2번째 회원 이름')).toHaveFocus();
  });

  it('명단 칸은 브라우저 자동 완성을 끈다 — 함께 쓰는 PC 에 다른 회원의 이름·전화번호가 남지 않게', () => {
    render(<RosterHarness initialValues={valuesWithRows(1)} />);
    for (const column of ['이름', '학번', '학과', '전화번호']) {
      expect(screen.getByLabelText(`2번째 회원 ${column}`)).toHaveAttribute('autocomplete', 'off');
    }
  });

  it('전화번호 칸은 숫자만 쳐도 가입 형식(010-0000-0000)으로 맞춘다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness initialValues={valuesWithRows(1)} />);
    const phoneInput = screen.getByLabelText('2번째 회원 전화번호');
    await user.clear(phoneInput);
    await user.type(phoneInput, '01099998888');
    expect(phoneInput).toHaveValue('010-9999-8888');
  });

  it('임원으로 고른 행을 지우면 그 칸을 비우고 다시 골라 달라고 알린다 — 다시 고르면 안내가 사라진다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness initialValues={valuesWithRows(3, { viceLeaderRowKey: 'row-2', treasurerRowKey: 'row-3' })} />);
    expect(screen.getByLabelText(/^부회장/)).toHaveDisplayValue('2. 회원2 · 20260002');

    await user.click(screen.getByRole('button', { name: '2번째 회원 삭제' }));

    expect(screen.getByLabelText(/^부회장/)).toHaveDisplayValue('부회장 고르기');
    expect(screen.getByText('삭제한 회원이 맡던 자리예요. 다시 골라 주세요.')).toBeInTheDocument();
    // 한 행이 빠져 번호가 하나씩 당겨진다.
    expect(screen.getByLabelText(/^총무/)).toHaveDisplayValue('2. 회원3 · 20260003');

    await user.selectOptions(screen.getByLabelText(/^부회장/), '3. 회원4 · 20260004');
    expect(screen.queryByText('삭제한 회원이 맡던 자리예요. 다시 골라 주세요.')).toBeNull();
  });

  it('행을 지우면 같은 자리의 다음 행 삭제 버튼으로 포커스가 간다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness initialValues={valuesWithRows(2)} />);
    await user.click(screen.getByRole('button', { name: '2번째 회원 삭제' }));
    expect(screen.getByRole('button', { name: '2번째 회원 삭제' })).toHaveFocus();
    expect(screen.getByLabelText('2번째 회원 이름')).toHaveValue('회원3');
  });

  it('칸을 떠난 뒤에만 오류를 보이고, 오류 문구를 aria-describedby 로 잇는다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness initialValues={valuesWithRows(1)} />);
    const studentIdInput = screen.getByLabelText('2번째 회원 학번');
    await user.clear(studentIdInput);
    await user.type(studentIdInput, '123');
    expect(studentIdInput).not.toHaveAttribute('aria-invalid');

    await user.tab();

    expect(studentIdInput).toHaveAttribute('aria-invalid', 'true');
    expect(studentIdInput).toHaveAccessibleDescription('명단 2번째 행의 학번 형식이 올바르지 않습니다.');
  });

  it('1행(계정 값으로 잠긴 칸)에도 오류 문장을 보인다 — 다른 행이 내 학번을 적은 경우', () => {
    const values = valuesWithRows(1);
    render(
      <RosterHarness
        showAllErrors
        initialValues={{
          ...values,
          members: values.members.map((member, index) => (index === 1 ? { ...member, studentId: APPLICANT.studentId } : member)),
        }}
      />,
    );
    expect(screen.getByText('본인 · 회장').closest('tr')).toHaveTextContent('명단 1번째 행의 학번이 다른 행과 겹칩니다.');
  });

  it('학번이 겹치면 두 행 모두에 알린다', () => {
    const values = valuesWithRows(2);
    render(
      <RosterHarness
        showAllErrors
        initialValues={{
          ...values,
          members: values.members.map((member, index) => (index === 2 ? { ...member, studentId: '20260002' } : member)),
        }}
      />,
    );
    expect(screen.getByLabelText('2번째 회원 학번')).toHaveAccessibleDescription('명단 2번째 행의 학번이 다른 행과 겹칩니다.');
    expect(screen.getByLabelText('3번째 회원 학번')).toHaveAccessibleDescription('명단 3번째 행의 학번이 다른 행과 겹칩니다.');
  });

  it('붙여넣기 버튼은 표 아래에 있고, 누르기 전에는 상자가 없다 — 누르면 상자가 펼쳐지고 포커스가 간다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness />);
    expect(
      screen.getByText('엑셀·구글 시트에서 네 칸을 그대로 복사해 붙여 넣으면 한 번에 채워져요. 첫 줄의 머리글과 내 학번 줄은 건너뛰어요.'),
    ).toBeInTheDocument();
    const pasteToggle = screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' });
    expect(pasteToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: '스프레드시트에서 붙여넣기' })).toBeNull();

    await user.click(pasteToggle);

    expect(pasteToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: '스프레드시트에서 붙여넣기' })).toHaveFocus();
    // 표(table) 뒤에 온다.
    expect(
      screen.getByRole('table').compareDocumentPosition(pasteToggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(pasteToggle);

    // 접으면 입력칸이 사라진다 — 포커스가 함께 사라지지 않게 버튼으로 돌아온다.
    expect(pasteToggle).toHaveAttribute('aria-expanded', 'false');
    expect(pasteToggle).toHaveFocus();
  });

  it('붙여넣기 상자의 줄을 행으로 더하고 결과를 한 문장으로 알린다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness />);
    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    // 번호 열 등이 끼면 칸이 밀린다 — 네 칸만 붙이라고 상자 설명으로 알린다.
    expect(screen.getByLabelText('스프레드시트에서 붙여넣기')).toHaveAccessibleDescription(
      /이름·학번·학과·전화번호 순서의 네 칸만 붙여 주세요/,
    );
    await user.click(screen.getByLabelText('스프레드시트에서 붙여넣기'));
    await user.paste(
      '이름\t학번\t학과\t전화번호\n김부회\t20260002\t경영학과\t010-2222-3333\n김두잉\t20260001\t컴퓨터공학과\t010-1234-5678\n이빠짐\t2026004',
    );
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    expect(screen.getByRole('status')).toHaveTextContent('2명 추가, 1줄 확인 필요, 본인 줄 1개 건너뜀');
    expect(screen.getByLabelText('2번째 회원 이름')).toHaveValue('김부회');
    expect(screen.getByLabelText('3번째 회원 학번')).toHaveValue('2026004');
    expect(screen.getByLabelText('스프레드시트에서 붙여넣기')).toHaveValue('');
    // 글이 비어 '명단에 추가'가 꺼진다 — 포커스는 붙여넣기 상자로 돌아온다(꺼진 버튼에서 빠지지 않게).
    expect(screen.getByLabelText('스프레드시트에서 붙여넣기')).toHaveFocus();
  });

  it('이미 명단에 있는 학번 줄은 붙여넣기에서 건너뛴다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness initialValues={valuesWithRows(1)} />);
    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByLabelText('스프레드시트에서 붙여넣기'));
    await user.paste('회원2\t20260002\t경영학과\t010-2000-0002\n박총무\t20260003\t회계학과\t010-3333-4444');
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    expect(screen.getByRole('status')).toHaveTextContent('1명 추가, 이미 있는 학번 1줄 건너뜀');
    expect(screen.getByLabelText('3번째 회원 이름')).toHaveValue('박총무');
  });

  it('붙여 넣은 행은 바로 건드린 칸으로 보아, 칸을 떠나지 않아도 오류를 보인다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness />);
    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByLabelText('스프레드시트에서 붙여넣기'));
    await user.paste('김부회\t20260002\t경영학과\t010-2222-3333\n이빠짐\t2026004');
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    expect(screen.getByLabelText('3번째 회원 학번')).toHaveAccessibleDescription('명단 3번째 행의 학번 형식이 올바르지 않습니다.');
    expect(screen.getByLabelText('3번째 회원 전화번호')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('2번째 회원 학번')).not.toHaveAttribute('aria-invalid');
  });

  it('붙여 넣은 행의 칸은 한 번의 호출로 모아 건드림으로 적고, 행 추가로 만든 행은 적지 않는다', async () => {
    const user = userEvent.setup();
    const handleTouch = vi.fn();
    const values = { ...emptyRegistrationValues(APPLICANT), centralClub: true };
    render(
      <MemberRosterEditor
        values={values}
        errorOf={() => undefined}
        onChange={() => {}}
        onTouch={handleTouch}
        lockedApplicantFields={lockedApplicantFieldsOf(APPLICANT)}
        errorFilterAvailable={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: '행 추가' }));
    expect(handleTouch).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByLabelText('스프레드시트에서 붙여넣기'));
    await user.paste('김부회\t20260002\t경영학과\t010-2222-3333\n박총무\t20260003\t회계학과\t010-3333-4444');
    handleTouch.mockClear();
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    // 값이 그대로인 시험대라 새 행은 지금 명단(1행) 뒤 자리 — 인덱스 키로 넘기고 행 키로 바꾸는 일은 컨테이너가 한다.
    expect(handleTouch).toHaveBeenCalledTimes(1);
    expect(handleTouch).toHaveBeenCalledWith([
      'members.1.name',
      'members.1.studentId',
      'members.1.department',
      'members.1.phone',
      'members.2.name',
      'members.2.studentId',
      'members.2.department',
      'members.2.phone',
    ]);
  });

  it('명단 인원 오류의 이동 대상 — 명단 묶음이 칸 id 를 갖고 프로그램으로 포커스를 받는다', () => {
    render(<RosterHarness showAllErrors />);
    const rosterGroup = screen.getByRole('group', { name: '회원 명단' });
    expect(rosterGroup).toHaveAttribute('id', 'club-registration-members');
    expect(rosterGroup).toHaveAttribute('tabindex', '-1');
    rosterGroup.focus();
    expect(rosterGroup).toHaveFocus();
  });

  it('명단 인원이 모자라면 명단 영역의 설명으로 잇고 머리에 보인다', () => {
    render(<RosterHarness showAllErrors />);
    expect(screen.getByRole('group', { name: '회원 명단' })).toHaveAccessibleDescription(
      '중앙동아리 명단은 25명 이상이어야 합니다.',
    );
    expect(screen.getByText('이름 · 학번 · 학과 · 전화번호 · 25명 이상')).toBeInTheDocument();
    expect(screen.getByText('1명')).toBeInTheDocument();
  });

  it('모바일 카드의 이름·학번 줄과 학과·전화번호 줄은 반반으로 나눈다 — 8자리 학번이 잘리지 않게', () => {
    render(<RosterHarness initialValues={valuesWithRows(1)} />);
    expect(screen.getByLabelText('2번째 회원 이름').closest('td')).toHaveClass('max-md:col-span-3');
    expect(screen.getByLabelText('2번째 회원 학번').closest('td')).toHaveClass('max-md:col-span-3');
    expect(screen.getByLabelText('2번째 회원 학과').closest('td')).toHaveClass('max-md:col-span-3');
    expect(screen.getByLabelText('2번째 회원 전화번호').closest('td')).toHaveClass('max-md:col-span-3');
    expect(screen.getByLabelText('2번째 회원 이름').closest('tr')).toHaveClass('max-md:grid-cols-6');
  });

  it('제출을 시도하기 전에는 오류만 보기를 두지 않는다', () => {
    render(<RosterHarness showAllErrors errorFilterAvailable={false} />);
    expect(screen.queryByRole('button', { name: '오류만 보기' })).toBeNull();
  });

  it('명단 버튼을 누르는 동안에는 치던 칸의 포커스를 지킨다 — 오류 글이 생겨 버튼이 밀리면 클릭이 빗나간다', async () => {
    const user = userEvent.setup();
    render(<RosterHarness />);
    const addButton = screen.getByRole('button', { name: '행 추가' });
    await user.click(addButton);
    const nameInput = screen.getByLabelText('2번째 회원 이름');

    for (const pressedButton of [
      addButton,
      screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }),
      screen.getByRole('button', { name: '2번째 회원 삭제' }),
    ]) {
      await user.pointer({ keys: '[MouseLeft>]', target: pressedButton });
      expect(nameInput).toHaveFocus();
      expect(nameInput).not.toHaveAttribute('aria-invalid');
      await user.pointer({ keys: '[/MouseLeft]', target: document.body });
    }

    await user.click(addButton);
    expect(screen.getByLabelText('3번째 회원 이름')).toHaveFocus();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  });

  it('틀린 행이 있으면 행 번호를 알리고, 버튼이 고칠 첫 칸으로 포커스를 옮긴다', async () => {
    const user = userEvent.setup();
    const values = valuesWithRows(3);
    render(
      <RosterHarness
        showAllErrors
        initialValues={{
          ...values,
          members: values.members.map((member, index) => (index >= 2 ? { ...member, phone: '010-1' } : member)),
        }}
      />,
    );
    expect(screen.getByText('고칠 행 2개: 3번, 4번')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '고칠 칸으로 이동' }));

    expect(screen.getByLabelText('3번째 회원 전화번호')).toHaveFocus();
  });

  it('본인 학번과 겹치면 고칠 수 없는 1행은 세지 않고 고칠 수 있는 행으로 간다', async () => {
    const user = userEvent.setup();
    const values = valuesWithRows(1);
    render(
      <RosterHarness
        showAllErrors
        initialValues={{
          ...values,
          members: values.members.map((member, index) =>
            index === 1 ? { ...member, studentId: APPLICANT.studentId } : member,
          ),
        }}
      />,
    );
    expect(screen.getByText('고칠 행 1개: 2번')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '고칠 칸으로 이동' }));

    expect(screen.getByLabelText('2번째 회원 학번')).toHaveFocus();
  });

  it('고칠 행이 많으면 앞의 5개만 적고, 틀린 행이 없으면 안내를 두지 않는다', () => {
    const values = emptyRegistrationValues(APPLICANT);
    const blankRows = Array.from({ length: 7 }, (_, index) => ({
      rowKey: `blank-${index}`,
      name: '',
      studentId: '',
      department: '',
      phone: '',
    }));
    const { unmount } = render(
      <RosterHarness
        showAllErrors
        initialValues={{ ...values, centralClub: true, members: [...values.members, ...blankRows] }}
      />,
    );
    expect(screen.getByText('고칠 행 7개: 2번, 3번, 4번, 5번, 6번 외 2개')).toBeInTheDocument();
    unmount();

    render(<RosterHarness showAllErrors initialValues={valuesWithRows(2)} />);
    expect(screen.queryByRole('button', { name: '고칠 칸으로 이동' })).toBeNull();
  });

  it('모바일 오류만 보기를 켜면 오류 없는 행에 모바일 숨김을 건다', async () => {
    const user = userEvent.setup();
    const values = valuesWithRows(2);
    render(
      <RosterHarness
        showAllErrors
        errorFilterAvailable
        initialValues={{
          ...values,
          members: values.members.map((member, index) => (index === 1 ? { ...member, phone: '010-1' } : member)),
        }}
      />,
    );
    const toggle = screen.getByRole('button', { name: '오류만 보기' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('본인 · 회장').closest('tr')).toHaveClass(HIDDEN_WHEN_ERRORS_ONLY);
    expect(screen.getByLabelText('2번째 회원 이름').closest('tr')).not.toHaveClass(HIDDEN_WHEN_ERRORS_ONLY);
    expect(screen.getByLabelText('3번째 회원 이름').closest('tr')).toHaveClass(HIDDEN_WHEN_ERRORS_ONLY);
    expect(screen.queryByText('오류가 있는 행이 없어요')).toBeNull();
  });

  it('오류만 보기에서 고치던 행은 마지막 오류를 고쳐도 포커스가 있는 동안 숨기지 않고, 오류 행이 없으면 한 줄로 알린다', async () => {
    const user = userEvent.setup();
    const values = valuesWithRows(2);
    render(
      <RosterHarness
        showAllErrors
        errorFilterAvailable
        initialValues={{
          ...values,
          members: values.members.map((member, index) => (index === 1 ? { ...member, phone: '010-1' } : member)),
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: '오류만 보기' }));
    const phoneInput = screen.getByLabelText('2번째 회원 전화번호');
    await user.click(phoneInput);
    await user.type(phoneInput, '23456789');

    expect(phoneInput).toHaveValue('010-1234-5678');
    expect(phoneInput).not.toHaveAttribute('aria-invalid');
    // 모바일 숨김은 행 안에 포커스가 없을 때만 걸린다 — 치던 카드가 사라지지 않는다.
    const editingRow = phoneInput.closest('tr');
    expect(editingRow).toHaveClass(HIDDEN_WHEN_ERRORS_ONLY);
    expect(editingRow).not.toHaveClass('max-md:hidden');
    expect(phoneInput).toHaveFocus();
    expect(screen.getByText('오류가 있는 행이 없어요')).toBeInTheDocument();
  });

  it('명단이 300명이면 붙여넣기는 남은 자리만 더하고, 행 추가는 흐리게 두고 상한을 알린다', async () => {
    const user = userEvent.setup();
    const base = emptyRegistrationValues(APPLICANT);
    const filledRows = Array.from({ length: 298 }, (_, rowOffset) => ({
      rowKey: `row-${rowOffset + 2}`,
      name: `회원${rowOffset + 2}`,
      studentId: `2025${String(rowOffset).padStart(4, '0')}`,
      department: '경영학과',
      phone: '010-2000-0000',
    }));
    render(<RosterHarness initialValues={{ ...base, centralClub: true, members: [...base.members, ...filledRows] }} />);
    expect(screen.getByText('299명')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '스프레드시트에서 붙여넣기' }));
    await user.click(screen.getByLabelText('스프레드시트에서 붙여넣기'));
    await user.paste('가회원\t20270001\t경영학과\t010-3000-0001\n나회원\t20270002\t경영학과\t010-3000-0002\n다회원\t20270003\t경영학과\t010-3000-0003');
    await user.click(screen.getByRole('button', { name: '명단에 추가' }));

    expect(screen.getByRole('status')).toHaveTextContent('1명 추가, 명단 상한(300명)을 넘는 2줄 건너뜀');
    expect(screen.getByText('300명')).toBeInTheDocument();
    const addButton = screen.getByRole('button', { name: '행 추가' });
    expect(addButton).toHaveAttribute('aria-disabled', 'true');
    expect(addButton).toHaveAccessibleDescription('명단은 300명까지 올릴 수 있어요.');

    await user.click(addButton);
    expect(screen.getByText('300명')).toBeInTheDocument();
    expect(screen.queryByLabelText('301번째 회원 이름')).toBeNull();
  }, 30_000);
});
